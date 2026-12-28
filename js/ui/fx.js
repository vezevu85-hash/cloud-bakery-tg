'use strict';
/* ============================================================================
 * Эффекты поверх обоих экранов: искры, пар, ударная волна, клинок ветра, молнии, полёт фишек.
 * Всё рисуется на одном холсте #board-fx из пула в 150 частиц. Пока эффектов нет, холст спит.
 * Координаты во всех методах — экранные (clientX/clientY).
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

const Fx = {
  pool: new Pool(150),
  actors: [],            // волны, клинки, молнии и летящие фишки: { t, life, draw(ctx, u, dt) }
  get layer() { return $('#fx'); },
  init() {
    this.canvas = $('#board-fx');
    this.ctx = this.canvas.getContext('2d');
    new ResizeObserver(() => this.resize()).observe($('#app'));
    Quality.listeners.push(() => this.resize());
    this.resize();
  },
  /* Нарисовать текстуры заранее, по одной за раз: первый взрыв не должен ждать кисть */
  async warm() {
    const jobs = [() => Tex.ring(), () => Tex.blade(), () => Tex.petal(0), ...['255,255,255', '255,232,200', '255,238,214'].flatMap(c => [0, 1, 2].map(i => () => Tex.smoke(i, c))),
      ...['255,214,130', '255,250,225', '255,120,40', '255,205,90', '190,255,245', '255,235,255'].map(c => () => Tex.glow(c)),
      ...Object.values(TILE_FX).flatMap(t => t.colors.map(c => () => t.shape === 'spark' ? Tex.star(c) : Tex.ember(c))), ...GOLD.flatMap(c => [() => Tex.star(c), () => Tex.ember(c)])];
    for (const job of jobs) { job(); await wait(20); }
  },
  resize() {
    const { clientWidth: w, clientHeight: h } = $('#app');
    this.res = Quality.dpr;
    this.canvas.width = Math.round(w * this.res); this.canvas.height = Math.round(h * this.res);
  },
  local(x, y) {
    const box = this.layer.getBoundingClientRect();
    return [x - box.left, y - box.top];
  },
  center(node) {
    const b = node.getBoundingClientRect();
    return [b.left + b.width / 2, b.top + b.height / 2];
  },
  /* DOM-узел для надписей и конфетти */
  spawn(node, x, y, frames, options, host = this.layer) {
    const [lx, ly] = this.local(x, y);
    node.style.left = lx + 'px';
    node.style.top = ly + 'px';
    host.append(node);
    return animate(node, frames, { fill: 'both', ...options }).then(() => node.remove());
  },

  /* ---------- Кадр ---------- */
  act(life, draw, done) {
    this.actors.push({ t: 0, life, draw, done });
    Loop.add(this);
  },
  tick(dt) {
    const { ctx, res, pool, actors } = this;
    if (this.frozen > 0) { this.frozen -= dt; return; }               // hitstop: мир замер
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    let busy = false;
    for (let pass = 0; pass < 2; pass++) {
      ctx.globalCompositeOperation = pass ? Quality.blend : 'source-over';
      for (const p of pool.items) {
        if (!p.live || p.add !== !!pass) continue;
        busy = true;
        p.t += dt;
        if (p.t < 0) continue;                                        // отложенный старт
        const u = p.t / p.life;
        if (u >= 1) { p.live = false; continue; }
        const slow = Math.exp(-p.drag * dt);
        p.vx *= slow; p.vy = p.vy * slow + p.g * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        const size = mix(p.a, p.b, 1 - (1 - u) * (1 - u));
        ctx.globalAlpha = p.alpha * (u < .1 ? u * 10 : 1) * (1 - u * u);
        if (p.kind === 1) {                                           // раскалённая искра вытянута вдоль скорости
          const v = Math.hypot(p.vx, p.vy);
          stamp(ctx, p.tex, res, 0, 0, p.x, p.y, size * (1 + Math.min(v / 130, 3.4)), size, Math.atan2(p.vy, p.vx));
        } else stamp(ctx, p.tex, res, 0, 0, p.x, p.y, size, size * p.stretch, p.rot, p.flip ? Math.cos(p.t * p.flip + p.seed) : 1);
      }
    }
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      a.t += dt;
      if (a.t < 0) continue;
      ctx.setTransform(res, 0, 0, res, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = Quality.blend;
      a.draw(ctx, Math.min(a.t / a.life, 1), dt);
    }
    for (let i = actors.length - 1; i >= 0; i--) if (actors[i].t >= actors[i].life) { const [a] = actors.splice(i, 1); a.done?.(); }
    if (busy || actors.length) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    return false;
  },
  /* Одна частица. Координаты уже внутри холста */
  bit(x, y, tex, size, life) {
    const p = this.pool.take();
    p.x = x; p.y = y; p.tex = tex; p.a = size; p.b = size * .2; p.life = life;
    Loop.add(this);
    return p;
  },

  /* ---------- Частицы ---------- */
  burst(x, y, colors, count = 8, spread = 46, shape = 'dot') {
    if (calmMotion.matches) return;
    [x, y] = this.local(x, y);
    count = Quality.count(count);
    for (let i = 0; i < count; i++) {
      const a = Math.PI * 2 * (i + Math.random()) / count, v = spread * (2.4 + Math.random() * 3), rgb = colors[i % colors.length];
      const tex = shape === 'shard' ? Tex.shard(rgb) : shape === 'spark' ? Tex.star(rgb) : shape === 'petal' ? Tex.petal(i) : Tex.ember(rgb);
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
    [x, y] = this.local(x, y);
    count = Quality.count(count);
    for (let i = 0; i < count; i++) {
      const a = Math.PI * 2 * (i + Math.random() * .8) / count, v = spread * (1.6 + Math.random() * 1.6);
      const p = this.bit(x + Math.cos(a) * spread * .2, y + Math.sin(a) * spread * .2, Tex.smoke(i % 3, tone === 'warm' ? '255,232,200' : '255,255,255'), size * .9, .6 + Math.random() * .4);
      p.b = size * (1.9 + Math.random() * .7); p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.drag = 3.2; p.g = -70; p.rot = a; p.vr = (Math.random() - .5) * 3;
    }
  },
  /* Фишка приземлилась: два облачка муки разлетаются вдоль пола клетки */
  dust(x, y, size) {
    if (calmMotion.matches) return;
    [x, y] = this.local(x, y);
    for (const side of Quality.high ? [-1, 1] : [Math.random() < .5 ? -1 : 1]) {
      const p = this.bit(x + side * size * .2, y + size * .42, Tex.smoke(side + 1, '255,238,214'), size * .2, .3 + Math.random() * .12);
      p.b = size * .58; p.vx = side * size * 2.1; p.vy = -size * .35; p.drag = 5; p.alpha = .8;
    }
  },
  /* Горячий пар за летящей тарелкой. Координаты экранные */
  steam(x, y, size) {
    if (calmMotion.matches) return;
    [x, y] = this.local(x, y);
    const p = this.bit(x + (Math.random() - .5) * size * .5, y, Tex.smoke(Math.random() * 3 | 0), size * .5, .8 + Math.random() * .4);
    p.b = size * 1.5; p.vy = -46; p.vx = (Math.random() - .5) * 20; p.vr = 1; p.rot = Math.random() * 6; p.alpha = .9;
  },
  text(x, y, value, className = '') {
    this.spawn(el('b', `float ${className}`, value), x, y, [
      { transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 },
      { transform: 'translate(-50%,-80%) scale(1.15)', opacity: 1, offset: 0.25 },
      { transform: 'translate(-50%,-110%) scale(1)', opacity: 1, offset: 0.65 },
      { transform: 'translate(-50%,-190%) scale(.95)', opacity: 0 },
    ], { duration: 950, easing: 'ease-out' });
  },

  /* ---------- Бамбуковый ветер: клинки воздуха из точки в обе стороны ---------- */
  beam(box, x, y, vertical, thick) {
    const [L, T] = this.local(box.left, box.top), [px, py] = this.local(x, y), calm = calmMotion.matches;
    const length = vertical ? box.height : box.width, at = vertical ? py - T : px - L, blade = Tex.blade();
    let spent = 0;
    this.act(.46, (ctx, u, dt) => {
      const go = 1 - (1 - Math.min(u / .62, 1)) ** 2.4, fade = u < .62 ? 1 : 1 - (u - .62) / .38;
      for (const side of [1, -1]) {
        const far = side > 0 ? length - at : at, head = far * go * 1.06, tail = head * (u < .62 ? .12 : .12 + .88 * (1 - fade));
        const span = Math.max(head - tail, 20), mid = side * (head + tail) / 2, turn = (vertical ? Math.PI / 2 : 0) + (side < 0 ? Math.PI : 0);
        const cx = vertical ? px : px + mid, cy = vertical ? py + mid : py;
        ctx.globalAlpha = fade * .9;
        stamp(ctx, blade, this.res, 0, 0, cx, cy, span, thick * 2, turn);
        ctx.globalAlpha = fade;
        stamp(ctx, blade, this.res, 0, 0, cx, cy, span, thick * .8, turn);
        ctx.globalAlpha = fade * .85;                                 // сияющий нос клинка
        stamp(ctx, Tex.glow('190,255,245'), this.res, 0, 0, vertical ? px : px + side * head, vertical ? py + side * head : py, thick * 1.7, thick * 1.7);
      }
      if (calm || u > .62) return;
      for (spent += dt * (Quality.high ? 110 : 50); spent > 1; spent--) {                    // шлейф: завихрения и золотая пыль
        const side = Math.random() < .5 ? 1 : -1, d = side * (side > 0 ? length - at : at) * go * (.75 + Math.random() * .25), off = (Math.random() - .5) * thick;
        const p = this.bit(vertical ? px + off : px + d, vertical ? py + d : py + off, Tex.ember(Math.random() < .45 ? '255,214,90' : '120,240,225'), 7 + Math.random() * 9, .35 + Math.random() * .4);
        const run = side * (120 + Math.random() * 190), curl = off * 3;
        p.kind = 1; p.add = true; p.vx = vertical ? curl : run; p.vy = vertical ? run : curl; p.drag = 3;
      }
    });
  },

  /* ---------- Вспышка и ударная волна ---------- */
  glow(x, y, radius) {
    [x, y] = this.local(x, y);
    this.act(.42, (ctx, u) => {
      const e = 1 - (1 - u) ** 3, r = radius * (.25 + e * 1.05);
      ctx.globalAlpha = (1 - u) ** 2;
      stamp(ctx, Tex.glow('255,214,130'), this.res, 0, 0, x, y, radius * 2.6, radius * 2.6);
      ctx.globalAlpha = 1 - u;
      stamp(ctx, Tex.ring(), this.res, 0, 0, x, y, r * 2, r * 2);
    });
  },
  explosion(x, y, radius) {
    const [lx, ly] = this.local(x, y), res = this.res;
    this.act(.6, (ctx, u) => {
      const e = 1 - (1 - u) ** 3.2;
      if (u < .3) {                                                   // белая вспышка первых кадров
        ctx.globalAlpha = 1 - u / .3;
        stamp(ctx, Tex.glow('255,250,225'), res, 0, 0, lx, ly, radius * 3.4, radius * 3.4);
      }
      ctx.globalAlpha = (1 - u) ** 1.6;
      stamp(ctx, Tex.glow('255,120,40'), res, 0, 0, lx, ly, radius * 2.9, radius * 2.9);
      ctx.globalCompositeOperation = 'source-over';
      for (const [scale, a, lag] of [[1.55, 1, 0], [1.1, .6, .12]]) {  // две волны одна за другой
        const v = clamp01((e - lag) / (1 - lag)), r = radius * scale * (.12 + v * .95);
        ctx.globalAlpha = a * (1 - v) ** .8 * (v > 0 ? 1 : 0);
        stamp(ctx, Tex.ring(), res, 0, 0, lx, ly, r * 2, r * 2);
      }
    });
    if (calmMotion.matches) return;
    this.puffs(x, y, 11, radius * .8, radius * .62, 'warm');
    const n = Quality.count(38);
    for (let i = 0; i < n; i++) {                                     // фонтан раскалённых искр
      const a = -Math.PI / 2 + (Math.random() - .5) * (i % 3 ? 2.4 : 6.2), v = radius * (3 + Math.random() * 5.4);
      const p = this.bit(lx, ly, Tex.ember(['255,190,70', '255,120,30', '255,240,190'][i % 3]), 7 + Math.random() * 8, .55 + Math.random() * .6);
      p.kind = 1; p.add = true; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.drag = 1.7; p.g = 900; p.b = 2;
    }
  },
  /* Мир замирает на мгновение перед ударом: фишки, рамка и частицы */
  hitstop(node, ms = 40) {
    if (calmMotion.matches) return;
    const held = node.getAnimations({ subtree: true }).filter(a => a.playState === 'running');
    held.forEach(a => a.pause());
    this.frozen = ms / 1000;
    setTimeout(() => { this.frozen = 0; held.forEach(a => { if (a.playState === 'paused') a.play(); }); }, ms);
  },

  /* ---------- Радужный лотос: ветвящиеся молнии ---------- */
  bolt(x0, y0, x1, y1, spread, out) {
    if (spread < 2.2) { out.push(x1, y1); return; }
    const mx = (x0 + x1) / 2 + (Math.random() - .5) * spread, my = (y0 + y1) / 2 + (Math.random() - .5) * spread;   // смещение середины
    this.bolt(x0, y0, mx, my, spread * .54, out);
    this.bolt(mx, my, x1, y1, spread * .54, out);
  },
  lightning(from, targets) {
    const [x0, y0] = this.local(...from), res = this.res, hues = ['255,236,130', '255,150,220', '130,215,255', '160,255,200'];
    const arcs = targets.map(([x, y], i) => {
      const [x1, y1] = this.local(x, y);
      return { x1, y1, rgb: hues[i % 4], at: Math.min(i * .012, .16), len: Math.hypot(x1 - x0, y1 - y0), lines: [], hit: false };
    });
    let redraw = 0;
    this.act(.6, (ctx, u, dt) => {
      const t = u * .6;
      const fresh = (redraw -= dt) <= 0;
      if (fresh) redraw = .055;                                       // молния живая: форма меняется 18 раз в секунду
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.globalAlpha = .9 * (1 - u);
      stamp(ctx, Tex.glow('255,235,255'), res, 0, 0, x0, y0, 190, 190);
      for (const b of arcs) {
        const age = t - b.at;
        if (age < 0 || !b.len) continue;
        if (fresh) {
          const main = [x0, y0];
          this.bolt(x0, y0, b.x1, b.y1, Math.min(b.len * .34, 62), main);
          b.lines = [main];
          for (let k = 0; k < (Quality.high ? 2 : 1); k++) {          // боковые ветви
            const j = 2 * (1 + Math.floor(Math.random() * Math.max(1, main.length * .3))), sx = main[j], sy = main[j + 1], a = Math.atan2(b.y1 - y0, b.x1 - x0) + (Math.random() - .5) * 1.9, d = b.len * (.12 + Math.random() * .2), side = [sx, sy];
            this.bolt(sx, sy, sx + Math.cos(a) * d, sy + Math.sin(a) * d, d * .4, side);
            b.lines.push(side);
          }
        }
        const fade = age < .3 ? 1 : 1 - (age - .3) / .2;
        if (fade > 0) {
          ctx.setTransform(res, 0, 0, res, 0, 0);
          for (const [w, color, a] of [[13, `rgb(${b.rgb})`, .16], [6, `rgb(${b.rgb})`, .5], [2.2, '#fff', 1]]) {
            ctx.lineWidth = w; ctx.strokeStyle = color; ctx.globalAlpha = a * fade * (.75 + Math.random() * .25);
            ctx.beginPath();
            b.lines.forEach((pts, n) => {
              if (n && w > 6) return;
              ctx.moveTo(pts[0], pts[1]);
              for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
            });
            ctx.stroke();
          }
        }
        const k = clamp01(age / .34);                                 // вспышка в точке попадания
        ctx.globalAlpha = 1 - k;
        stamp(ctx, Tex.glow(b.rgb), res, 0, 0, b.x1, b.y1, 60 + k * 70, 60 + k * 70);
        stamp(ctx, Tex.star(b.rgb), res, 0, 0, b.x1, b.y1, 74 * (1 - k * .5), 74 * (1 - k * .5), k * 1.6);
        if (!b.hit) {
          b.hit = true;
          for (let i = 0; i < 3 && !calmMotion.matches; i++) {
            const p = this.bit(b.x1, b.y1, Tex.ember(b.rgb), 9, .3 + Math.random() * .2), a = Math.random() * 6.28;
            p.kind = 1; p.add = true; p.vx = Math.cos(a) * 170; p.vy = Math.sin(a) * 170; p.drag = 4;
          }
        }
      }
    });
  },

  /* Тряска как у пружины: сильный толчок и быстро гаснущие колебания */
  shake(node, power = 6) {
    if (calmMotion.matches) return;
    const a = Math.random() * 6.28, frames = Array.from({ length: 15 }, (_, i) => {
      const k = power * Math.exp(-i * .27), s = Math.sin(i * 2.1 + .9);
      return { transform: `translate(${(Math.cos(a) * s * k).toFixed(2)}px,${(Math.sin(a + i * .3) * s * k).toFixed(2)}px) rotate(${(s * k * .09).toFixed(3)}deg)` };
    });
    animate(node, [...frames, { transform: 'none' }], { duration: 480 });
  },

  /* ---------- Полёт к цели: кривая Безье и хвост золотых искр ---------- */
  fly(ref, from, to, size, delay = 0) {
    const [x0, y0] = this.local(...from), [x3, y3] = this.local(...to), side = x3 > x0 ? -1 : 1;
    const x1 = x0 + side * (40 + Math.random() * 55), y1 = y0 + 30 + Math.random() * 34, x2 = x3 + side * (30 + Math.random() * 40), y2 = mix(y0, y3, .72);
    const life = .46 + Math.min(Math.hypot(x3 - x0, y3 - y0) / 4200, .14), spin = (Math.random() - .5) * 1.1;
    let trail = 0;
    return new Promise(resolve => {
      this.act(life, (ctx, u, dt) => {
        const t = u * u * (2.2 - 1.2 * u), b = 1 - t;
        const x = b * b * b * x0 + 3 * b * b * t * x1 + 3 * b * t * t * x2 + t * t * t * x3, y = b * b * b * y0 + 3 * b * b * t * y1 + 3 * b * t * t * y2 + t * t * t * y3;
        const s = size * (u < .22 ? 1 + u * .9 : 1.2 - (u - .22) * .82);
        ctx.globalAlpha = .55;
        stamp(ctx, Tex.glow('255,205,90'), this.res, 0, 0, x, y, s * 1.7, s * 1.7);
        const image = picture(ref);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
        if (image) stamp(ctx, image, this.res, 0, 0, x, y, s, s, Math.sin(t * Math.PI) * spin);
        if (calmMotion.matches) return;
        for (trail += dt * (Quality.high ? 46 : 20); trail > 1; trail--) {
          const p = this.bit(x + (Math.random() - .5) * s * .4, y + (Math.random() - .5) * s * .4, Math.random() < .3 ? Tex.star(GOLD[0]) : Tex.ember(GOLD[Math.random() * 3 | 0]), 7 + Math.random() * 8, .3 + Math.random() * .35);
          p.add = true; p.g = 120; p.vx = (Math.random() - .5) * 34; p.vy = (Math.random() - .5) * 34;
        }
      }, resolve);
      this.actors[this.actors.length - 1].t = -delay / 1000;
    });
  },

  /* При открытом окне конфетти падает внутри него, но позади карточки: текст остаётся чистым */
  confetti() {
    if (calmMotion.matches) return;
    const box = this.layer.getBoundingClientRect();
    const modal = $('#modal');
    let host = this.layer;
    if (!modal.hidden) { host = el('div', 'confetti-layer'); modal.prepend(host); }
    const colors = ['#d8412f', '#ffc93c', '#3fae86', '#ffa6bb', '#ffffff'];
    for (let i = 0; i < 46; i++) {
      const bit = el('i', 'confetti');
      bit.style.background = colors[i % colors.length];
      this.spawn(bit, box.left + Math.random() * box.width, box.top - 20, [
        { transform: 'translateY(0) rotate(0)' },
        { transform: `translate(${Math.random() * 120 - 60}px,${box.height + 60}px) rotate(${Math.random() * 1200 - 600}deg)` },
      ], { duration: 1900 + Math.random() * 1600, delay: Math.random() * 500, easing: 'cubic-bezier(.3,.2,.7,1)' }, host);
    }
  },
};
