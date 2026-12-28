'use strict';
/* ============================================================================
 * Эффекты поверх обоих экранов: искры, пар, ударная волна, клинок ветра, молнии, полёт фишек.
 * Рисуются на том же холсте Gfx поверх сцены, частицы берутся из пула на 150 штук.
 * Координаты во всех методах — пиксели внутри #app.
 * ==========================================================================*/
const TILE_FX = {
  bao:      { shape: 'dot',   colors: ['255,246,230', '255,222,184', '244,200,160'] },
  tea:      { shape: 'dot',   colors: ['127,232,180', '79,200,145', '214,250,228'] },
  mandarin: { shape: 'dot',   colors: ['255,178,87', '255,138,31', '255,224,168'] },
  lantern:  { shape: 'spark', colors: ['255,226,122', '255,201,60', '255,150,60'] },
  lotus:    { shape: 'dot',   colors: ['150,214,255', '111,182,242', '227,244,255'] },
  special:  { shape: 'spark', colors: ['255,255,255', '255,226,122', '159,240,238'] },
};
const GOLD = ['255,214,90', '255,240,170', '255,170,50'];
/* Готовые спрайты цветов: считаются один раз при первом обращении */
const lazy = (o, name, make) => { let v; Object.defineProperty(o, name, { get: () => v ||= make(), enumerable: false }); };
for (const f of Object.values(TILE_FX)) lazy(f, 'pics', () => f.colors.map(c => Gfx.tex(f.shape === 'spark' ? Tex.star(c) : Tex.ember(c))));
lazy(GOLD, 'stars', () => GOLD.map(c => Gfx.tex(Tex.star(c))));
lazy(GOLD, 'embers', () => GOLD.map(c => Gfx.tex(Tex.ember(c))));

