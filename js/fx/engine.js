'use strict';
/* ============================================================================
 * Основа всех живых эффектов: качество, единый цикл кадров, пулы частиц и текстуры.
 *
 * Правила, которые держат игру плавной в Telegram на слабых телефонах:
 *   — один requestAnimationFrame на всю игру; он стоит, когда вкладка скрыта или рисовать нечего;
 *   — частицы не создаются в кадре: объекты лежат в пуле и используются повторно;
 *   — свечение не считается через shadowBlur: это маленькая готовая картинка, нарисованная один раз;
 *   — плотность холста ограничена: на телефоне 1.5, на компьютере 2, в «обычном» качестве 1;
 *   — шаг времени не больше 0.05 с: после заминки частицы не прыгают.
 * ==========================================================================*/

/* ---------- Качество: «авто» само упрощает эффекты, если кадров меньше 45 в секунду или подряд идут долгие кадры ---------- */
const Quality = {
  LABELS: { auto: 'авто', high: 'высокое', normal: 'обычное' },
  auto: (navigator.deviceMemory || 8) <= 2 || (navigator.hardwareConcurrency || 8) <= 2 ? 'normal' : 'high',
  listeners: [],
  mobile: matchMedia('(pointer: coarse)').matches,
  get choice() { return Save.data.quality; },
  get high() { return (this.choice === 'auto' ? this.auto : this.choice) === 'high'; },
  /* Плотность живых холстов. Неподвижные картинки (пагода, рамка поля) рисуются один раз и остаются чёткими: still */
  get dpr() { return Math.min(window.devicePixelRatio || 1, !this.high ? 1 : this.mobile ? 1.5 : 2); },
  get still() { return Math.min(window.devicePixelRatio || 1, 2); },
  /* Сложение света красивее, но дороже: в «обычном» качестве рисуем обычным наложением */
  get blend() { return this.high ? 'lighter' : 'source-over'; },
  /* Сколько частиц из n показывать */
  count(n) { return this.high ? n : Math.ceil(n / 2); },
  next() {
    const order = ['auto', 'high', 'normal'];
    Save.commit({ quality: order[(order.indexOf(this.choice) + 1) % 3] });
    this.apply();
  },
  apply() {
    $('#app').classList.toggle('fx-normal', !this.high);
    $('#app').classList.toggle('fx-mobile', this.mobile);
    this.listeners.forEach(fn => fn());
  },
  lower() {
    if (this.choice !== 'auto' || this.auto === 'normal') return;
    this.auto = 'normal';
    this.apply();
  },
};

/* ---------- Единый цикл кадров ---------- */
const Loop = {
  clients: new Set(), id: 0, last: 0, fps: 60, frames: 0, since: 0, slow: 0, heavy: 0, woke: 0,
  /* client: { tick(dt, now) } — секунды. tick вернул false → клиент закончил и сам отписан */
  add(client) {
    this.clients.add(client);
    this.wake();
  },
  remove(client) { this.clients.delete(client); },
  wake() {
    if (this.id || !this.clients.size || document.hidden) return;
    this.last = this.since = this.woke = performance.now();            // после паузы время начинается заново
    this.frames = this.heavy = 0;
    this.id = requestAnimationFrame(t => this.step(t));
  },
  stop() { cancelAnimationFrame(this.id); this.id = 0; },
  step(now) {                            // id не обнуляем до конца кадра, иначе add() из клиента запустит второй цикл
    const raw = Math.max(now - this.last, 0), dt = Math.min(raw / 1000, .05);
    this.last = now;
    this.heavy = raw > 24 ? this.heavy + 1 : 0;
    if (this.heavy >= 8 && now - this.woke > 2500) { this.heavy = 0; Quality.lower(); }   // 8 долгих кадров подряд — это уже фриз
    for (const client of this.clients) {
      try { if (client.tick(dt, now / 1000) === false) this.clients.delete(client); }
      catch (e) { console.error(e); }                                  // сбой одного эффекта не останавливает игру
    }
    this.measure(now);
    this.id = this.clients.size && !document.hidden ? requestAnimationFrame(t => this.step(t)) : 0;
  },
  /* Средняя частота за 2 секунды. Два плохих замера подряд → проще эффекты */
  measure(now) {
    this.frames++;
    if (now - this.since < 2000) return;
    this.fps = this.frames * 1000 / (now - this.since);
    this.frames = 0;
    this.since = now;
    this.slow = this.fps < 45 ? this.slow + 1 : 0;
    if (this.slow >= 2) { this.slow = 0; Quality.lower(); }
  },
};
document.addEventListener('visibilitychange', () => document.hidden ? Loop.stop() : Loop.wake());

/* ---------- Пул частиц: массив фиксированного размера, без new в кадре ---------- */
class Pool {
  constructor(size) {
    this.next = 0;
    this.items = Array.from({ length: size }, () => ({ live: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, t: 0, life: 1, a: 0, b: 0,
      rot: 0, vr: 0, stretch: 1, flip: 0, tex: null, alpha: 1, add: false, seed: 0, path: null }));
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
      ctx.globalCompositeOperation = 'destination-in';                 // низ тает
      const g = ctx.createLinearGradient(0, 96, 0, 138);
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

/* Рисует текстуру по центру (x, y) с поворотом. Экономит save/restore: матрица ставится сразу.
 * s, ox, oy — масштаб и сдвиг слоя; fx — сжатие по X (псевдо-3D вращение) */
function stamp(ctx, tex, s, ox, oy, x, y, w, h, rot = 0, fx = 1) {
  const cos = Math.cos(rot) * s, sin = Math.sin(rot) * s;
  ctx.setTransform(cos * fx, sin * fx, -sin, cos, ox + x * s, oy + y * s);
  ctx.drawImage(tex, -w / 2, -h / 2, w, h);
}
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
