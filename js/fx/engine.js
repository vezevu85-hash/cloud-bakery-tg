'use strict';
/* ============================================================================
 * Основа движения: один цикл кадров, игровые часы, анимации поз, пул частиц, текстуры и счётчик кадра.
 *
 * Правила:
 *   — один requestAnimationFrame на всю игру; за кадр: update() двигает, draw() рисует, и всё на одном холсте Gfx;
 *   — в кадре ничего не создаётся: частицы и анимации лежат в пулах, буферы выделены заранее, текстуры готовы;
 *   — размеры элементов страницы читаются только при её изменении, никогда в кадре.
 * ==========================================================================*/
const VERSION = '5.6';

/* ---------- Чёткость холста. Эффекты всегда полные, меняется только число точек ---------- */
const Quality = {
  LABELS: { auto: 'авто', high: 'высокая', normal: 'обычная' },
  auto: 2,
  get choice() { return Save.data.quality; },
  get dpr() { return Math.min(window.devicePixelRatio || 1, { auto: this.auto, high: 3, normal: 1.5 }[this.choice]); },
  next() {
    const order = ['auto', 'high', 'normal'];
    Save.commit({ quality: order[(order.indexOf(this.choice) + 1) % 3] });
    Stage.resize();
  },
  /* «Авто»: если кадры стабильно долгие, холст становится чуть мельче, картинка остаётся той же */
  lower() {
    if (this.choice !== 'auto' || this.auto <= 1.5) return;
    this.auto = 1.5;
    Stage.resize();
  },
};

/* ---------- Игровые часы: отложенные действия идут по кадрам, вместе с анимацией ---------- */
const Clock = {
  jobs: [], now: 0,
  after(ms, fn) { this.jobs.push({ at: this.now + (ms || 0), fn }); },
  wait(ms) { return new Promise(r => this.after(ms, r)); },
  run(now) {
    this.now = now;
    const { jobs } = this;
    for (let i = 0; i < jobs.length; i++) if (jobs[i].at <= now) {
      const { fn } = jobs[i];
      jobs.splice(i--, 1);
      fn();
    }
  },
};

/* ---------- Анимации поз. Поза: сдвиг x, y, масштаб sx, sy, поворот r, прозрачность a ---------- */
const newPose = () => ({ x: 0, y: 0, sx: 1, sy: 1, r: 0, a: 1, anim: null });
/* Ключевой кадр. o — момент 0…1; если не задан, кадры встают равномерно */
const key = (x = 0, y = 0, sx = 1, sy = sx, r = 0, a = 1, o = -1) => ({ x, y, sx, sy, r, a, o });
const EASE = { linear: t => t, in: t => t * t, out: t => 1 - (1 - t) * (1 - t), inOut: t => t * t * (3 - 2 * t) };
const Tween = {
  live: [], spare: [],
  /* Promise завершается, когда анимация закончилась. hold — остаться в последнем кадре, back — встать в первый ещё до начала */
  run(pose, frames, { duration, delay = 0, easing = 'linear', hold = false, back = false }) {
    for (let i = 0; i < frames.length; i++) if (frames[i].o < 0) frames[i].o = i / (frames.length - 1 || 1);
    const a = this.spare.pop() || {};
    a.pose = pose; a.frames = frames; a.start = Clock.now + delay; a.duration = duration || 1; a.ease = EASE[easing]; a.hold = hold; a.on = false;
    if (back) { a.on = true; pose.anim = a; this.set(pose, frames[0]); }
    this.live.push(a);
    return new Promise(done => { a.done = done; });
  },
  set(p, k) { p.x = k.x; p.y = k.y; p.sx = k.sx; p.sy = k.sy; p.r = k.r; p.a = k.a; },
  freeze(ms) { for (let i = 0; i < this.live.length; i++) this.live[i].start += ms; for (let i = 0; i < Clock.jobs.length; i++) Clock.jobs[i].at += ms; },
  update(now) {
    const { live } = this;
    let left = 0;
    for (let i = 0; i < live.length; i++) {
      const a = live[i], t = (now - a.start) / a.duration, p = a.pose;
      if (t < 0) { live[left++] = a; continue; }
      if (!a.on) { a.on = true; p.anim = a; }                          // новая анимация перехватывает позу в момент старта
      const mine = p.anim === a;
      if (t >= 1) {
        if (mine) { if (a.hold) this.set(p, a.frames[a.frames.length - 1]); else { p.x = p.y = p.r = 0; p.sx = p.sy = p.a = 1; } p.anim = null; }
        a.done(); a.pose = a.frames = a.done = null;
        this.spare.push(a);
        continue;
      }
      live[left++] = a;
      if (!mine) continue;
      const u = a.ease(t), f = a.frames;
      let k = 1;
      while (k < f.length - 1 && f[k].o < u) k++;
      const A = f[k - 1], B = f[k], v = B.o > A.o ? clamp01((u - A.o) / (B.o - A.o)) : 1;
      p.x = A.x + (B.x - A.x) * v; p.y = A.y + (B.y - A.y) * v; p.sx = A.sx + (B.sx - A.sx) * v; p.sy = A.sy + (B.sy - A.sy) * v; p.r = A.r + (B.r - A.r) * v; p.a = A.a + (B.a - A.a) * v;
    }
    live.length = left;
  },
};