const Fx = {
  K: .85,                // доля «чистого света» у искр и вспышек
  pool: new Pool(150),
  actors: [],            // волны, клинки, молнии и летящие фишки: { t, life, u, move(u, dt), draw(u), done }
  notes: Array.from({ length: 14 }, () => ({ n: 0, chars: new Uint8Array(6), x: 0, y: 0, big: false, pose: newPose() })), nextNote: 0,
  RISE: [key(0, 0, .4, .4, 0, 0, 0), key(0, -.2, 1.1, 1.1, 0, 1, .22), key(0, -.45, 1, 1, 0, 1, .6), key(0, -1.2, .95, .95, 0, 0, 1)],
  get layer() { return $('#fx'); },
  init() { lazy(this, 'sparks', () => ({
    fire: ['255,190,70', '255,120,30', '255,240,190'].map(c => Gfx.tex(Tex.ember(c))), gust: ['255,214,90', '120,240,225'].map(c => Gfx.tex(Tex.ember(c))),
    flash: Gfx.tex(Tex.glow('255,250,225')), blaze: Gfx.tex(Tex.glow('255,120,40')), gold: Gfx.tex(Tex.glow('255,214,130')), tail: Gfx.tex(Tex.glow('255,205,90')), nose: Gfx.tex(Tex.glow('190,255,245')), lotus: Gfx.tex(Tex.glow('255,235,255')),
  })); },
  center(node) {
    const b = node.getBoundingClientRect(), { box } = Stage;
    return [b.left - box.left + b.width / 2, b.top - box.top + b.height / 2];
  },
  /* DOM-узел для того, что летит над кнопками и окнами: бустер из лотка и конфетти */
  spawn(node, x, y, frames, options, host = this.layer) {
    node.style.left = x + 'px';
    node.style.top = y + 'px';
    host.append(node);
    return animate(node, frames, { fill: 'both', ...options }).then(() => node.remove());
  },

  /* ---------- Кадр ---------- */
  act(life, act, done, delay = 0) { this.actors.push({ t: -delay, life, u: 0, move: act.move, draw: act.draw, done }); },
  update(dt) {
    const { actors } = this, items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.live) continue;
      p.t += dt;
      const u = p.t / p.life;
      if (u >= 1) { p.live = false; continue; }
      const slow = Math.exp(-p.drag * dt);
      p.vx *= slow; p.vy = p.vy * slow + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      p.size = mix(p.a, p.b, 1 - (1 - u) * (1 - u));
      p.show = p.alpha * (u < .1 ? u * 10 : 1) * (1 - u * u);
      p.turn = p.flip ? Math.cos(p.t * p.flip + p.seed) : 1;
    }
    let left = 0;
    const n = actors.length;                                           // новые эффекты, рождённые внутри move, сохранятся в хвосте
    for (let i = 0; i < n; i++) {
      const a = actors[i];
      a.t += dt;
      if (a.t >= a.life) { a.done?.(); continue; }
      if (a.t >= 0) { a.u = a.t / a.life; a.move?.(a.u, dt); }
      actors[left++] = a;
    }
    for (let i = n; i < actors.length; i++) actors[left++] = actors[i];
    actors.length = left;
  },
  draw() {
    const G = Gfx, { actors, notes } = this, items = this.pool.items;
    G.view(1, 0, 0);
    for (let i = 0; i < items.length; i++) { const p = items[i]; if (p.live && !p.add) G.put(p.tex, p.x, p.y, p.size, p.size * p.stretch, p.rot, p.turn, p.show, 0); }
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.live || !p.add) continue;
      if (p.kind === 1) {                                              // раскалённая искра вытянута вдоль скорости
        const v = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        G.put(p.tex, p.x, p.y, p.size * (1 + Math.min(v / 130, 3.4)), p.size, Math.atan2(p.vy, p.vx), 1, p.show, this.K);
      } else G.put(p.tex, p.x, p.y, p.size, p.size, p.rot, 1, p.show, this.K);
    }
    for (let i = 0; i < actors.length; i++) if (actors[i].t >= 0) actors[i].draw(actors[i].u);
    for (let i = 0; i < notes.length; i++) if (notes[i].pose.anim) this.drawNote(notes[i]);
    if (Stage.name === 'match') BoardSkin.drawCombo();
  },
  /* Одна частица */
  bit(x, y, tex, size, life) {
    const p = this.pool.take();
    p.x = x; p.y = y; p.tex = tex; p.a = size; p.b = size * .2; p.life = life; p.show = 0;
    return p;
  },

  /* ---------- Частицы ---------- */
  burst(x, y, colors, count = 8, spread = 46, shape = 'dot') {
    if (calmMotion.matches) return;
    for (let i = 0; i < count; i++) {
      const a = Math.PI * 2 * (i + Math.random()) / count, v = spread * (2.4 + Math.random() * 3), rgb = colors[i % colors.length];
      const tex = shape === 'petal' ? Spr.petal[i % 3] : Gfx.tex(shape === 'shard' ? Tex.shard(rgb) : shape === 'spark' ? Tex.star(rgb) : Tex.ember(rgb));
      const p = this.bit(x, y, tex, (shape === 'dot' ? 13 : shape === 'spark' ? 21 : 12) + Math.random() * 9, .5 + Math.random() * .35);
      p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v - 30; p.drag = 4.4; p.g = 260;
      p.rot = Math.random() * 6; p.vr = (Math.random() - .5) * 12;
      p.add = shape === 'dot' || shape === 'spark';
      if (shape === 'shard') { p.b = p.a * .7; p.g = 620; p.drag = 2; }
      if (shape === 'petal') { p.a += 5; p.b = p.a * .7; p.flip = 5; p.g = 90; p.life += .5; }
    }
  },
  /* Клубы муки и пара */
  puffs(x, y, count = 5, spread = 30, size = 26, tone = '') {
    if (calmMotion.matches) return;
    for (let i = 0; i < count; i++) {
      const a = Math.PI * 2 * (i + Math.random() * .8) / count, v = spread * (1.6 + Math.random() * 1.6);
      const p = this.bit(x + Math.cos(a) * spread * .2, y + Math.sin(a) * spread * .2, (tone === 'warm' ? Spr.warmSmoke : Spr.smoke)[i % 3], size * .9, .6 + Math.random() * .4);
      p.b = size * (1.9 + Math.random() * .7); p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.drag = 3.2; p.g = -70; p.rot = a; p.vr = (Math.random() - .5) * 3;
    }
  },
  /* Фишка приземлилась: два облачка муки разлетаются вдоль пола клетки */
  dust(x, y, size) {
    if (calmMotion.matches) return;
    for (let side = -1; side < 2; side += 2) {
      const p = this.bit(x + side * size * .2, y + size * .42, Spr.dustSmoke[side + 1], size * .2, .3 + Math.random() * .12);
      p.b = size * .58; p.vx = side * size * 2.1; p.vy = -size * .35; p.drag = 5; p.alpha = .8;
    }
  },
  /* Горячий пар за летящей тарелкой. */
  steam(x, y, size) {
    if (calmMotion.matches) return;
    const p = this.bit(x + (Math.random() - .5) * size * .5, y, Spr.smoke[Math.random() * 3 | 0], size * .5, .8 + Math.random() * .4);
    p.b = size * 1.5; p.vy = -46; p.vx = (Math.random() - .5) * 20; p.vr = 1; p.rot = Math.random() * 6; p.alpha = .9;
  },
  /* Очки над рядом: цифры — готовые спрайты, строка собирается из них */
  digits() {
    return this.glyphs ||= [[19, ['#ffffff', '#fff3cf', '#ffdc8c']], [23, ['#fff8dc', '#ffdf7e', '#ffb52e']]].map(([size, ramp]) => [...'0123456789+'].map(ch => this.word(ch, size, ramp, 3.4)));
  },
  FONT: size => `700 ${size}px 'Balsamiq Sans', 'Trebuchet MS', sans-serif`,
  /* Надпись с вертикальным градиентом и тонкой обводкой; glow — мягкое золотое сияние позади. Холст втрое плотнее экрана */
  word(text, size, ramp, stroke, glow = 0) {
    const ctx = Tex.canvas(1).getContext('2d'), c = ctx.canvas, pad = stroke + 2 + glow;
    ctx.font = this.FONT(size);
    const wide = ctx.measureText(text).width, w = Math.ceil(wide + pad * 2), h = Math.ceil(size * 1.2 + pad * 2);
    c.width = w * 3; c.height = h * 3;
    ctx.scale(3, 3); ctx.translate(w / 2, h / 2);
    if (glow) {
      ctx.save(); ctx.scale(w / 2, h / 2);
      ctx.fillStyle = Tex.radial(ctx, 0, 0, 1, [[0, '#ffb93cb0'], [.5, '#ffa52e60'], [1, '#ff9a2000']]); ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    ctx.font = this.FONT(size); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = stroke; ctx.strokeStyle = '#8a3a1c'; ctx.strokeText(text, 0, .8);
    const g = ctx.createLinearGradient(0, -size * .42, 0, size * .42);
    ramp.forEach((color, i) => g.addColorStop(i / (ramp.length - 1), color));
    ctx.fillStyle = g; ctx.fillText(text, 0, 0);
    return { pic: Gfx.add(c), w, h, step: wide, text: wide, size };
  },
  /* Фразы и печатки комбо: каждая рисуется один раз */
  phrases: {}, badges: {},
  phrase(text, combo) {
    const top = combo > 3;
    return this.phrases[text] ||= this.word(text, combo > 2 ? 37 : 33, top ? ['#ffffff', '#fff0b0', '#ffb52e'] : ['#fffef6', '#fff0c4', '#ffcb57'], 4, 16);
  },
  /* Красный лак, золотая кайма */
  badge(combo) {
    if (this.badges[combo]) return this.badges[combo];
    const text = '×' + combo, w = 38 + (combo > 9 ? 9 : 0), h = 30, ctx = Tex.canvas(w * 3, h * 3).getContext('2d'), box = (d, r) => { BoardSkin.round(ctx, d, d, w - d * 2, h - d * 2, r); ctx.fill(); };
    const ramp = (...colors) => { const g = ctx.createLinearGradient(0, 2, 0, h - 2); colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color)); return g; };
    ctx.scale(3, 3);
    ctx.fillStyle = '#5a1a12'; box(1, 11);
    ctx.fillStyle = ramp('#fff3b0', '#ffcf4e', '#c07d1e'); box(2, 10);
    ctx.fillStyle = '#6d0f18'; box(4, 8);
    ctx.fillStyle = ramp('#f0604a', '#cf2f28', '#8d1620'); box(4.8, 7.4);
    ctx.fillStyle = '#ffffff40'; BoardSkin.round(ctx, 7, 6, w - 14, 5, 2.5); ctx.fill();
    ctx.font = this.FONT(17); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#5a0c12'; ctx.fillText(text, w / 2, h / 2 + 1.4);
    ctx.fillStyle = '#fff3cf'; ctx.fillText(text, w / 2, h / 2 + .4);
    return this.badges[combo] = { pic: Gfx.add(ctx.canvas), w, h };
  },
  points(x, y, value, big) {
    const note = this.notes[this.nextNote++ % this.notes.length], digits = String(value);
    note.x = x; note.y = y; note.big = big; note.n = digits.length + 1; note.chars[0] = 10;
    for (let i = 0; i < digits.length && i < 5; i++) note.chars[i + 1] = +digits[i];
    Tween.run(note.pose, this.RISE, { duration: 950, easing: 'out' });
  },
  drawNote({ x, y, big, n, chars, pose: p }) {
    const set = this.digits()[big ? 1 : 0], s = p.sx;
    let w = 0;
    for (let i = 0; i < n; i++) w += set[chars[i]].step;
    let at = x - w * s / 2;
    y += p.y * 30;
    for (let i = 0; i < n; i++) { const g = set[chars[i]]; Gfx.put(g.pic, at + g.step * s / 2, y, g.w * s, g.h * s, 0, 1, p.a, 0); at += g.step * s; }
  },

  /* ---------- Бамбуковый ветер: клинки воздуха из точки в обе стороны ---------- */
  beam(L, T, length, px, py, vertical, thick) {
    const at = vertical ? py - T : px - L, calm = calmMotion.matches, { blade } = Spr, { gust, nose } = this.sparks, K = this.K;
    const reach = u => 1 - Math.pow(1 - Math.min(u / .62, 1), 2.4);
    let spent = 0;
    this.act(.46, {
      move: (u, dt) => {
        if (calm || u > .62) return;
        const go = reach(u);
        for (spent += dt * 110; spent > 1; spent--) {                  // шлейф: завихрения и золотая пыль
          const side = Math.random() < .5 ? 1 : -1, d = side * (side > 0 ? length - at : at) * go * (.75 + Math.random() * .25), off = (Math.random() - .5) * thick;
          const p = this.bit(vertical ? px + off : px + d, vertical ? py + d : py + off, gust[Math.random() < .45 ? 0 : 1], 7 + Math.random() * 9, .35 + Math.random() * .4);
          const run = side * (120 + Math.random() * 190), curl = off * 3;
          p.kind = 1; p.add = true; p.vx = vertical ? curl : run; p.vy = vertical ? run : curl; p.drag = 3;
        }
      },
      draw: u => {
        const go = reach(u), fade = u < .62 ? 1 : 1 - (u - .62) / .38;
        for (let side = 1; side > -2; side -= 2) {
          const far = side > 0 ? length - at : at, head = far * go * 1.06, tail = head * (u < .62 ? .12 : .12 + .88 * (1 - fade));
          const span = Math.max(head - tail, 20), mid = side * (head + tail) / 2, turn = (vertical ? Math.PI / 2 : 0) + (side < 0 ? Math.PI : 0);
          const cx = vertical ? px : px + mid, cy = vertical ? py + mid : py;
          Gfx.put(blade, cx, cy, span, thick * 2, turn, 1, fade * .9, K * .7);
          Gfx.put(blade, cx, cy, span, thick * .8, turn, 1, fade, K * .7);
          Gfx.put(nose, vertical ? px : px + side * head, vertical ? py + side * head : py, thick * 1.7, thick * 1.7, 0, 1, fade * .85, K);   // сияющий нос клинка
        }
      },
    });
  },

  /* ---------- Вспышка и ударная волна ---------- */
  glow(x, y, radius) {
    const { gold } = this.sparks;
    this.act(.42, { draw: u => {
      const e = 1 - Math.pow(1 - u, 3), r = radius * (.25 + e * 1.05);
      Gfx.put(gold, x, y, radius * 2.6, radius * 2.6, 0, 1, (1 - u) * (1 - u), this.K);
      Gfx.put(Spr.ring, x, y, r * 2, r * 2, 0, 1, 1 - u, .5);
    } });
  },
  explosion(x, y, radius) {
    const { flash, blaze, fire } = this.sparks, wave = (e, scale, a, lag) => {
      const v = clamp01((e - lag) / (1 - lag)), r = radius * scale * (.12 + v * .95);
      if (v > 0) Gfx.put(Spr.ring, x, y, r * 2, r * 2, 0, 1, a * Math.pow(1 - v, .8), 0);
    };
    this.act(.6, { draw: u => {
      const e = 1 - Math.pow(1 - u, 3.2);
      if (u < .3) Gfx.put(flash, x, y, radius * 3.4, radius * 3.4, 0, 1, 1 - u / .3, this.K);   // белая вспышка первых кадров
      Gfx.put(blaze, x, y, radius * 2.9, radius * 2.9, 0, 1, Math.pow(1 - u, 1.6), this.K);
      wave(e, 1.55, 1, 0); wave(e, 1.1, .6, .12);                      // две волны одна за другой
    } });
    if (calmMotion.matches) return;
    this.puffs(x, y, 11, radius * .8, radius * .62, 'warm');
    for (let i = 0; i < 38; i++) {                                     // фонтан раскалённых искр
      const a = -Math.PI / 2 + (Math.random() - .5) * (i % 3 ? 2.4 : 6.2), v = radius * (3 + Math.random() * 5.4);
      const p = this.bit(x, y, fire[i % 3], 7 + Math.random() * 8, .55 + Math.random() * .6);
      p.kind = 1; p.add = true; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.drag = 1.7; p.g = 900; p.b = 2;
    }
  },
  /* Мир замирает на мгновение перед ударом: фишки, рамка, частицы и все отложенные действия */
  hitstop(ms = 40) { if (!calmMotion.matches) Stage.frozen = ms; },

  /* ---------- Радужный лотос: ветвящиеся молнии ---------- */
  /* Ломаная пишется в заранее выделенный массив точек, возвращает новую длину */
  bolt(x0, y0, x1, y1, spread, out, n) {
    if (spread < 4) { if (n < out.length - 1) { out[n] = x1; out[n + 1] = y1; n += 2; } return n; }
    const mx = (x0 + x1) / 2 + (Math.random() - .5) * spread, my = (y0 + y1) / 2 + (Math.random() - .5) * spread;   // смещение середины
    n = this.bolt(x0, y0, mx, my, spread * .54, out, n);
    return this.bolt(mx, my, x1, y1, spread * .54, out, n);
  },
  zig(pic, pts, n, width, alpha) {
    for (let i = 2; i < n; i += 2) Gfx.line(pic, pts[i - 2], pts[i - 1], pts[i], pts[i + 1], width, alpha, .75);
  },
  lightning([x0, y0], targets) {
    const set = Spr.lightning(), { lotus } = this.sparks, K = this.K, calm = calmMotion.matches;
    const arcs = targets.map(([x1, y1], i) => ({
      x1, y1, look: set[i % 4], at: Math.min(i * .012, .16), len: Math.hypot(x1 - x0, y1 - y0), turn: Math.atan2(y1 - y0, x1 - x0),
      main: new Float32Array(132), side: [new Float32Array(68), new Float32Array(68)], n: 0, m: [0, 0], glare: 1, hit: false,
    }));
    let redraw = 0;
    this.act(.6, {
      move: (u, dt) => {
        const t = u * .6, fresh = (redraw -= dt) <= 0;
        if (fresh) redraw = .055;                                      // молния живая: форма меняется 18 раз в секунду
        for (let i = 0; i < arcs.length; i++) {
          const b = arcs[i];
          if (t < b.at || !b.len) continue;
          if (fresh) {
            b.main[0] = x0; b.main[1] = y0; b.glare = .75 + Math.random() * .25;
            b.n = this.bolt(x0, y0, b.x1, b.y1, Math.min(b.len * .34, 62), b.main, 2);
            for (let k = 0; k < 2; k++) {                              // боковые ветви
              const j = 2 * (1 + Math.floor(Math.random() * Math.max(1, b.n * .3))), S = b.side[k], a = b.turn + (Math.random() - .5) * 1.9, d = b.len * (.12 + Math.random() * .2);
              const sx = S[0] = b.main[Math.min(j, b.n - 2)], sy = S[1] = b.main[Math.min(j, b.n - 2) + 1];
              b.m[k] = this.bolt(sx, sy, sx + Math.cos(a) * d, sy + Math.sin(a) * d, d * .4, S, 2);
            }
          }
          if (b.hit) continue;
          b.hit = true;
          for (let k = 0; k < 3 && !calm; k++) {
            const p = this.bit(b.x1, b.y1, b.look.ember, 9, .3 + Math.random() * .2), a = Math.random() * 6.28;
            p.kind = 1; p.add = true; p.vx = Math.cos(a) * 170; p.vy = Math.sin(a) * 170; p.drag = 4;
          }
        }
      },
      draw: u => {
        const t = u * .6;
        Gfx.put(lotus, x0, y0, 190, 190, 0, 1, .9 * (1 - u), K);
        for (let i = 0; i < arcs.length; i++) {
          const b = arcs[i], age = t - b.at;
          if (age < 0 || !b.n) continue;
          const fade = (age < .3 ? 1 : clamp01(1 - (age - .3) / .2)) * b.glare, k = clamp01(age / .34);
          if (fade > 0) { this.zig(b.look.line, b.main, b.n, 13, fade); this.zig(b.look.line, b.side[0], b.m[0], 7, fade); this.zig(b.look.line, b.side[1], b.m[1], 7, fade); }
          if (k >= 1) continue;
          Gfx.put(b.look.glow, b.x1, b.y1, 60 + k * 70, 60 + k * 70, 0, 1, 1 - k, K);   // вспышка в точке попадания
          Gfx.put(b.look.star, b.x1, b.y1, 74 * (1 - k * .5), 74 * (1 - k * .5), k * 1.6, 1, 1 - k, K);
        }
      },
    });
  },

  /* Тряска как у пружины: сильный толчок и быстро гаснущие колебания */
  shake(power = 6) {
    if (calmMotion.matches) return;
    const a = Math.random() * 6.28, frames = Array.from({ length: 15 }, (_, i) => {
      const k = power * Math.exp(-i * .27), s = Math.sin(i * 2.1 + .9);
      return key(Math.cos(a) * s * k, Math.sin(a + i * .3) * s * k, 1, 1, s * k * .00157);
    });
    Tween.run(BoardSkin.quake, [...frames, key()], { duration: 480 });
  },

  /* ---------- Полёт к цели: кривая Безье и хвост золотых искр ---------- */
  fly(ref, [x0, y0], [x3, y3], size, delay = 0) {
    const side = x3 > x0 ? -1 : 1, { tail } = this.sparks, { stars, embers } = GOLD, calm = calmMotion.matches;
    const x1 = x0 + side * (40 + Math.random() * 55), y1 = y0 + 30 + Math.random() * 34, x2 = x3 + side * (30 + Math.random() * 40), y2 = mix(y0, y3, .72);
    const life = .46 + Math.min(Math.hypot(x3 - x0, y3 - y0) / 4200, .14), spin = (Math.random() - .5) * 1.1;
    let trail = 0, x = x0, y = y0, s = size, rot = 0;
    return new Promise(resolve => this.act(life, {
      move: (u, dt) => {
        const t = u * u * (2.2 - 1.2 * u), b = 1 - t;
        x = b * b * b * x0 + 3 * b * b * t * x1 + 3 * b * t * t * x2 + t * t * t * x3; y = b * b * b * y0 + 3 * b * b * t * y1 + 3 * b * t * t * y2 + t * t * t * y3;
        s = size * (u < .22 ? 1 + u * .9 : 1.2 - (u - .22) * .82); rot = Math.sin(t * Math.PI) * spin;
        if (!calm) for (trail += dt * 46; trail > 1; trail--) {
          const p = this.bit(x + (Math.random() - .5) * s * .4, y + (Math.random() - .5) * s * .4, Math.random() < .3 ? stars[0] : embers[Math.random() * 3 | 0], 7 + Math.random() * 8, .3 + Math.random() * .35);
          p.add = true; p.g = 120; p.vx = (Math.random() - .5) * 34; p.vy = (Math.random() - .5) * 34;
        }
      },
      draw: () => {
        Gfx.put(tail, x, y, s * 1.7, s * 1.7, 0, 1, .55, this.K);
        Gfx.put(Gfx.art(ref), x, y, s, s, rot, 1, 1, 0);
      },
    }, resolve, delay / 1000));
  },

  /* При открытом окне конфетти падает внутри него, но позади карточки: текст остаётся чистым */
  confetti() {
    if (calmMotion.matches) return;
    const { box } = Stage;
    const modal = $('#modal');
    let host = this.layer;
    if (!modal.hidden) { host = el('div', 'confetti-layer'); modal.prepend(host); }
    const colors = ['#d8412f', '#ffc93c', '#3fae86', '#ffa6bb', '#ffffff'];
    for (let i = 0; i < 46; i++) {
      const bit = el('i', 'confetti');
      bit.style.background = colors[i % colors.length];
      this.spawn(bit, Math.random() * box.w, -20, [
        { transform: 'translateY(0) rotate(0)' },
        { transform: `translate(${Math.random() * 120 - 60}px,${box.h + 60}px) rotate(${Math.random() * 1200 - 600}deg)` },
      ], { duration: 1900 + Math.random() * 1600, delay: Math.random() * 500, easing: 'cubic-bezier(.3,.2,.7,1)' }, host);
    }
  },
};
