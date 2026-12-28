'use strict';
/* ============================================================================
 * Живая пекарня: вся сцена рисуется на общем холсте Gfx. Порядок и глубина (сдвиг при наклоне телефона):
 *   небо, звёзды, облака → пагода с фонариками → терраса с предметами и героями
 *   → свет (лучи, ореолы, отсветы печи) → огонь, пар, лепестки → облака у самых глаз.
 * Все координаты — пиксели сцены 1125×2000, как в meta.js. В DOM от сцены остались только невидимые кнопки героев.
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

  LIGHT: .7,                                                          // доля «чистого света» в лучах и ореолах
  TONES: { cloud: 0xb4626a, puff: 0xc4787f, stove: 0xd2d6da, night: 0xa89b9d },   // ночной цвет предметов, 0xBBGGRR

  night: false, speaking: '',
  pool: new Pool(80), counts: new Int32Array(8),
  px: 0, py: 0, aimX: 0, aimY: 0, aimUntil: 0, tilt: false, tiltX: 0, tiltY: 0, restX: 0, restY: 0, t: 0,
  wind: 0, gust: 0, gustAt: 5, gustT: 9, timers: { flame: 0, steam: 0, petal: 2, spark: 0, meteor: 3, big: 1 },
  meteor: { t: 9, x: 0, y: 0, a: 0 }, swing: new Float32Array(4), kick: 0, flare: 0,
  cam: newPose(), dish: { pic: null, pose: newPose(), on: false },
  sky: null, pagoda: null, floor: null, rope: null, lampPics: null,

  init() {
    this.stage = $('#stage');
    const thing = (o, extra) => ({ id: o.id, x: o.x, y: o.y, w: o.width, h: o.width / o.ratio, z: o.z, away: ((o.x + o.width / 2 - SCENE.width / 2) / 420), pic: null, body: newPose(), whole: newPose(), ...extra });
    this.props = SCENE_OBJECTS.filter(o => o.id !== 'lanterns').map(o => thing(o, { ref: ASSETS.meta[o.id], actor: false }));
    this.cast = SCENE_CHARACTERS.map((o, i) => thing(o, { ref: null, actor: true, hidden: o.id === 'guest', fade: 1, phase: [0, 1.1, 1.8][i] }));
    this.players = [...this.props, ...this.cast].sort((a, b) => a.z - b.z);
    this.stars = Array.from({ length: 46 }, (_, i) => ({ x: Math.random() * 1125, y: Math.random() ** 1.3 * 860, s: 5 + (i * 7) % 13, p: i * 1.7, v: .5 + i % 5 * .17 }));
    this.clouds = [{ x: 120, y: 250, w: 420, v: 7, a: .85 }, { x: 760, y: 470, w: 280, v: 4.5, a: .65 }, { x: 500, y: 900, w: 520, v: 5.5, a: .75 }];
    this.fore = [{ x: 60, y: 1880, w: 640, v: 9, a: .85 }, { x: 1080, y: 1900, w: 720, v: -7, a: .9 }, { x: 560, y: 1985, w: 900, v: 5, a: .95 }];

    // Датчики только запоминают числа: рисование всегда идёт из requestAnimationFrame
    $('#bakery').addEventListener('pointermove', e => {
      const { box } = Stage;
      this.aimX = (e.clientX - box.left) / box.w * 2 - 1; this.aimY = (e.clientY - box.top) / box.h * 2 - 1; this.aimUntil = this.t + 2.5;
    }, { passive: true });
    // Наклон телефона. Точка покоя медленно подстраивается под то, как человек держит телефон.
    // Если датчика нет или доступ закрыт, остаётся плавное «дыхание» камеры
    addEventListener('deviceorientation', e => {
      if (e.gamma == null) return;
      if (!this.tilt) { this.tilt = true; this.restX = e.gamma; this.restY = e.beta; }
      this.restX = mix(this.restX, e.gamma, .01); this.restY = mix(this.restY, e.beta, .01);
      this.tiltX = Math.max(-1, Math.min(1, (e.gamma - this.restX) / 18)); this.tiltY = Math.max(-1, Math.min(1, (e.beta - this.restY) / 18));
    }, { passive: true });
  },
  who(id) { return this.cast.find(a => a.id === id); },
  prop(id) { return this.props.find(a => a.id === id); },

  start() { this.layout(); Stage.show('bakery', this); },
  stop() { this.pool.clear(); },
  relight() {
    const night = $('#app').classList.contains('has-night');
    if (night === this.night && this.baked) return;
    this.night = night;
    this.pool.clear();
    this.layout();
  },
  /* Дождаться, пока сцена запечена целиком: вместе с фонариками */
  async whenBaked() {
    let job;
    do { job = this.baking; await job; } while (job !== this.baking);
    await this.lamps;
    for (const p of this.players) if (p.ref) p.pic = Gfx.art(p.ref);
  },
  /* Фон догрузился уже после старта */
  rebake() {
    if (this.baked) this.baking = this.bake();
  },

  /* ---------- Размеры и запекание фона ---------- */
  layout() {
    const { box } = Stage, b = this.stage.getBoundingClientRect();
    if (!b.width) return;
    this.w = b.width; this.h = b.height; this.left = b.left - box.left; this.top = b.top - box.top; this.k = b.width / SCENE.width;
    Gfx.back = this.night ? [.31, .275, .53] : [.965, .863, .769];
    const key = [this.w, this.h, this.night].join();
    if (key === this.baked) return;
    this.baked = key;
    this.baking = this.bake();
  },
  async bake() {
    const key = this.baked;
    const [sky, pagoda, cloud] = await Promise.all([ASSETS.scene.sky, ASSETS.scene.pagoda, ASSETS.scene.cloud].map(pictureReady));
    if (key !== this.baked) return;
    const W = Math.min(1080, Math.round(this.w * Math.min(devicePixelRatio || 1, 2.5))), z = W / 1080, H = Math.round(1920 * z), { night } = this;
    const veil = (ctx, stops, to = 1920) => {
      const g = ctx.createLinearGradient(0, 0, 0, to);
      stops.forEach(([at, c]) => g.addColorStop(at, c));
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920);
    };
    const open = (height = H) => {
      const ctx = Tex.canvas(W, height).getContext('2d');
      ctx.scale(z, z);
      return ctx;
    };

    // Небо
    let ctx = open();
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

    const skyArt = ctx.canvas;

    // Пагода и пол: одна картинка, разрезанная мягким швом по нижней ступеньке, чтобы пол двигался вместе с героями
    ctx = open();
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
    const cut = 1290, f = open(Math.round((1920 - cut) * z));
    f.drawImage(ctx.canvas, 0, -cut, 1080, 1920);
    f.globalCompositeOperation = 'destination-in';
    let g = f.createLinearGradient(0, 0, 0, 50);
    g.addColorStop(0, '#0000'); g.addColorStop(1, '#000');
    f.fillStyle = g; f.fillRect(0, 0, 1080, 700);
    ctx.globalCompositeOperation = 'destination-out';
    g = ctx.createLinearGradient(0, 1345, 0, 1375);
    g.addColorStop(0, '#0000'); g.addColorStop(1, '#000');
    ctx.fillStyle = g; ctx.fillRect(0, 1345, 1080, 600);

    const old = [this.sky, this.pagoda, this.floor];
    this.sky = Gfx.add(skyArt, true); this.pagoda = Gfx.add(ctx.canvas, true); this.floor = Gfx.add(f.canvas, true);
    this.cloud = cloud && Gfx.art(ASSETS.scene.cloud);
    old.forEach(p => Gfx.drop(p));
  },
  /* Гирлянда: верёвка отдельно, каждый фонарик на своём узелке, чтобы качаться порознь */
  async hangLamps() {
    const art = await pictureReady(ASSETS.meta.lanterns);
    const rope = Tex.canvas(463, 269).getContext('2d');
    if (!art || art.src.startsWith('data:')) { if (art) rope.drawImage(art, 0, 0, 463, 269); this.rope = Gfx.add(rope.canvas); return; }
    const y = x => 4 + 53 * (1 - ((x - 231) / 229) ** 2);
    for (const [width, color, lift] of [[7, '#4a2a22', 0], [4.4, '#8f5f49', 0], [1.4, '#c79a7e', -1]]) {
      rope.lineWidth = width; rope.strokeStyle = color; rope.lineCap = 'round';
      rope.beginPath();
      for (let x = 4; x <= 459; x += 5) rope.lineTo(x, y(x) + lift);
      rope.stroke();
    }
    this.rope = Gfx.add(rope.canvas);
    this.lampPics = this.LAMPS.map(([x, knot, cap, bottom]) => {
      const h = bottom - knot + 8, dy = cap - knot + 6, ctx = Tex.canvas(98, h).getContext('2d');
      ctx.drawImage(art, x - 7, knot - 8, 14, 16, 42, 0, 14, 16);                       // узелок
      ctx.drawImage(art, x - 17, knot + 8, 34, dy - 14, 32, 16, 34, dy - 14);           // дужка
      ctx.drawImage(art, x - 49, knot - 8 + dy, 98, h - dy, 0, dy, 98, h - dy);         // сам фонарик
      return Gfx.add(ctx.canvas);
    });
  },

  /* ---------- Движение ---------- */
  update(dt, now) {
    this.t = now;
    const calm = calmMotion.matches, T = this.timers;
    // Камера: палец или мышь → наклон → «дыхание»
    const finger = this.aimUntil > now, led = finger || this.tilt;
    const ax = finger ? this.aimX : this.tiltX, ay = finger ? this.aimY : this.tiltY;
    const tx = calm ? 0 : (led ? ax * .85 : 0) + Math.sin(now * .42) * (led ? .15 : .7);
    const ty = calm ? 0 : (led ? ay * .7 : 0) + Math.sin(now * .31 + 1) * (led ? .15 : .6);
    this.px += (tx - this.px) * Math.min(1, dt * 2.6);
    this.py += (ty - this.py) * Math.min(1, dt * 2.6);
    // Ветер: лёгкий фон и порывы раз в 7–13 секунд
    if (now > this.gustAt) { this.gustT = 0; this.gustAt = now + 7 + Math.random() * 6; }
    this.gustT += dt;
    const g = this.gustT < 3 ? Math.sin(this.gustT / 3 * Math.PI) : 0, gust = this.gust = g * g;
    this.wind = calm ? 0 : .12 + Math.sin(now * .5) * .08 + gust;
    this.kick *= Math.exp(-dt * 1.1); this.flare *= Math.exp(-dt * 3);
    for (let i = 0; i < 4; i++) this.swing[i] = calm ? 0 : (Math.sin(now * (1.75 + i * .13) + i * 1.9) * (2.6 + gust * 3 + this.kick * 9) + gust * 5 * Math.sin(now * 3 + i)) * Math.PI / 180;
    // Говорящий сейчас виден крупно в диалоге, его двойник на террасе тает
    for (let i = 0; i < this.cast.length; i++) { const a = this.cast[i]; a.fade = clamp01(a.fade + (a.id === this.speaking ? -dt : dt) / .18); }
    for (let i = 0; i < this.clouds.length; i++) { const c = this.clouds[i]; c.x += c.v * (1 + this.wind * 2) * dt; if (c.x - c.w / 2 > 1200) c.x = -c.w / 2 - 60; }
    for (let i = 0; i < this.fore.length; i++) { const c = this.fore[i]; c.x += c.v * dt * (1 + this.wind); if (c.x - c.w / 2 > 1200) c.x = -c.w / 2; else if (c.x + c.w / 2 < -80) c.x = 1200 + c.w / 2; }
    if (this.night) {
      const m = this.meteor;
      if ((T.meteor -= dt) < 0) { T.meteor = 4 + Math.random() * 6; m.t = 0; m.x = 350 + Math.random() * 750; m.y = -this.top / this.k + 40 + Math.random() * 180; m.a = 2.45 + Math.random() * .3; }
      if (m.t < 1) m.t += dt * 1.25;
    }
    this.move(dt, now);
    this.emit(dt, gust, calm);
  },
  emit(dt, gust, calm) {
    const T = this.timers, { pool, FIRE, STEAM, TREE, night, counts } = this, rnd = Math.random;
    let p;
    if (!calm && counts[1] < (night ? 8 : 22)) {                       // пылинки
      p = pool.take(); p.kind = 1; p.x = rnd() * 1125; p.y = 500 + rnd() * 1150; p.vx = 4 + rnd() * 8; p.vy = -3 - rnd() * 8; p.life = 6 + rnd() * 6; p.a = 5 + rnd() * 9; p.show = 0;
    }
    if (night && counts[5] < 14) {                                     // светлячки
      p = pool.take(); p.kind = 5;
      const P = p.path; P[0] = rnd() * 1125; P[1] = 1050 + rnd() * 620;
      for (let i = 2; i < 8; i += 2) { P[i] = P[0] + (rnd() - .5) * 420; P[i + 1] = P[1] + (rnd() - .5) * 340; }
      p.x = P[0]; p.y = P[1]; p.a = 0; p.life = 1e9; p.vr = .16 + rnd() * .16; p.show = 0;
    }
    if ((T.flame -= dt) < 0 && counts[2] < 15) {                       // огонь в печи
      T.flame = .045;
      p = pool.take(); p.kind = 2; p.x = FIRE.x + (rnd() - .5) * 38; p.y = FIRE.y + rnd() * 5; p.vx = (rnd() - .5) * 10; p.vy = -52 - rnd() * 46; p.life = .5 + rnd() * .4; p.a = 34 + rnd() * 20; p.b = 8; p.show = 0;
      p.vx += p.x < FIRE.x ? 8 : -8;
    }
    if (!calm && (T.spark -= dt) < 0 && counts[6] < 6) {               // искры над дровами
      T.spark = .35 + rnd() * .6;
      p = pool.take(); p.kind = 6; p.x = FIRE.x + (rnd() - .5) * 40; p.y = FIRE.y - 12; p.vx = (rnd() - .3) * 40; p.vy = -70 - rnd() * 70; p.life = .8 + rnd() * .8; p.a = 9 + rnd() * 7; p.show = 0;
    }
    if (!calm && (T.steam -= dt) < 0 && counts[3] < 12) {              // пар над пароваркой
      T.steam = .34;
      p = pool.take(); p.kind = 3; p.x = STEAM.x + (rnd() - .5) * 34; p.y = STEAM.y; p.vy = -48 - rnd() * 22; p.life = 3 + rnd() * 1.4; p.a = 46; p.b = 190 + rnd() * 70; p.rot = rnd() * 6; p.vr = (rnd() - .5) * 1.1; p.tex = Spr.smoke[rnd() * 3 | 0]; p.stretch = .8 + rnd() * .3; p.show = 0;
    }
    if (!calm && (T.petal -= dt * (1 + gust * 9)) < 0 && counts[4] < 13) {   // лепестки сакуры
      T.petal = 1 + rnd() * .9;
      p = pool.take(); p.kind = 4; p.x = TREE.x + (rnd() - .5) * 170; p.y = TREE.y + (rnd() - .5) * 90; p.vx = -14 - rnd() * 24; p.vy = 26 + rnd() * 26; p.life = 6 + rnd() * 3; p.a = 19 + rnd() * 11; p.rot = rnd() * 6; p.vr = (rnd() - .5) * 2.4; p.flip = 1.6 + rnd() * 2.6; p.tex = Spr.petal[rnd() * 3 | 0]; p.show = 0;
    }
    if (!calm && (T.big -= dt) < 0 && counts[7] < 2) {                 // крупный размытый лепесток у самой камеры
      T.big = 4 + rnd() * 4;
      p = pool.take(); p.kind = 7; p.x = 1190; p.y = 700 + rnd() * 700; p.vx = -130 - rnd() * 80; p.vy = 50 + rnd() * 40; p.life = 11; p.a = 92 + rnd() * 46; p.rot = rnd() * 6; p.vr = .5; p.flip = 1.1; p.tex = Spr.soft[rnd() * 3 | 0]; p.show = 0;
    }
  },
  /* Частицы: новое место, размер и прозрачность. Рисование только читает эти числа */
  move(dt, now) {
    const { night, wind, counts, SUN, RAYS } = this, items = this.pool.items;
    counts.fill(0);
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.live) continue;
      p.t += dt;
      const u = p.t / p.life;
      if (u >= 1) { p.live = false; continue; }
      counts[p.kind]++;
      switch (p.kind) {
        case 1: {                                                      // пылинка вспыхивает, когда плывёт сквозь луч
          p.x += (p.vx + wind * 60 + Math.sin(now * .8 + p.seed) * 9) * dt; p.y += (p.vy + Math.cos(now * .7 + p.seed) * 6) * dt;
          let lit = .16;
          for (let j = 0; j < RAYS.length; j++) {
            const r = RAYS[j], off = Math.abs((p.x - SUN.x) * r[5] + (p.y - SUN.y) * r[6]) / (r[1] * .3);
            if (off < 1) lit = Math.max(lit, (1 - off) * (.6 + .4 * Math.sin(now * r[3] * 1.7 + r[4])));
          }
          p.show = Math.sin(u * Math.PI) * lit * (.65 + .35 * Math.sin(now * 5 + p.seed * 9)) * (night ? .5 : 1);
          p.size = p.a * (1 + lit);
          break;
        }
        case 2:                                                        // язык огня
          p.x += (p.vx + Math.sin(now * 11 + p.seed) * 26) * dt; p.y += p.vy * dt;
          p.size = mix(p.a, p.b, u * u); p.rot = Math.sin(now * 8 + p.seed) * .16;
          p.show = (u < .15 ? u / .15 : 1 - (u - .15) / .85) * .9;
          break;
        case 3:                                                        // пар: клубится, закручивается и тает
          p.y += p.vy * dt * (1 - u * .35); p.rot += p.vr * dt;
          p.x += (Math.sin(now * 1.1 + p.seed) * 24 * u + wind * 95 * u + 6) * dt;
          p.size = mix(p.a, p.b, Math.sqrt(u));
          p.show = Math.min(1, u * 5) * Math.pow(1 - u, 1.4) * (night ? .5 : .85);
          break;
        case 4: {                                                      // лепесток кувыркается: ширина меняется вместе с углом
          p.x += (p.vx - wind * 170 + Math.sin(now * 1.7 + p.seed) * 26) * dt; p.y += (p.vy * (1 - wind * .55) + Math.cos(now * 1.7 + p.seed) * 14) * dt;
          p.rot += p.vr * (1 + wind * 2) * dt;
          const turn = Math.cos(p.t * p.flip * (1 + wind * .4) + p.seed), wide = Math.abs(turn);
          p.show = Math.min(1, u * 8, (1 - u) * 4) * (night ? .75 : 1);
          p.size = p.a; p.stretch = .72 + .28 * wide; p.turn = wide < .12 ? .12 : turn;
          break;
        }
        case 5: {                                                      // светлячок летит по кривым Безье, стык гладкий
          const P = p.path;
          p.a += p.vr * dt;
          if (p.a >= 1) {
            p.a -= 1;
            const dx = P[6] - P[4], dy = P[7] - P[5];
            P[0] = P[6]; P[1] = P[7]; P[2] = P[0] + dx; P[3] = P[1] + dy;
            P[6] = mix(P[0], 60 + Math.random() * 1000, .45); P[7] = mix(P[1], 1020 + Math.random() * 640, .6);
            P[4] = P[6] + (Math.random() - .5) * 260; P[5] = P[7] + (Math.random() - .5) * 220;
          }
          const a = p.a, b = 1 - a, c0 = b * b * b, c1 = 3 * b * b * a, c2 = 3 * b * a * a, c3 = a * a * a;
          p.x = c0 * P[0] + c1 * P[2] + c2 * P[4] + c3 * P[6]; p.y = c0 * P[1] + c1 * P[3] + c2 * P[5] + c3 * P[7];
          p.show = Math.min(1, p.t) * (.35 + .65 * Math.max(0, Math.sin(now * 1.6 + p.seed * 3)));
          break;
        }
        case 6:
          p.vy += 24 * dt; p.x += (p.vx + Math.sin(now * 6 + p.seed) * 30 + wind * 40) * dt; p.y += p.vy * dt;
          p.show = 1 - u; p.size = p.a * (1 - u * .5);
          break;
        case 7:
          p.x += (p.vx - wind * 160) * dt; p.y += (p.vy + Math.sin(now + p.seed) * 40) * dt; p.rot += p.vr * dt;
          if (p.x < -120) p.live = false;
          p.show = night ? .4 : .72; p.size = p.a; p.turn = Math.cos(p.t * p.flip + p.seed) * .8 + .15;
          break;
      }
    }
  },

  /* ---------- Рисование: только спрайты из атласа ---------- */
  /* Вид слоя: запас по краям, сдвиг глубины и наезд камеры к столику */
  view(depth) {
    const { w, h, k, OVERSCAN: O } = this, Z = this.cam.sx;
    Gfx.view(k * O * Z, this.left + w * .6 + Z * (w * (.5 - O / 2 - .6) - this.px * depth), this.top + h * .71 + Z * (h * (.5 - O / 2 - .71) - this.py * depth * .55));
  },
  /* Точка сцены → координаты на экране (для эффектов поверх сцены) */
  spot(x, y) {
    this.view(this.DEPTH.terrace);
    const { s, ox, oy, res } = Gfx;
    return [(ox + x * s) / res, (oy + y * s) / res];
  },
  draw() {
    if (!this.w) return;
    const { night, t: now, DEPTH: D, LIGHT: K } = this, G = Gfx, WHITE = 0xffffff;
    this.view(D.sky);
    G.put(this.sky, 562.5, 1000, 1125, 2000, 0, 1, 1, 0);
    if (night) {
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        G.put(Spr.star, s.x, s.y, s.s * 1.9, s.s * 1.9, 0, 1, (.35 + .65 * Math.abs(Math.sin(now * s.v + s.p))) * clamp01(1.25 - s.y / 900), 1);
      }
      const m = this.meteor;                                           // падающая звезда
      if (m.t < 1) {
        const e = Math.sin(clamp01(m.t) * Math.PI), d = 620 * m.t, cos = Math.cos(m.a), sin = Math.sin(m.a), x = m.x + cos * d, y = m.y + sin * d;
        G.put(Spr.blade, x - cos * 130, y - sin * 130, 260, 13, m.a, 1, e, 1);
        G.put(Spr.meteor, x, y, 46, 46, now * 2, 1, e, 1);
      }
      G.tint = this.TONES.cloud;
    }
    this.view(D.back);
    for (let i = 0; i < this.clouds.length; i++) { const c = this.clouds[i]; G.put(this.cloud, c.x, c.y + Math.sin(now * .3 + c.w) * 5, c.w, c.w * .284, 0, 1, c.a * (night ? .55 : 1), 0); }
    G.tint = WHITE;

    this.view(D.pagoda);
    G.put(this.pagoda, 562.5, 1000, 1125, 2000, 0, 1, 1, 0);
    const q = 420 / 463;
    G.put(this.rope, 562, 1046 + 134.5 * q, 420, 269 * q, 0, 1, 1, 0);
    if (this.lampPics) for (let i = 0; i < 4; i++) {
      const L = this.LAMPS[i], h = L[3] - L[1] + 8, a = this.swing[i], r = (h / 2 - 8) * q;
      G.put(this.lampPics[i], 352 + L[0] * q - Math.sin(a) * r, 1046 + L[1] * q + Math.cos(a) * r, 98 * q, h * q, a, 1, 1, 0);
    }

    this.view(D.terrace);
    G.put(this.floor, 562.5, 1671.9, 1125, 656.25, 0, 1, 1, 0);
    let served = !this.dish.on;
    for (let i = 0; i < this.players.length; i++) {
      const o = this.players[i];
      if (!served && o.z > 8) { served = true; this.drawDish(); }
      if (o.actor) this.drawActor(o, now); else this.drawProp(o, now);
    }
    this.drawLight(now, K, q);
    this.drawFront(now, K);
  },
  shadows(o, cx, cy, sx, sy, alpha, drop1, drop2) {                    // drop — где низ тени, в долях высоты
    const { w, h } = o, H = h * .13, y1 = h * (drop1 - .5) - H, y2 = h * (drop2 - .56), W = w * .56;
    if (this.night) Gfx.quad(Spr.shadeNight, W * sx, 0, 0, H * 1.35 * sy, cx + o.away * w * 1.12 * sx, cy + (y1 + h * .0676) * sy, alpha, 0);
    else Gfx.quad(Spr.shade, W * sx, 0, -.445 * H * sx, H * sy, cx + w * .168 * sx, cy + (y1 + h * .0104) * sy, alpha, 0);
    if (o.id !== 'bridge') Gfx.quad(Spr.foot, w * .44 * sx, 0, 0, h * .06 * sy, cx, cy + y2 * sy, alpha, 0);
  },
  drawProp(o, now) {
    const { w, h, body: b } = o, cx = o.x + w / 2, foot = o.y + h, a = o.id === 'sakura' && !calmMotion.matches ? -Math.cos(now * .8976) * .0227 : 0;
    if (!o.pic && !(o.pic = Gfx.art(o.ref))) return;
    this.shadows(o, cx, o.y + h / 2, 1, 1, 1, 1.05, 1.02);
    if (this.night) Gfx.tint = o.id === 'stove' ? this.TONES.stove : this.TONES.night;
    Gfx.put(o.pic, cx + Math.sin(a) * h / 2, foot - Math.cos(a) * h * b.sy / 2, w * b.sx, h * b.sy, a, 1, 1, 0);
    Gfx.tint = 0xffffff;
  },
  /* whole двигает героя вместе с тенью и облачком, body — только его самого, от ступней вверх */
  drawActor(o, now) {
    if (o.hidden || o.fade <= 0) return;
    if (!o.pic && !(o.pic = o.ref && Gfx.art(o.ref))) return;
    const { w, h, whole: W, body: b } = o, alpha = W.a * o.fade, cx = o.x + w / 2 + W.x * w, cy = o.y + h / 2 + W.y * h;
    const e = calmMotion.matches ? 0 : (1 - Math.cos((now + o.phase) * 2.4166)) / 2, bx = b.sx * (1 + .015 * e), by = b.sy * (1 - .025 * e);
    this.shadows(o, cx, cy, W.sx, W.sy, alpha, 1.2, 1.15);
    Gfx.tint = this.night ? this.TONES.night : 0xffffff;
    const H = h * by * W.sy, foot = cy + h * (.5 + b.y) * W.sy;
    Gfx.put(o.pic, cx, foot - H / 2, w * bx * W.sx, H, 0, 1, alpha, 0);
    if (o.id === 'bao' && this.bow) {
      const p = Gfx.art(ASSETS.shop.bow), s = p ? Math.min(w * .3 / p.w, h * .2 / p.h) : 0;
      if (p) Gfx.put(p, cx + (.47 - .5) * w * bx * W.sx, foot - .28 * H, p.w * s * bx * W.sx, p.h * s * by * W.sy, 0, 1, alpha, 0);
    }
    if (this.night) Gfx.tint = this.TONES.puff;
    Gfx.put(Spr.puff, cx, cy + h * (.75 - .5 * 1.18 * .375) * W.sy, w * 1.18 * W.sx, w * 1.18 * .375 * W.sy, 0, 1, alpha, 0);
    Gfx.tint = 0xffffff;
  },
  drawDish() {
    const { pic, pose: p } = this.dish, w = 66 / this.k;
    if (this.night) Gfx.tint = this.TONES.stove;                         // тарелку греет свет фонариков
    Gfx.put(pic, 695.25, 1488, w * p.sx, w * Dish.HEIGHT * p.sy, 0, 1, p.a, 0);
    Gfx.tint = 0xffffff;
  },
  drawLight(now, K, q) {
    const { night, SUN, RAYS, FIRE } = this, G = Gfx;
    const flick = .82 + Math.sin(now * 9.1) * .05 + Math.sin(now * 14.7 + 1) * .05 + Math.sin(now * 3.3) * .07 + this.flare * .4;
    this.view(this.DEPTH.pagoda);
    // Объёмные лучи: каждый дышит и чуть поворачивается сам по себе
    for (let i = 0; i < RAYS.length; i++) {
      const r = RAYS[i], a = r[0] + Math.sin(now * .06 + r[4]) * .025, L = 2500;
      G.put(Spr.ray, SUN.x - Math.sin(a) * L / 2, SUN.y + Math.cos(a) * L / 2, r[1], L, a, 1, r[2] * (.55 + .45 * Math.sin(now * r[3] * 1.7 + r[4])) * (night ? .16 : .55), K);
    }
    // Фонарики: янтарный ореол едет вместе с фонариком
    for (let i = 0; i < 4; i++) {
      const a = this.swing[i], L = 92 * q, X = 352 + this.LAMPS[i][0] * q - Math.sin(a) * L, Y = 1046 + this.LAMPS[i][1] * q + Math.cos(a) * L;
      const power = (night ? .72 : .26) * (.88 + .12 * Math.sin(now * 2.2 + i * 2)), R = night ? 300 : 210;
      G.put(Spr.amber, X, Y, R, R, 0, 1, power, K);
      G.put(Spr.amber, X, Y, 90, 90, 0, 1, power * .8, K);
    }
    if (night) {                                                       // окна дышат тёплым светом
      G.put(Spr.amber, 563, 1190, 560, 420, 0, 1, .34 + .05 * Math.sin(now * 1.3), K);
      G.put(Spr.amber, 563, 830, 640, 300, 0, 1, .22 + .04 * Math.sin(now * 1.1 + 2), K);
    }
    // Печь: свет на досках террасы, на кирпичах и на краю фартука Бао
    this.view(this.DEPTH.terrace);
    const base = flick * (night ? 1 : .62);
    G.put(Spr.hot, FIRE.x + 20, FIRE.y + 66, 640, 220, 0, 1, clamp01(.62 * base), K);
    G.put(Spr.hot, FIRE.x, FIRE.y - 10, 300, 280, 0, 1, clamp01(.7 * base), K);
    G.put(Spr.warm, FIRE.x + 98, FIRE.y + 6, 130, 220, 0, 1, clamp01(.62 * base), K);
    G.put(Spr.warm, FIRE.x, FIRE.y - 14, 120, 120, 0, 1, clamp01(.5 * flick), K);
  },
  /* Передний план: сначала весь пар и лепестки, потом облака у самых глаз, потом весь огонь и огоньки */
  drawFront(now, K) {
    const { night, DEPTH: D } = this, items = this.pool.items, G = Gfx;
    this.view(D.terrace);
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (p.live && (p.kind === 3 || p.kind === 4)) G.put(p.tex, p.x, p.y, p.size, p.size * p.stretch, p.rot, p.kind === 4 ? p.turn : 1, p.show, 0);
    }
    this.view(D.front);
    for (let i = 0; i < items.length; i++) { const p = items[i]; if (p.live && p.kind === 7) G.put(p.tex, p.x, p.y, p.size, p.size, p.rot, p.turn, p.show, 0); }
    if (night) G.tint = this.TONES.cloud;
    for (let i = 0; i < this.fore.length; i++) { const c = this.fore[i]; G.put(Spr.puff, c.x, c.y + Math.sin(now * .4 + c.w) * 7, c.w, c.w * .375, 0, 1, c.a, 0); }
    G.tint = 0xffffff;
    this.view(D.terrace);
    const dust = night ? Spr.dustNight : Spr.dustDay;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.live) continue;
      if (p.kind === 1) G.put(dust, p.x, p.y, p.size, p.size, 0, 1, p.show, 1);
      else if (p.kind === 2) G.put(Spr.flame, p.x, p.y - p.size * .3, p.size, p.size * 1.45, p.rot, 1, p.show, K);
      else if (p.kind === 6) G.put(Spr.spark, p.x, p.y, p.size, p.size, 0, 1, p.show, 1);
      else if (p.kind === 5) { G.put(Spr.lime, p.x, p.y, 120, 120, 0, 1, p.show * .55, K); G.put(Spr.firefly, p.x, p.y, 24, 24, 0, 1, p.show, 1); }
    }
  },

  /* Порыв ветра и вспышка огня по нажатию на предметы */
  touch(id) {
    if (id === 'lanterns') this.kick = 1;
    if (id === 'stove') this.flare = 1;
    if (id === 'sakura') { this.gustT = 0; this.timers.petal = 0; }
  },
};
for (const r of BakeryFx.RAYS) r.push(Math.cos(r[0]), Math.sin(r[0]));   // направления лучей считаем один раз