/* ---------- Единый цикл кадров ---------- */
const Stage = {
  scene: null, name: '', id: 0, speed: 1, last: 0, frozen: 0, heavy: 0, seen: 0, calmUntil: 0,
  box: { left: 0, top: 0, w: 0, h: 0 },
  init() {
    Gfx.init($('#game'));
    new ResizeObserver(() => this.resize()).observe($('#app'));
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => document.hidden ? this.stop() : this.wake());
    this.resize();
  },
  /* Единственное место, где читаются размеры страницы */
  resize() {
    const b = $('#app').getBoundingClientRect(), { box } = this;
    if (!b.width) return;
    box.left = b.left; box.top = b.top; box.w = b.width; box.h = b.height;
    Gfx.resize(b.width, b.height, Quality.dpr);
    this.scene?.layout();
    if (this.id && this.scene) this.paint();                                         // смена размера очищает холст: сразу рисуем кадр
  },
  show(name, scene) {
    if (this.scene !== scene) this.scene?.stop();
    this.name = name; this.scene = scene;
    this.calmUntil = performance.now() + 1500;                         // первые кадры нового экрана не считаем
    this.wake();
  },
  wake() {
    if (this.id || !this.scene || document.hidden) return;
    this.last = performance.now();                                     // после паузы время начинается заново
    this.id = requestAnimationFrame(this.step);
  },
  stop() { cancelAnimationFrame(this.id); this.id = 0; },
  step: now => {
    const S = Stage, raw = Math.max(now - S.last, 0), ms = Math.min(raw, 100) * S.speed, dt = ms / 1000;   // один и тот же шаг для фишек, частиц и часов
    S.last = now;
    try {
      const t0 = performance.now();
      if (S.frozen > 0) { S.frozen -= ms; Tween.freeze(ms); }        // hitstop: мир замер целиком
      Clock.run(Clock.now + ms);
      Tween.update(Clock.now);
      const go = S.frozen > 0 ? 0 : dt;
      S.scene.update(go, now / 1000);
      Fx.update(go);
      const t1 = performance.now();
      S.paint();
      const t2 = performance.now();
      Meter.frame(S.name, raw, t1 - t0, t2 - t1, now);
      if (uploads.length) { const u = uploads.shift(); typeof u === 'function' ? u() : Gfx.art(u); }   // готовим по одной текстуре за кадр
    } catch (e) { console.error(e); }                                  // сбой одного кадра не останавливает игру
    // Больше четверти долгих кадров из 120 подряд → чуть мельче холст
    if (now > S.calmUntil) {
      S.seen++; if (raw > 24) S.heavy++;
      if (S.seen >= 120) { if (S.heavy > 30) Quality.lower(); S.seen = S.heavy = 0; }
    }
    S.id = document.hidden ? 0 : requestAnimationFrame(S.step);
  },
  paint() {
    Gfx.begin();
    this.scene.draw();
    Fx.draw();
    Gfx.end();
  },
};
const uploads = [];                                                    // картинки, которые загрузились и ждут отправки на видеочип

