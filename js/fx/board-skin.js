'use strict';
/* ============================================================================
 * Вид поля «3 в ряд»: рамка из красного лака с золотой инкрустацией, клетки с фаской,
 * блик, бегущий по лаку, и тёплый размытый фон пекарни.
 * Рамка и клетки запекаются один раз на уровень; каждый кадр рисуются только блик и огоньки фона.
 * ==========================================================================*/
const BoardSkin = {
  LACQUER: {
    red:  { top: '#ff8a68', mid: '#d3322a', low: '#7c0f18', edge: '#3b0c12', cells: ['#7a3038', '#692630'], deep: '#3a0f18' },
    jade: { top: '#8ff0c4', mid: '#2f9a78', low: '#0f5447', edge: '#07302b', cells: ['#2b6a62', '#215650'], deep: '#0a2f2d' },
  },
  BAND: 1.05,                                      // поле вокруг клеток на холсте, в долях клетки
  running: false, sweep: 0, nextSweep: 1.4,

  init() {
    this.ambient = $('#scenery');
    this.motes = Array.from({ length: 16 }, (_, i) => ({ x: (i * 61 % 100) / 100, y: (i * 37 % 100) / 100, s: 26 + (i * 13) % 58, v: .008 + (i % 5) * .004, p: i * 1.9 }));
    Quality.listeners.push(() => { if (this.running) this.backdrop(); });
  },
  start(boardEl, cells, n) {
    this.boardEl = boardEl; this.cells = cells; this.n = n;
    this.running = true;
    this.bake();
    this.backdrop();
    Loop.add(this);
    if (!this.watch) { this.watch = new ResizeObserver(() => { if (this.running) { this.bake(); this.backdrop(); } }); this.watch.observe(boardEl); }
  },
  stop() { this.running = false; Loop.remove(this); },

  html: () => '<div class="frame" aria-hidden="true"><canvas></canvas><canvas class="glint"></canvas></div>',

  /* ---------- Рамка и клетки ---------- */
  bake() {
    const frame = $('.frame', this.boardEl), inner = frame.clientWidth;
    if (!inner || this.size === inner && frame.firstChild.dataset.done) return;
    this.size = inner;
    const jade = $('#app').classList.contains('has-frame'), C = this.LACQUER[jade ? 'jade' : 'red'];
    const { n, cells, BAND } = this, u = inner / n * Quality.still, N = Math.round((n + BAND * 2) * u);
    const [skin, glint] = frame.children;
    const G = Math.round(N / 2);                                     // блик мягкий, ему хватает половины точек
    for (const c of [skin, glint]) { c.width = c.height = c === skin ? N : G; c.style.cssText = `inset:${-BAND / n * 100}%;width:${(n + BAND * 2) / n * 100}%;height:${(n + BAND * 2) / n * 100}%`; }
    skin.dataset.done = '1';
    const has = new Set(cells.map(p => p.r + '-' + p.c)), at = (r, c) => has.has(r + '-' + c);
    const body = new Path2D(), rim = [];
    for (const { r, c } of cells) {
      body.rect(c, r, 1, 1);
      if (!at(r - 1, c)) rim.push([c, r, c + 1, r]);
      if (!at(r + 1, c)) rim.push([c, r + 1, c + 1, r + 1]);
      if (!at(r, c - 1)) rim.push([c, r, c, r + 1]);
      if (!at(r, c + 1)) rim.push([c + 1, r, c + 1, r + 1]);
    }
    const line = new Path2D();
    rim.forEach(([a, b, c, d]) => { line.moveTo(a, b); line.lineTo(c, d); });
    const ctx = skin.getContext('2d');
    ctx.scale(u, u); ctx.translate(BAND, BAND);
    ctx.lineJoin = ctx.lineCap = 'round';
    const ramp = stops => { const g = ctx.createLinearGradient(0, -.3, 0, n + .3); stops.forEach(([p, c]) => g.addColorStop(p, c)); return g; };
    const stroke = (w, style, path = line) => { ctx.lineWidth = w; ctx.strokeStyle = style; ctx.stroke(path); };
    const gold = ramp([[0, '#fff3b0'], [.18, '#ffd257'], [.42, '#b9731a'], [.6, '#ffe28a'], [.82, '#d9952b'], [1, '#8f5312']]);

    ctx.save();                                                       // тень всего поля
    ctx.shadowColor = '#2a0a1099'; ctx.shadowBlur = u * .42; ctx.shadowOffsetY = u * .2;
    stroke(.52, C.edge); ctx.fillStyle = C.edge; ctx.fill(body);
    ctx.restore();
    stroke(.54, C.edge);
    stroke(.49, gold);                                                // внешний золотой кант
    stroke(.43, C.edge);
    stroke(.41, ramp([[0, C.top], [.1, C.mid], [.55, C.mid], [1, C.low]]));    // лак
    ctx.save();                                                       // верхний свет и нижняя тень на лаке
    ctx.globalCompositeOperation = 'source-atop';
    ctx.translate(0, -.155); stroke(.05, '#ffffff66'); ctx.translate(0, .31); stroke(.06, '#00000038');
    ctx.restore();
    stroke(.29, gold); stroke(.265, ramp([[0, C.mid], [1, C.low]]));          // золотая нить по середине
    ctx.save();
    for (const [a, b, c, d] of rim) {                                 // инкрустация: ромб посередине каждой стороны клетки
      const mx = (a + c) / 2, my = (b + d) / 2, out = a === c ? [at(b, a) ? -1 : 1, 0] : [0, at(b, a) ? -1 : 1];
      const x = mx + out[0] * .172, y = my + out[1] * .172;
      ctx.fillStyle = '#5a2a08'; ctx.beginPath(); ctx.moveTo(x - .085, y); ctx.lineTo(x, y - .085); ctx.lineTo(x + .085, y); ctx.lineTo(x, y + .085); ctx.fill();
      ctx.fillStyle = '#ffdb6b'; ctx.beginPath(); ctx.moveTo(x - .062, y); ctx.lineTo(x, y - .062); ctx.lineTo(x + .062, y); ctx.lineTo(x, y + .062); ctx.fill();
      ctx.fillStyle = '#fffbe0'; ctx.beginPath(); ctx.arc(x - .015, y - .018, .018, 0, 6.283); ctx.fill();
    }
    ctx.restore();
    stroke(.12, gold); stroke(.06, C.edge);                           // внутренний золотой кант

    for (const { r, c } of cells) {                                   // клетки: углубление с фаской
      ctx.fillStyle = C.deep; ctx.fillRect(c - .004, r - .004, 1.008, 1.008);
      const g = ctx.createLinearGradient(c, r, c + .25, r + 1), base = C.cells[(r + c) % 2];
      g.addColorStop(0, base); g.addColorStop(1, base);
      this.round(ctx, c + .025, r + .025, .95, .95, .15); ctx.fillStyle = g; ctx.fill();
      const s = ctx.createLinearGradient(0, r, 0, r + 1);
      s.addColorStop(0, '#00000070'); s.addColorStop(.16, '#0000001c'); s.addColorStop(.5, '#0000'); s.addColorStop(.88, '#ffd9b010'); s.addColorStop(1, '#ffe0b840');
      ctx.fillStyle = s; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.lineWidth = .05; ctx.strokeStyle = '#0000004d'; this.round(ctx, c + .025, r + .035, .95, 1, .15); ctx.stroke();
      ctx.lineWidth = .035; ctx.strokeStyle = '#ffe3c03a'; this.round(ctx, c + .025, r - .1, .95, 1.06, .15); ctx.stroke();
      ctx.restore();
    }
    // Маска для бегущего блика: только лаковая полоса
    this.mask = Tex.canvas(G);
    const m = this.mask.getContext('2d');
    m.scale(u * G / N, u * G / N); m.translate(BAND, BAND); m.lineJoin = m.lineCap = 'round';
    m.lineWidth = .5; m.strokeStyle = '#000'; m.stroke(line);
    m.globalCompositeOperation = 'destination-out'; m.fill(body);
    this.glint = glint; this.glintCtx = glint.getContext('2d');
  },
  round(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  },

  /* ---------- Фон: снимок пекарни размыт заранее, поверх живут лучи и огоньки ---------- */
  async backdrop() {
    const [still, live] = this.ambient.children, night = $('#app').classList.contains('has-night');
    const w = this.ambient.clientWidth, h = this.ambient.clientHeight;
    if (!w) return;
    this.live = live; live.width = Math.round(w * .5); live.height = Math.round(h * .5);
    this.night = night;
    const art = await pictureReady(ASSETS.scene.match);
    still.width = 270; still.height = Math.round(270 * h / w);
    const ctx = still.getContext('2d'), H = still.height;
    ctx.fillStyle = '#e9b27c'; ctx.fillRect(0, 0, 270, H);
    if (art) { const k = Math.max(270 / art.naturalWidth, H / art.naturalHeight), W = art.naturalWidth * k, A = art.naturalHeight * k; ctx.drawImage(art, (270 - W) / 2, (H - A) / 2, W, A); }
    if (night) {
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#4a4aa6'; ctx.fillRect(0, 0, 270, H);
      ctx.globalCompositeOperation = 'lighter';
      for (const [x, y, r, c] of [[.5, .56, 150, '#ff8f2e90'], [.2, .74, 100, '#ff6a1a80'], [.5, .4, 90, '#ffae5250']]) { ctx.fillStyle = Tex.radial(ctx, x * 270, y * H, r, [[0, c], [1, '#ff6a1400']]); ctx.fillRect(0, 0, 270, H); }
    }
  },
  tick(dt, now) {
    if (!this.running) return false;
    const c = this.live;
    this.lag = (this.lag || 0) + dt;
    this.odd = !this.odd;
    if (c && (!Quality.mobile || this.odd)) {                         // фон на телефоне обновляется через кадр
      const ctx = c.getContext('2d'), W = c.width, H = c.height, calm = calmMotion.matches;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = Quality.blend;
      for (let i = 0; i < Quality.count(4); i++) {
        ctx.globalAlpha = (.24 + .16 * Math.sin(now * (.3 + i * .11) + i * 2)) * (this.night ? .4 : 1);
        stamp(ctx, Tex.ray(), 1, 0, 0, W * (.1 + i * .3), H * .42, W * .3, H * 1.25, -.42 - i * .05 + Math.sin(now * .1 + i) * .03);
      }
      const tex = Tex.glow(this.night ? '190,255,120' : '255,210,120'), n = Quality.count(this.motes.length);
      for (let i = 0; i < n; i++) {
        const m = this.motes[i];
        if (!calm) m.y -= m.v * this.lag;
        if (m.y < -.08) m.y = 1.08;
        ctx.globalAlpha = .28 + .3 * Math.sin(now * .9 + m.p);
        if (ctx.globalAlpha < .02) continue;
        stamp(ctx, tex, 1, 0, 0, (m.x + Math.sin(now * .25 + m.p) * .05) * W, m.y * H, m.s * .6, m.s * .6);
      }
      this.lag = 0;
    }
    // Зеркальный блик пробегает по рамке раз в несколько секунд
    if (!this.mask || calmMotion.matches) return;
    if (this.sweep <= 0 && (this.nextSweep -= dt) < 0) { this.sweep = 1; this.nextSweep = 3.2 + Math.random() * 2; }
    if (this.sweep > 0) {
      const g = this.glintCtx, N = this.glint.width;
      this.sweep -= dt / 1.35;
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, N, N);
      if (this.sweep > 0) {
        const x = mix(N * 1.55, -N * .55, this.sweep);
        for (const [dx, w, a] of [[0, .2, .95], [.16, .05, .6]]) {
          g.globalAlpha = a;
          stamp(g, this.shine(), 1, 0, 0, x + dx * N, N / 2, w * N, N * 2.2, .6);
        }
        g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(this.mask, 0, 0);
      }
    }
  },
  shine: () => Tex.make('shine', 64, 8, ctx => {
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    for (const [p, a] of [[0, 0], [.35, .25], [.5, 1], [.65, .25], [1, 0]]) g.addColorStop(p, `rgba(255,250,225,${a})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 8);
  }),
};
