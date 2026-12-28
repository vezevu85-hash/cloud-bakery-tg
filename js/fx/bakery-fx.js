'use strict';
/* ============================================================================
 * Живая пекарня. Слои снизу вверх, у каждого своя глубина (сдвиг при наклоне телефона):
 *   небо и острова → #fx-back (облака, звёзды) → пагода с фонариками → терраса с героями
 *   → #fx-light (лучи, ореолы, отсветы; складывается со сценой как свет) → #fx-canvas (огонь, пар, лепестки, облака у самых глаз).
 * Все координаты — пиксели сцены 1125×2000, как в meta.js.
 * ==========================================================================*/
const BakeryFx = {
  DEPTH: { sky: 1.5, back: 4, pagoda: 6, terrace: 9, front: 24 },     // сдвиг слоя в пикселях экрана
  OVERSCAN: 1.055,                                                    // запас по краям, чтобы сдвиг не открывал пустоту
  FIRE: { x: 287, y: 1448 }, STEAM: { x: 330, y: 1272 }, TREE: { x: 885, y: 1235 },
  /* Лучи: угол от вертикали, ширина, яркость, скорость мерцания, фаза */
  SUN: { x: -60, y: -330 },
  RAYS: [[-.06, 110, .6, .23, 0], [-.16, 200, .75, .17, 2], [-.27, 120, 1, .29, 4], [-.38, 260, .8, .13, 1], [-.50, 120, 1, .31, 3], [-.63, 220, .7, .19, 5]],
  /* Окна пагоды в пикселях фона 1080×1920: [x, y, w, h] или [x, y, r] */
  WINDOWS: [[453, 1083, 176, 116], [464, 757, 154, 80], [353, 1134, 38], [728, 1134, 38], [384, 796, 31], [697, 796, 31]],
  /* Фонарики в пикселях картинки: x середины, y узелка, y крышки, низ */
  LAMPS: [[61, 31, 52, 243], [174, 57, 79, 269], [291, 57, 79, 269], [402, 31, 52, 243]],

  running: false, night: false,
  pool: new Pool(80),
  px: 0, py: 0, aim: null, tilt: null, t: 0,
  wind: 0, gustAt: 5, gustT: 9, timers: { flame: 0, steam: 0, petal: 2, spark: 0, meteor: 3, big: 1 },
  meteor: { t: 9 }, swing: [0, 0, 0, 0], kick: 0, flare: 0,

  init() {
    this.wrap = $('.stage-wrap');
    this.stage = $('#stage');
    this.back = $('#fx-back'); this.light = $('#fx-light'); this.front = $('#fx-canvas');
    this.ctx = [this.back, this.light, this.front].map(c => c.getContext('2d'));
    this.layers = Object.fromEntries(['sky', 'pagoda', 'terrace'].map(k => [k, $('.layer.' + k)]));
    this.stars = Array.from({ length: 46 }, (_, i) => ({ x: Math.random() * 1125, y: Math.random() ** 1.3 * 860, s: 5 + (i * 7) % 13, p: i * 1.7 }));
    this.clouds = [{ x: 120, y: 250, w: 420, v: 7, a: .85 }, { x: 760, y: 470, w: 280, v: 4.5, a: .65 }, { x: 500, y: 900, w: 520, v: 5.5, a: .75 }];
    this.fore = [{ x: 60, y: 1880, w: 640, v: 9, a: .85 }, { x: 1080, y: 1900, w: 720, v: -7, a: .9 }, { x: 560, y: 1985, w: 900, v: 5, a: .95 }];

    new ResizeObserver(() => this.layout()).observe(this.wrap);
    Quality.listeners.push(() => this.layout(true));
    this.wrap.addEventListener('pointermove', e => {
      const b = this.wrap.getBoundingClientRect();
      this.aim = { x: (e.clientX - b.left) / b.width * 2 - 1, y: (e.clientY - b.top) / b.height * 2 - 1, until: this.t + 2.5 };
    });
    // Наклон телефона. Точка покоя медленно подстраивается под то, как человек держит телефон.
    // Если датчика нет или доступ закрыт, остаётся плавное «дыхание» камеры
    addEventListener('deviceorientation', e => {
      if (e.gamma == null || !this.running) return;
      const t = this.tilt ??= { x0: e.gamma, y0: e.beta, x: 0, y: 0 };
      t.x0 = mix(t.x0, e.gamma, .01); t.y0 = mix(t.y0, e.beta, .01);
      t.x = Math.max(-1, Math.min(1, (e.gamma - t.x0) / 18)); t.y = Math.max(-1, Math.min(1, (e.beta - t.y0) / 18));
    });
  },

  start() {
    this.running = true;
    this.layout();
    Loop.add(this);
  },
  stop() {
    this.running = false;
    Loop.remove(this);
    this.pool.clear();
  },
  relight() {
    const night = $('#app').classList.contains('has-night');
    if (night === this.night && this.baked) return;
    this.night = night;
    this.pool.clear();
    this.layout(true);
  },
  /* Дождаться, пока сцена запечена целиком: вместе с фонариками */
  async whenBaked() {
    let job;
    do { job = this.baking; await job; } while (job !== this.baking);
    await this.lamps;
  },
  /* Фон догрузился уже после старта */
  rebake() {
    if (this.sized) this.baking = this.bake();
  },

  /* ---------- Размеры и запекание неподвижных слоёв ---------- */
  layout(force) {
    const W = this.wrap.clientWidth, H = this.wrap.clientHeight, w = this.stage.offsetWidth, h = this.stage.offsetHeight;
    if (!W || !H || !w) return;
    const key = [W, H, w, h, this.night].join();
    if (key === this.baked && !force) return;
    const same = key === this.baked;                                  // сменилось только качество: фон не перерисовываем
    this.baked = key;
    this.sized = true;
    const left = (W - w) / 2, top = this.stage.offsetTop;
    Object.assign(this, { W, H, w, h, left, top, k: w / SCENE.width });
    this.res = [Math.min(Quality.dpr * .75, Quality.mobile ? .8 : 2), Quality.high && !Quality.mobile ? .6 : .4, Quality.dpr];
    [this.back, this.light, this.front].forEach((c, i) => {
      c.style.cssText = `left:${-left}px;top:${-top}px;width:${W}px;height:${H}px`;
      c.width = Math.round(W * this.res[i]); c.height = Math.round(H * this.res[i]);
    });
    if (!same) this.baking = this.bake();
  },
  async bake() {
    const key = this.baked;
    const [sky, pagoda, cloud] = await Promise.all([ASSETS.scene.sky, ASSETS.scene.pagoda, ASSETS.scene.cloud].map(pictureReady));
    if (key !== this.baked) return;
    const W = Math.min(1080, Math.round(this.w * Quality.still)), z = W / 1080, H = Math.round(1920 * z), { night } = this;
    const veil = (ctx, stops, to = 1920) => {
      const g = ctx.createLinearGradient(0, 0, 0, to);
      stops.forEach(([at, c]) => g.addColorStop(at, c));
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920);
    };
    const open = (canvas, height = H) => {
      canvas.width = W; canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.scale(z, z);
      return ctx;
    };

    // Небо
    let ctx = open($('.layer.sky canvas'));
    ctx.fillStyle = '#e6ddc9'; ctx.fillRect(0, 0, 1080, 1920);
    if (sky) ctx.drawImage(sky, 0, 0, 1080, 1500);
    if (night) {
      ctx.globalCompositeOperation = 'multiply';
      veil(ctx, [[0, '#141a52'], [.28, '#2b3088'], [.52, '#5a4fa6'], [.75, '#8a63a8']]);
      ctx.globalCompositeOperation = 'lighter';
      // Луна встаёт из-за крыши; на низких экранах опускается ниже, чтобы не прятаться за краем
      const x = 318, y = Math.max(300, -this.top / this.k * .96 + 150);
      ctx.fillStyle = Tex.radial(ctx, x, y, 420, [[0, '#8fa4ff88'], [.3, '#6f7fe844'], [1, '#6f7fe800']]); ctx.fillRect(0, 0, 1080, 1920);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = Tex.radial(ctx, x - 18, y - 20, 104, [[0, '#fffef2'], [.7, '#fdf0c8'], [1, '#e6cf9c']]);
      ctx.beginPath(); ctx.arc(x, y, 74, 0, 6.283); ctx.fill();
      for (const [a, b, r] of [[-24, 14, 17], [22, -18, 12], [14, 32, 9], [-36, -26, 8]]) {
        ctx.fillStyle = '#d9c08a55'; ctx.beginPath(); ctx.arc(x + a, y + b, r, 0, 6.283); ctx.fill();
      }
    }
    const melt = [[0, '#000'], [.9, '#000'], [.985, '#0000']];          // низ растворяется в цвете под кнопками
    ctx.globalCompositeOperation = 'destination-in';
    veil(ctx, melt);

    // Пагода и пол: одна картинка, разрезанная мягким швом по нижней ступеньке, чтобы пол двигался вместе с героями
    ctx = open($('.layer.pagoda > canvas'));
    if (pagoda) ctx.drawImage(pagoda, 0, 0, 1080, 1920);
    if (night && pagoda) {
      ctx.globalCompositeOperation = 'multiply';
      veil(ctx, [[0, '#2b3184'], [.5, '#443f94'], [.7, '#5f4c96'], [1, '#625cae']]);
      ctx.globalCompositeOperation = 'source-over';
      for (const [x, y, w, h] of this.WINDOWS) {                      // окна светятся изнутри
        ctx.save();
        ctx.beginPath();
        if (h) ctx.rect(x, y, w, h); else ctx.arc(x, y, w, 0, 6.283);
        ctx.clip();
        ctx.drawImage(pagoda, 0, 0, 1080, 1920);
        ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#ffc56a'; ctx.fillRect(x - 200, y - 200, 600, 600);
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'lighter';
      for (const [x, y, w, h] of this.WINDOWS) {
        const cx = h ? x + w / 2 : x, cy = h ? y + h / 2 : y, r = h ? w * 1.15 : w * 3.2;
        ctx.fillStyle = Tex.radial(ctx, cx, cy, r, [[0, '#ff9a3c70'], [.45, '#ff7a2430'], [1, '#ff6a1400']]); ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      ctx.save();                                                      // полоса света из двери на досках
      ctx.translate(541, 1330); ctx.scale(1, .52);
      ctx.fillStyle = Tex.radial(ctx, 0, 0, 400, [[0, '#ff9c4480'], [.5, '#ff7f2a38'], [1, '#ff7f2a00']]); ctx.fillRect(-400, -400, 800, 800);
      ctx.restore();
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(pagoda, 0, 0, 1080, 1920);
    }
    ctx.globalCompositeOperation = 'destination-in';
    veil(ctx, melt);
    const cut = 1290, floor = $('.layer.terrace > canvas'), f = open(floor, Math.round((1920 - cut) * z));
    f.drawImage($('.layer.pagoda > canvas'), 0, -cut, 1080, 1920);
    f.globalCompositeOperation = 'destination-in';
    let g = f.createLinearGradient(0, 0, 0, 50);
    g.addColorStop(0, '#0000'); g.addColorStop(1, '#000');
    f.fillStyle = g; f.fillRect(0, 0, 1080, 700);
    ctx.globalCompositeOperation = 'destination-out';
    g = ctx.createLinearGradient(0, 1345, 0, 1375);
    g.addColorStop(0, '#0000'); g.addColorStop(1, '#000');
    ctx.fillStyle = g; ctx.fillRect(0, 1345, 1080, 600);

    // Облака для ночи подкрашиваем заранее
    const dusk = (art, w, h) => {
      if (!art || !night) return art;
      const c = Tex.canvas(w, h), n = c.getContext('2d');
      n.drawImage(art, 0, 0, w, h);
      n.globalCompositeOperation = 'multiply'; n.fillStyle = '#6a62b4'; n.fillRect(0, 0, w, h);
      n.globalCompositeOperation = 'destination-in'; n.drawImage(art, 0, 0, w, h);
      return c;
    };
    this.cloudTex = dusk(cloud, 532, 151);
    this.nearTex = dusk(Tex.puff(), 384, 144);
    this.stage.classList.add('ready');
  },
  /* Гирлянда: верёвка отдельно, каждый фонарик на своём узелке, чтобы качаться порознь */
  lampsHtml() {
    return '<canvas class="rope" width="463" height="269"></canvas>' + this.LAMPS.map(([x, y, , bottom]) => {
      const w = 98, h = bottom - y + 8;
      return `<canvas class="lamp" width="${w}" height="${h}" style="left:${(x - w / 2) / 4.63}%;top:${(y - 8) / 2.69}%;width:${w / 4.63}%;height:${h / 2.69}%;transform-origin:50% ${800 / h}%"></canvas>`;
    }).join('');
  },
  async hangLamps() {
    const art = await pictureReady(ASSETS.meta.lanterns);
    this.lampNodes = $$('.lamp');
    const rope = $('.rope').getContext('2d');
    if (!art || art.src.startsWith('data:')) { if (art) rope.drawImage(art, 0, 0, 463, 269); return; }
    const y = x => 4 + 53 * (1 - ((x - 231) / 229) ** 2);
    for (const [width, color, lift] of [[7, '#4a2a22', 0], [4.4, '#8f5f49', 0], [1.4, '#c79a7e', -1]]) {
      rope.lineWidth = width; rope.strokeStyle = color; rope.lineCap = 'round';
      rope.beginPath();
      for (let x = 4; x <= 459; x += 5) rope.lineTo(x, y(x) + lift);
      rope.stroke();
    }
    this.lampNodes.forEach((c, i) => {
      const [x, knot, cap, bottom] = this.LAMPS[i], ctx = c.getContext('2d'), h = bottom - knot + 8, dy = cap - knot + 6;
      ctx.drawImage(art, x - 7, knot - 8, 14, 16, 42, 0, 14, 16);                       // узелок
      ctx.drawImage(art, x - 17, knot + 8, 34, dy - 14, 32, 16, 34, dy - 14);           // дужка
      ctx.drawImage(art, x - 49, knot - 8 + dy, 98, h - dy, 0, dy, 98, h - dy);         // сам фонарик
    });
  },

  /* ---------- Кадр ---------- */
  tick(dt, now) {
    if (!this.running) return false;
    if (!this.w) return;
    this.t = now;
    const calm = calmMotion.matches;
    // Камера: палец или мышь → наклон → «дыхание»
    const aim = this.aim && this.aim.until > now ? this.aim : this.tilt;
    const tx = calm ? 0 : (aim ? aim.x * .85 : 0) + Math.sin(now * .42) * (aim ? .15 : .7);
    const ty = calm ? 0 : (aim ? aim.y * .7 : 0) + Math.sin(now * .31 + 1) * (aim ? .15 : .6);
    this.px += (tx - this.px) * Math.min(1, dt * 2.6);
    this.py += (ty - this.py) * Math.min(1, dt * 2.6);
    for (const k in this.layers) {
      const d = this.DEPTH[k];
      this.layers[k].style.transform = `translate3d(${(-this.px * d).toFixed(2)}px,${(-this.py * d * .55).toFixed(2)}px,0) scale(${this.OVERSCAN})`;
    }
    // Ветер: лёгкий фон и порывы раз в 7–13 секунд
    if (now > this.gustAt) { this.gustT = 0; this.gustAt = now + 7 + Math.random() * 6; }
    this.gustT += dt;
    const gust = this.gustT < 3 ? Math.sin(this.gustT / 3 * Math.PI) ** 2 : 0;
    this.wind = calm ? 0 : .12 + Math.sin(now * .5) * .08 + gust;

    this.kick *= Math.exp(-dt * 1.1);
    this.lampNodes?.forEach((node, i) => {
      const a = calm ? 0 : Math.sin(now * (1.75 + i * .13) + i * 1.9) * (2.6 + gust * 3 + this.kick * 9) + gust * 5 * Math.sin(now * 3 + i);
      this.swing[i] = a;
      node.style.transform = `rotate(${a.toFixed(2)}deg)`;
    });
    this.emit(dt, gust, calm);
    // На телефоне небо и свет обновляются через кадр по очереди: они медленные, глаз разницы не видит
    this.lag = (this.lag || 0) + dt;
    this.odd = !this.odd;
    if (!Quality.mobile || this.odd) { this.drawBack(this.lag, now); this.lag = 0; }
    if (!Quality.mobile || !this.odd) this.drawLight(now);
    this.drawFront(dt, now);
  },

  /* Матрица слоя: масштаб и сдвиг для холста с плотностью res */
  view(depth, res) {
    const s = this.k * this.OVERSCAN, cx = this.left + this.w / 2, cy = this.top + this.h / 2;
    this.s = s * res;
    this.ox = (cx - this.w / 2 * this.OVERSCAN - this.px * depth) * res;
    this.oy = (cy - this.h / 2 * this.OVERSCAN - this.py * depth * .55) * res;
  },
  put(ctx, tex, x, y, w, h = w, rot = 0, fx = 1) { stamp(ctx, tex, this.s, this.ox, this.oy, x, y, w, h, rot, fx); },
  wipe(i) {
    const ctx = this.ctx[i];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    return ctx;
  },

  /* Дальний план: облака, ночью звёзды и метеоры */
  drawBack(dt, now) {
    const ctx = this.wipe(0), res = this.res[0];
    if (this.night) {
      this.view(this.DEPTH.sky, res);
      ctx.globalCompositeOperation = Quality.blend;
      const tex = Tex.star('190,205,255'), n = Quality.count(this.stars.length);
      for (let i = 0; i < n; i++) {
        const s = this.stars[i];
        ctx.globalAlpha = (.35 + .65 * Math.abs(Math.sin(now * (.5 + i % 5 * .17) + s.p))) * clamp01(1.25 - s.y / 900);
        this.put(ctx, tex, s.x, s.y, s.s * 1.9);
      }
      const m = this.meteor;                                          // падающая звезда
      if ((this.timers.meteor -= dt) < 0) { this.timers.meteor = 4 + Math.random() * 6; m.t = 0; m.x = 350 + Math.random() * 750; m.y = -this.top / this.k + 40 + Math.random() * 180; m.a = 2.45 + Math.random() * .3; }
      if (m.t < 1) {
        m.t += dt * 1.25;
        const e = Math.sin(clamp01(m.t) * Math.PI), d = 620 * m.t, x = m.x + Math.cos(m.a) * d, y = m.y + Math.sin(m.a) * d;
        ctx.globalAlpha = e;
        this.put(ctx, Tex.blade(), x - Math.cos(m.a) * 130, y - Math.sin(m.a) * 130, 260, 13, m.a);
        this.put(ctx, Tex.star('190,215,255'), x, y, 46, 46, now * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.cloudTex) for (const c of this.clouds) {
      this.view(this.DEPTH.back, res);
      c.x += c.v * (1 + this.wind * 2) * dt;
      if (c.x - c.w / 2 > 1200) c.x = -c.w / 2 - 60;
      ctx.globalAlpha = c.a * (this.night ? .55 : 1);
      this.put(ctx, this.cloudTex, c.x, c.y + Math.sin(now * .3 + c.w) * 5, c.w, c.w * .284);
    }
  },

  /* Свет: всё складывается, холст низкого разрешения, потому что свечение мягкое */
  drawLight(now) {
    const ctx = this.wipe(1), res = this.res[1], { night } = this;
    ctx.globalCompositeOperation = Quality.blend;
    if (night && Quality.high && !Quality.mobile) { ctx.fillStyle = '#141f6e'; ctx.globalAlpha = .2; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); }   // лунный свет красит тени в синий
    const flick = .82 + Math.sin(now * 9.1) * .05 + Math.sin(now * 14.7 + 1) * .05 + Math.sin(now * 3.3) * .07 + this.flare * .4;
    this.flare *= .95;
    this.view(this.DEPTH.pagoda, res);

    // Объёмные лучи: каждый дышит и чуть поворачивается сам по себе
    const n = Quality.count(this.RAYS.length), beam = Tex.ray(), { SUN } = this;
    for (let i = 0; i < n; i++) {
      const r = this.RAYS[i], a = r[0] + Math.sin(now * .06 + r[4]) * .025, L = 2500;
      const power = r[2] * (.55 + .45 * Math.sin(now * r[3] * 1.7 + r[4])) * (night ? .16 : .95);
      if (power < .02) continue;
      ctx.globalAlpha = power;
      this.put(ctx, beam, SUN.x - Math.sin(a) * L / 2, SUN.y + Math.cos(a) * L / 2, r[1], L, a);
    }
    // Фонарики: янтарный ореол едет вместе с фонариком
    const amber = Tex.glow('255,158,62'), q = 420 / 463;
    this.LAMPS.forEach(([x, knot], i) => {
      const a = this.swing[i] * Math.PI / 180, L = 92 * q, X = 352 + x * q - Math.sin(a) * L, Y = 1046 + knot * q + Math.cos(a) * L;
      ctx.globalAlpha = (night ? .72 : .26) * (.88 + .12 * Math.sin(now * 2.2 + i * 2));
      this.put(ctx, amber, X, Y, night ? 300 : 210);
      ctx.globalAlpha *= .8;
      this.put(ctx, amber, X, Y, 90);
    });
    if (night) {                                                       // окна дышат тёплым светом, луна даёт холодный край
      ctx.globalAlpha = .34 + .05 * Math.sin(now * 1.3);
      this.put(ctx, amber, 563, 1190, 560, 420);
      ctx.globalAlpha = .22 + .04 * Math.sin(now * 1.1 + 2);
      this.put(ctx, amber, 563, 830, 640, 300);
    }
    // Печь: свет на досках террасы, на кирпичах и на краю фартука Бао
    this.view(this.DEPTH.terrace, res);
    const { FIRE } = this, hot = Tex.glow('255,118,30'), warm = Tex.glow('255,170,80'), base = night ? 1 : .62;
    ctx.globalAlpha = clamp01(.62 * flick * base);
    this.put(ctx, hot, FIRE.x + 20, FIRE.y + 66, 640, 220);
    ctx.globalAlpha = clamp01(.7 * flick * base);
    this.put(ctx, hot, FIRE.x, FIRE.y - 10, 300, 280);
    ctx.globalAlpha = clamp01(.62 * flick * base);
    this.put(ctx, warm, FIRE.x + 98, FIRE.y + 6, 130, 220);
    ctx.globalAlpha = clamp01(.5 * flick);
    this.put(ctx, warm, FIRE.x, FIRE.y - 14, 120);
    // Светлячки подсвечивают воздух вокруг себя
    if (night) for (const p of this.pool.items) if (p.live && p.kind === 5) {
      ctx.globalAlpha = p.alpha * .55;
      this.put(ctx, Tex.glow('200,255,120'), p.x, p.y, 120);
    }
  },

  /* ---------- Частицы ---------- */
  amount(kind) { let n = 0; for (const p of this.pool.items) if (p.live && p.kind === kind) n++; return n; },
  emit(dt, gust, calm) {
    const T = this.timers, { pool, FIRE, STEAM, TREE, night } = this, rnd = Math.random, C = n => Quality.count(n);
    let p;
    if (!calm && this.amount(1) < C(night ? 8 : 22)) {                  // пылинки
      p = pool.take(); p.kind = 1; p.x = rnd() * 1125; p.y = 500 + rnd() * 1150; p.vx = 4 + rnd() * 8; p.vy = -3 - rnd() * 8; p.life = 6 + rnd() * 6; p.a = 5 + rnd() * 9;
    }
    if (night && this.amount(5) < C(14)) {                              // светлячки
      p = pool.take(); p.kind = 5; p.path ??= new Float32Array(8);
      const P = p.path; P[0] = rnd() * 1125; P[1] = 1050 + rnd() * 620;
      for (let i = 2; i < 8; i += 2) { P[i] = P[0] + (rnd() - .5) * 420; P[i + 1] = P[1] + (rnd() - .5) * 340; }
      p.x = P[0]; p.y = P[1]; p.life = 1e9; p.vr = .16 + rnd() * .16; p.alpha = 0;
    }
    if ((T.flame -= dt) < 0 && this.amount(2) < C(15)) {                // огонь в печи
      T.flame = Quality.high ? .045 : .09;
      p = pool.take(); p.kind = 2; p.x = FIRE.x + (rnd() - .5) * 38; p.y = FIRE.y + rnd() * 5; p.vx = (rnd() - .5) * 10; p.vy = -52 - rnd() * 46; p.life = .5 + rnd() * .4; p.a = 34 + rnd() * 20; p.b = 8;
      p.x < FIRE.x ? p.vx += 8 : p.vx -= 8;
    }
    if (!calm && (T.spark -= dt) < 0 && this.amount(6) < 6) {           // искры над дровами
      T.spark = .35 + rnd() * .6;
      p = pool.take(); p.kind = 6; p.x = FIRE.x + (rnd() - .5) * 40; p.y = FIRE.y - 12; p.vx = (rnd() - .3) * 40; p.vy = -70 - rnd() * 70; p.life = .8 + rnd() * .8; p.a = 9 + rnd() * 7;
    }
    if (!calm && (T.steam -= dt) < 0 && this.amount(3) < C(12)) {       // пар над пароваркой
      T.steam = Quality.high ? .34 : .7;
      p = pool.take(); p.kind = 3; p.x = STEAM.x + (rnd() - .5) * 34; p.y = STEAM.y; p.vy = -48 - rnd() * 22; p.life = 3 + rnd() * 1.4; p.a = 46; p.b = 190 + rnd() * 70; p.rot = rnd() * 6; p.vr = (rnd() - .5) * 1.1; p.tex = Tex.smoke(rnd() * 3 | 0); p.stretch = .8 + rnd() * .3;
    }
    if (!calm && (T.petal -= dt * (1 + gust * 9)) < 0 && this.amount(4) < C(13)) {   // лепестки сакуры
      T.petal = 1 + rnd() * .9;
      p = pool.take(); p.kind = 4; p.x = TREE.x + (rnd() - .5) * 170; p.y = TREE.y + (rnd() - .5) * 90; p.vx = -14 - rnd() * 24; p.vy = 26 + rnd() * 26; p.life = 6 + rnd() * 3; p.a = 19 + rnd() * 11; p.rot = rnd() * 6; p.vr = (rnd() - .5) * 2.4; p.flip = 1.6 + rnd() * 2.6; p.tex = Tex.petal(rnd() * 3 | 0);
    }
    if (!calm && Quality.high && (T.big -= dt) < 0 && this.amount(7) < 2) {          // крупный размытый лепесток у самой камеры
      T.big = 4 + rnd() * 4;
      p = pool.take(); p.kind = 7; p.x = 1190; p.y = 700 + rnd() * 700; p.vx = -130 - rnd() * 80; p.vy = 50 + rnd() * 40; p.life = 11; p.a = 92 + rnd() * 46; p.rot = rnd() * 6; p.vr = .5; p.flip = 1.1; p.tex = this.soft(rnd() * 3 | 0);
    }
  },
  /* Размытие без фильтров: сильно уменьшить и растянуть обратно */
  soft(i) {
    return Tex.make('soft' + i, 48, 48, ctx => {
      const tiny = Tex.canvas(13), t = tiny.getContext('2d');
      t.drawImage(Tex.petal(i), 1, 1, 11, 11);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tiny, 0, 0, 48, 48);
    });
  },

  /* Передний план */
  drawFront(dt, now) {
    const ctx = this.wipe(2), res = this.res[2], { night, wind } = this, items = this.pool.items, D = this.DEPTH, SUN = this.SUN;
    for (let pass = 0; pass < 2; pass++) {                             // 0 — обычные, 1 — светящиеся
      ctx.globalCompositeOperation = pass ? Quality.blend : 'source-over';
      this.view(D.terrace, res);
      for (const p of items) {
        if (!p.live) continue;
        const glow = p.kind === 1 || p.kind === 2 || p.kind === 5 || p.kind === 6;
        if (glow !== !!pass) continue;
        p.t += dt;
        const u = p.t / p.life;
        if (u >= 1) { p.live = false; continue; }
        switch (p.kind) {
          case 1: {                                                    // пылинка вспыхивает, когда плывёт сквозь луч
            p.x += (p.vx + wind * 60 + Math.sin(now * .8 + p.seed) * 9) * dt; p.y += (p.vy + Math.cos(now * .7 + p.seed) * 6) * dt;
            let lit = .16;
            for (const r of this.RAYS) {
              const off = Math.abs((p.x - SUN.x) * Math.cos(r[0]) + (p.y - SUN.y) * Math.sin(r[0]));
              if (off < r[1] * .3) lit = Math.max(lit, (1 - off / (r[1] * .3)) * (.6 + .4 * Math.sin(now * r[3] * 1.7 + r[4])));
            }
            ctx.globalAlpha = Math.sin(u * Math.PI) * lit * (.65 + .35 * Math.sin(now * 5 + p.seed * 9)) * (night ? .5 : 1);
            this.put(ctx, Tex.ember(night ? '160,180,255' : '255,214,110'), p.x, p.y, p.a * (1 + lit));
            break;
          }
          case 2: {                                                    // язык огня
            p.x += (p.vx + Math.sin(now * 11 + p.seed) * 26) * dt; p.y += p.vy * dt;
            const size = mix(p.a, p.b, u * u);
            ctx.globalAlpha = (u < .15 ? u / .15 : 1 - (u - .15) / .85) * .9;
            this.put(ctx, Tex.flame(), p.x, p.y - size * .3, size, size * 1.45, Math.sin(now * 8 + p.seed) * .16);
            break;
          }
          case 3: {                                                    // пар: клубится, закручивается и тает
            p.y += p.vy * dt * (1 - u * .35); p.rot += p.vr * dt;
            p.x += (Math.sin(now * 1.1 + p.seed) * 24 * u + wind * 95 * u + 6) * dt;
            const size = mix(p.a, p.b, Math.sqrt(u));
            ctx.globalAlpha = Math.min(1, u * 5) * (1 - u) ** 1.4 * (night ? .5 : .85);
            this.put(ctx, p.tex, p.x, p.y, size, size * p.stretch, p.rot);
            break;
          }
          case 4: {                                                    // лепесток кувыркается: ширина меняется вместе с углом
            p.x += (p.vx - wind * 170 + Math.sin(now * 1.7 + p.seed) * 26) * dt; p.y += (p.vy * (1 - wind * .55) + Math.cos(now * 1.7 + p.seed) * 14) * dt;
            p.rot += p.vr * (1 + wind * 2) * dt;
            const turn = Math.cos(p.t * p.flip * (1 + wind * .4) + p.seed);
            ctx.globalAlpha = Math.min(1, u * 8, (1 - u) * 4) * (night ? .75 : 1);
            this.put(ctx, p.tex, p.x, p.y, p.a, p.a * (.72 + .28 * Math.abs(turn)), p.rot, Math.abs(turn) < .12 ? .12 : turn);
            break;
          }
          case 5: {                                                    // светлячок летит по кривым Безье, стык гладкий
            const P = p.path;
            p.a += p.vr * dt;
            if (p.a >= 1) {
              p.a -= 1;
              const dx = P[6] - P[4], dy = P[7] - P[5];
              P[0] = P[6]; P[1] = P[7]; P[2] = P[0] + dx; P[3] = P[1] + dy;
              P[6] = 60 + Math.random() * 1000; P[7] = 1020 + Math.random() * 640;
              P[6] = mix(P[0], P[6], .45); P[7] = mix(P[1], P[7], .6);
              P[4] = P[6] + (Math.random() - .5) * 260; P[5] = P[7] + (Math.random() - .5) * 220;
            }
            const a = p.a, b = 1 - a, c0 = b * b * b, c1 = 3 * b * b * a, c2 = 3 * b * a * a, c3 = a * a * a;
            p.x = c0 * P[0] + c1 * P[2] + c2 * P[4] + c3 * P[6]; p.y = c0 * P[1] + c1 * P[3] + c2 * P[5] + c3 * P[7];
            p.alpha = Math.min(1, p.t) * (.35 + .65 * Math.max(0, Math.sin(now * 1.6 + p.seed * 3)));
            ctx.globalAlpha = p.alpha;
            this.put(ctx, Tex.ember('205,255,110'), p.x, p.y, 24);
            break;
          }
          case 6:
            p.vy += 24 * dt; p.x += (p.vx + Math.sin(now * 6 + p.seed) * 30 + wind * 40) * dt; p.y += p.vy * dt;
            ctx.globalAlpha = 1 - u;
            this.put(ctx, Tex.ember('255,140,40'), p.x, p.y, p.a * (1 - u * .5));
            break;
          case 7:
            this.view(D.front, res);
            p.x += (p.vx - wind * 160) * dt; p.y += (p.vy + Math.sin(now + p.seed) * 40) * dt; p.rot += p.vr * dt;
            if (p.x < -120) p.live = false;
            ctx.globalAlpha = night ? .4 : .72;
            this.put(ctx, p.tex, p.x, p.y, p.a, p.a, p.rot, Math.cos(p.t * p.flip + p.seed) * .8 + .15);
            this.view(D.terrace, res);
            break;
        }
      }
      if (!pass && this.nearTex) {                                    // облака у самых глаз прикрывают низ сцены
        this.view(D.front, res);
        for (const c of this.fore) {
          c.x += c.v * dt * (1 + wind);
          if (c.x - c.w / 2 > 1200) c.x = -c.w / 2; else if (c.x + c.w / 2 < -80) c.x = 1200 + c.w / 2;
          ctx.globalAlpha = c.a;
          this.put(ctx, this.nearTex, c.x, c.y + Math.sin(now * .4 + c.w) * 7, c.w, c.w * .375);
        }
      }
    }
  },

  /* Порыв ветра и вспышка огня по нажатию на предметы */
  touch(id) {
    if (id === 'lanterns') this.kick = 1;
    if (id === 'stove') this.flare = 1;
    if (id === 'sakura') { this.gustT = 0; this.timers.petal = 0; }
  },
};