/* ---------- Счётчик кадра: отдельно пекарня и поле, отдельно движение (update) и рисование (draw) ---------- */
const Meter = {
  bakery: { n: 0, sum: 0, up: 0, dr: 0, max: 0, fps: 0, ms: 0, upd: 0, drw: 0, top: 0 },
  match: { n: 0, sum: 0, up: 0, dr: 0, max: 0, fps: 0, ms: 0, upd: 0, drw: 0, top: 0 },
  shown: 0,
  apply() { $('#meter').hidden = !Save.data.showFps; },
  frame(name, raw, up, dr, now) {
    if (!Save.data.showFps) return;                                    // выключен: ничего не считаем и не пишем на страницу
    const m = this[name];
    m.n++; m.sum += raw; m.up += up; m.dr += dr;
    if (raw > m.max) m.max = raw;
    if (now - this.shown < 600) return;
    this.shown = now;
    m.ms = m.sum / m.n; m.fps = 1000 / m.ms; m.upd = m.up / m.n; m.drw = m.dr / m.n; m.top = m.max;
    m.n = m.sum = m.up = m.dr = m.max = 0;
    const line = (title, q, on) => q.fps ? `${on ? '▸' : ' '}${title} ${q.fps.toFixed(0)} fps · ${q.ms.toFixed(1)} ms · max ${q.top.toFixed(0)}\n` : '';
    $('#meter').textContent = `v${VERSION} ${Gfx.mode} ×${Gfx.res} · ${Gfx.quads} спр / ${Gfx.draws} выз\n` + line('Пекарня', this.bakery, name === 'bakery') + line('Поле', this.match, name === 'match') + `update ${m.upd.toFixed(1)} · draw ${m.drw.toFixed(1)} ms`;
  },
};

/* ---------- Пул частиц: массив фиксированного размера, без new в кадре ---------- */
class Pool {
  constructor(size) {
    this.next = 0;
    this.items = Array.from({ length: size }, () => ({ live: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, t: 0, life: 1, a: 0, b: 0,
      rot: 0, vr: 0, stretch: 1, flip: 0, tex: null, alpha: 1, add: false, seed: 0, path: new Float32Array(8), size: 0, show: 0, turn: 1 }));
  }
  /* Если свободных нет, забираем самую старую */
  take() {
    const { items } = this, n = items.length;
    let p = null;
    for (let i = 0; i < n; i++) {
      const q = items[(this.next + i) % n];
      if (!q.live) { p = q; this.next = (this.next + i + 1) % n; break; }
    }
    if (!p) { p = items[this.next]; this.next = (this.next + 1) % n; }
    p.live = true; p.kind = 0; p.vx = p.vy = p.g = p.drag = p.t = p.rot = p.vr = p.flip = 0;
    p.life = p.stretch = p.alpha = 1; p.add = false; p.seed = Math.random() * 6.283;
    return p;
  }
  get alive() { let n = 0; for (const p of this.items) if (p.live) n++; return n; }
  clear() { for (const p of this.items) p.live = false; }
}

/* ---------- Готовые текстуры: рисуются один раз и дальше только копируются ---------- */
const Tex = {
  cache: new Map(),
  canvas(w, h = w) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  },
  make(key, w, h, draw) {
    if (!this.cache.has(key)) {
      const c = this.canvas(w, h);
      draw(c.getContext('2d'), w, h);
      this.cache.set(key, c);
    }
    return this.cache.get(key);
  },
  radial(ctx, x, y, r, stops) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, color] of stops) g.addColorStop(at, color);
    return g;
  },
  /* Мягкий огонёк. rgb: '255,160,60' */
  glow(rgb) {
    return this.make('glow' + rgb, 64, 64, ctx => {
      ctx.fillStyle = this.radial(ctx, 32, 32, 32, [[0, `rgba(${rgb},1)`], [.18, `rgba(${rgb},.72)`], [.45, `rgba(${rgb},.24)`], [.75, `rgba(${rgb},.05)`], [1, `rgba(${rgb},0)`]]);
      ctx.fillRect(0, 0, 64, 64);
    });
  },
  /* Искра с раскалённым ядром */
  ember(rgb) {
    return this.make('ember' + rgb, 32, 32, ctx => {
      ctx.fillStyle = this.radial(ctx, 16, 16, 16, [[0, '#fff'], [.2, '#fffbe0'], [.36, `rgba(${rgb},.95)`], [.6, `rgba(${rgb},.3)`], [1, `rgba(${rgb},0)`]]);
      ctx.fillRect(0, 0, 32, 32);
    });
  },
  /* Четырёхлучевая звёздочка */
  star(rgb) {
    return this.make('star' + rgb, 64, 64, ctx => {
      ctx.fillStyle = this.radial(ctx, 32, 32, 20, [[0, `rgba(${rgb},.7)`], [1, `rgba(${rgb},0)`]]);
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#fffdf0';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, r = i % 2 ? 4.4 : 31;
        ctx.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
      }
      ctx.fill();
    });
  },
  /* Клуб пара из десятков мягких комочков: край рваный, внутри светлее */
  smoke(i, rgb = '255,255,255') {
    return this.make(`smoke${i}${rgb}`, 128, 128, ctx => {
      let s = 7 + i * 31;
      const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      rnd(); rnd();
      for (let k = 0; k < 34; k++) {
        const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 36, r = 12 + rnd() * 17, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d;
        ctx.fillStyle = this.radial(ctx, x, y, r, [[0, `rgba(${rgb},.2)`], [.6, `rgba(${rgb},.09)`], [1, `rgba(${rgb},0)`]]);
        ctx.fillRect(0, 0, 128, 128);
      }
    });
  },
  /* Лепесток сакуры с прожилкой и светлым краем */
  petal(i) {
    const [a, b, c] = [['#ffe3ea', '#ffb0c4', '#f0809f'], ['#fff1f4', '#ffc6d5', '#f795b0'], ['#ffd2de', '#ff9ab5', '#e06f92']][i % 3];
    return this.make('petal' + i % 3, 48, 48, ctx => {
      const g = ctx.createLinearGradient(10, 4, 36, 46);
      g.addColorStop(0, a); g.addColorStop(.55, b); g.addColorStop(1, c);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(24, 45); ctx.bezierCurveTo(4, 34, 4, 10, 19, 3); ctx.lineTo(24, 9); ctx.lineTo(29, 3); ctx.bezierCurveTo(44, 10, 44, 34, 24, 45);
      ctx.fill();
      ctx.strokeStyle = '#fff9'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(24, 40); ctx.quadraticCurveTo(22, 24, 24, 13); ctx.stroke();
    });
  },
  /* Осколок с гранью */
  shard(rgb) {
    return this.make('shard' + rgb, 32, 32, ctx => {
      ctx.fillStyle = `rgb(${rgb})`; ctx.beginPath(); ctx.moveTo(2, 9); ctx.lineTo(19, 2); ctx.lineTo(30, 17); ctx.lineTo(11, 30); ctx.fill();
      ctx.fillStyle = '#ffffff80'; ctx.beginPath(); ctx.moveTo(2, 9); ctx.lineTo(19, 2); ctx.lineTo(14, 15); ctx.fill();
      ctx.fillStyle = '#00000030'; ctx.beginPath(); ctx.moveTo(30, 17); ctx.lineTo(11, 30); ctx.lineTo(14, 15); ctx.fill();
    });
  },
  /* Язык пламени */
  flame() {
    return this.make('flame', 48, 64, ctx => {
      for (const [w, top, color] of [[20, 2, [[0, '#ffb13bd0'], [.55, '#ff7a1e80'], [1, '#ff4d0000']]], [11, 20, [[0, '#fffbd8'], [.5, '#ffe27ac0'], [1, '#ffb43b00']]]]) {
        ctx.fillStyle = this.radial(ctx, 24, 44, 42 - top * .6, color);
        ctx.beginPath(); ctx.moveTo(24, top); ctx.bezierCurveTo(24 + w * .5, top + 20, 24 + w * 1.2, 36, 24 + w, 48);
        ctx.arc(24, 46, w, .1, Math.PI - .1); ctx.bezierCurveTo(24 - w * 1.2, 36, 24 - w * .5, top + 20, 24, top); ctx.fill();
      }
    });
  },
  /* Луч света: ярче посередине, гаснет к концу */
  ray() {
    return this.make('ray', 64, 256, ctx => {
      const g = ctx.createLinearGradient(0, 0, 64, 0);
      for (const [at, a] of [[0, 0], [.2, .1], [.5, 1], [.8, .1], [1, 0]]) g.addColorStop(at, `rgba(255,240,196,${a})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 256);
      ctx.globalCompositeOperation = 'destination-in';
      const v = ctx.createLinearGradient(0, 0, 0, 256);
      for (const [at, a] of [[0, 0], [.12, .8], [.5, .62], [1, 0]]) v.addColorStop(at, `rgba(0,0,0,${a})`);
      ctx.fillStyle = v; ctx.fillRect(0, 0, 64, 256);
    });
  },
  /* Кольцо ударной волны: тёмная кромка «сжатого» воздуха и яркий гребень */
  ring() {
    return this.make('ring', 256, 256, ctx => {
      ctx.fillStyle = this.radial(ctx, 128, 128, 128, [[0, '#fff0'], [.6, '#fff0'], [.72, '#ffdf9a30'], [.84, '#fff6d8f0'], [.9, '#ffffff'], [.93, '#ff9a3c90'], [.96, '#5a201850'], [1, '#5a201800']]);
      ctx.fillRect(0, 0, 256, 256);
    });
  },
  /* Клинок ветра: острый нос справа, бирюза с золотой кромкой */
  blade() {
    return this.make('blade', 256, 64, ctx => {
      for (const [h, color] of [[30, [[0, '#2fd0c800'], [.55, '#37d6cf70'], [.92, '#8ff5eac0'], [1, '#fff']]], [19, [[0, '#ffc93c00'], [.5, '#ffd35a90'], [.95, '#fff1b0'], [1, '#fff']]], [9, [[0, '#fff0'], [.45, '#ffffffb0'], [1, '#fff']]]]) {
        const g = ctx.createLinearGradient(0, 0, 256, 0);
        color.forEach(([at, c]) => g.addColorStop(at, c));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, 32); ctx.quadraticCurveTo(170, 32 - h, 256, 32); ctx.quadraticCurveTo(170, 32 + h, 0, 32); ctx.fill();
      }
    });
  },
  /* Пышное облачко: из него выглядывают герои, крупные такие же плывут у самой камеры */
  puff() {
    return this.make('puff', 384, 144, ctx => {
      const ball = (x, y, r) => {
        ctx.fillStyle = this.radial(ctx, x - r * .2, y - r * .42, r * 1.42, [[0, '#fffefa'], [.5, '#fff6e8'], [.8, '#f8dfc6'], [1, '#e9c3aa']]);
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
      };
      for (const [x, y, r] of [[54, 98, 30], [330, 98, 30], [104, 74, 40], [282, 74, 40], [160, 62, 46], [228, 60, 48], [82, 106, 30], [302, 106, 30], [134, 100, 38], [252, 100, 38], [193, 92, 46]]) ball(x, y, r);
      ctx.globalCompositeOperation = 'destination-in';                 // низ чуть тает, но остаётся круглым
      const g = ctx.createLinearGradient(0, 112, 0, 160);
      g.addColorStop(0, '#000'); g.addColorStop(1, '#0000');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 384, 144);
    });
  },
  /* Объёмная мука для клетки поля: 1 или 2 слоя */
  flour(layers) {
    return this.make('flour' + layers, 128, 128, ctx => {
      let s = 77;
      const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const blob = (x, y, r, light, dark) => {
        ctx.fillStyle = this.radial(ctx, x - r * .25, y - r * .35, r * 1.25, [[0, light], [.65, light], [1, dark]]);
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
      };
      ctx.globalAlpha = layers > 1 ? 1 : .86;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(3, 3, 122, 122, 26) : ctx.rect(3, 3, 122, 122); ctx.clip();
      ctx.fillStyle = layers > 1 ? '#efe0cb' : '#e4d0ba'; ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 17; i++) { const a = i / 17 * 6.283; blob(64 + Math.cos(a) * 49, 64 + Math.sin(a) * 49, 15 + rnd() * 7, layers > 1 ? '#fffaf0' : '#f7ebdc', '#d8bfa4'); }
      if (layers > 1) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + .3; blob(64 + Math.cos(a) * 26, 66 + Math.sin(a) * 25, 19 + rnd() * 5, '#ffffff', '#e4cdb2'); }
      if (layers > 1) blob(62, 58, 24, '#ffffff', '#ecd9c2');
      for (let i = 0; i < 26; i++) { ctx.fillStyle = i % 2 ? '#fff' : '#cdb39a90'; ctx.beginPath(); ctx.arc(8 + rnd() * 112, 8 + rnd() * 112, .8 + rnd() * 1.6, 0, 6.283); ctx.fill(); }
    });
  },
};

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

/* ---------- Спрайты эффектов: рисуются кистью один раз при запуске, дальше живут в атласе ---------- */
const Spr = {
  LINE: ['255,236,130', '255,150,220', '130,215,255', '160,255,200'],
  init() {
    const T = Tex, t = c => Gfx.tex(c), three = rgb => [0, 1, 2].map(i => t(T.smoke(i, rgb)));
    const spot = (key, stops, size = 128) => t(T.make(key, size, size, ctx => { ctx.fillStyle = T.radial(ctx, size / 2, size / 2, size / 2, stops); ctx.fillRect(0, 0, size, size); }));
    Object.assign(this, {
      amber: t(T.glow('255,158,62')), hot: t(T.glow('255,118,30')), warm: t(T.glow('255,170,80')), lime: t(T.glow('200,255,120')), moteGlow: t(T.glow('255,210,120')),
      star: t(T.star('190,205,255')), meteor: t(T.star('190,215,255')), dustDay: t(T.ember('255,214,110')), dustNight: t(T.ember('160,180,255')),
      firefly: t(T.ember('205,255,110')), spark: t(T.ember('255,140,40')), flame: t(T.flame()), ray: t(T.ray()), blade: t(T.blade()), ring: t(T.ring()),
      puff: t(T.puff()), smoke: three('255,255,255'), petal: [0, 1, 2].map(i => t(T.petal(i))), soft: [0, 1, 2].map(i => t(this.softPetal(i))),
      // тени под предметами днём и ночью, под фишками и пароварками
      shade: spot('shade', [[0, '#3d1a0c96'], [.55, '#3d1a0c4d'], [1, '#3d1a0c00']]), shadeNight: spot('shadeNight', [[0, '#0c0830c0'], [.55, '#0c083060'], [1, '#0c083000']]),
      foot: spot('foot', [[0, '#2a0f08c8'], [.6, '#2a0f0866'], [1, '#2a0f0800']]),
      tileShade: spot('tileShade', [[0, '#1c0408b8'], [.58, '#1c040866'], [1, '#1c040800']]), boxShade: spot('boxShade', [[0, '#1c0408d0'], [1, '#1c040800']]),
      halo: spot('halo', [[0, '#fff3b8b0'], [.98, '#ffc93c00'], [1, '#ffc93c00']]), haloLotus: spot('haloLotus', [[0, '#ffffffc0'], [.63, '#ffb8e280'], [1, '#a7e8ff00']]),
      matched: spot('matched', [[0, '#fff6c8'], [.98, '#ffc93c00'], [1, '#ffc93c00']]),
      select: t(T.make('select', 128, 128, ctx => {
        ctx.beginPath(); BoardSkin.round(ctx, 2, 2, 124, 124, 34); ctx.fillStyle = '#ffffff55'; ctx.fill();
        BoardSkin.round(ctx, 6, 6, 116, 116, 31); ctx.lineWidth = 8; ctx.strokeStyle = '#ffc93c'; ctx.stroke();
      })),
    });
    this.warmSmoke = this.dustSmoke = this.smoke;                      // цветной пар дорисуется в prepare(), первый кадр его не ждёт
    this.bolt = null;
  },
  /* Всё для взрывов: по одной текстуре за кадр, пока игрок осматривается */
  prepare() {
    const t = c => Gfx.tex(c), T = Tex, jobs = [];
    const three = (name, rgb) => jobs.push(...[0, 1, 2].map(i => () => T.smoke(i, rgb)), () => { this[name] = [0, 1, 2].map(i => t(T.smoke(i, rgb))); });
    three('warmSmoke', '255,232,200'); three('dustSmoke', '255,238,214');
    for (const f of Object.values(TILE_FX)) jobs.push(() => f.pics);
    jobs.push(() => GOLD.stars, () => GOLD.embers, () => Fx.sparks, () => this.lightning(), () => Fx.digits(),
      ...COMBO_WORDS.flatMap(c => c.words.map(text => () => Fx.phrase(text, c.from))), ...[2, 3, 4, 5].map(n => () => Fx.badge(n)));
    uploads.push(...jobs);
  },
  /* Отрезок молнии поперёк: белое ядро, цветная кромка, слабый ореол */
  lightning() {
    return this.bolt ||= this.LINE.map(rgb => ({
      line: Gfx.tex(Tex.make('bolt' + rgb, 16, 64, ctx => {
        const g = ctx.createLinearGradient(0, 0, 0, 64);
        for (const [p, c] of [[0, `rgba(${rgb},0)`], [.12, `rgba(${rgb},.16)`], [.3, `rgba(${rgb},.3)`], [.41, `rgba(${rgb},.85)`], [.46, '#fff'], [.54, '#fff'], [.59, `rgba(${rgb},.85)`], [.7, `rgba(${rgb},.3)`], [.88, `rgba(${rgb},.16)`], [1, `rgba(${rgb},0)`]]) g.addColorStop(p, c);
        ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 64);
      })),
      glow: Gfx.tex(Tex.glow(rgb)), star: Gfx.tex(Tex.star(rgb)), ember: Gfx.tex(Tex.ember(rgb)),
    }));
  },
  /* Размытие без фильтров: сильно уменьшить и растянуть обратно */
  softPetal: i => Tex.make('soft' + i, 48, 48, ctx => {
    const tiny = Tex.canvas(13);
    tiny.getContext('2d').drawImage(Tex.petal(i), 1, 1, 11, 11);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tiny, 0, 0, 48, 48);
  }),
};
