'use strict';
/* ============================================================================
 * Экран «3 в ряд» на общем холсте Gfx. Порядок: размытая пекарня с лучами → рамка из красного лака и клетки
 * → мука → фишки → глазурь и пароварки → блик по лаку. Эффекты поверх рисует Fx.
 * Рамка, клетки и фон запекаются один раз на уровень, каждый кадр рисуются только готовые спрайты.
 * Фишки и препятствия — простые объекты из Match.tiles и Match.covers, размеры внутри поля — в клетках.
 * ==========================================================================*/
const BoardSkin = {
  LACQUER: {
    red:  { top: '#ff8a68', mid: '#d3322a', low: '#7c0f18', edge: '#3b0c12', cells: ['#7a3038', '#692630'], deep: '#3a0f18' },
    jade: { top: '#8ff0c4', mid: '#2f9a78', low: '#0f5447', edge: '#07302b', cells: ['#2b6a62', '#215650'], deep: '#0a2f2d' },
  },
  BAND: 1.05,                                      // поле вокруг клеток на холсте, в долях клетки
  running: false, sweep: 0, nextSweep: 1.4, t: 0,
  X: 0, Y: 0, cell: 40, inner: 0, n: 8,            // левый верхний угол клеток, размер клетки и поля в пикселях экрана
  quake: newPose(), combo: { word: null, badge: null, fit: 1, pose: newPose() },
  skin: null, mask: null, still: null, panel: null, aim: null, goals: [],

  init() {
    this.motes = Array.from({ length: 16 }, (_, i) => ({ x: (i * 61 % 100) / 100, y: (i * 37 % 100) / 100, s: 26 + (i * 13) % 58, v: .008 + (i % 5) * .004, p: i * 1.9 }));
  },
  start(boardEl, cells, n) {
    this.boardEl = boardEl; this.cells = cells; this.n = n;
    this.running = true;
    this.key = '';
    this.layout();
    if (!this.watch) { this.watch = new ResizeObserver(() => this.layout()); this.watch.observe(boardEl); }
    Stage.show('match', this);
  },
  stop() { this.running = false; },

  /* Размеры читаем только здесь: при старте уровня и при смене размера экрана */
  layout() {
    if (!this.running) return;
    const { box } = Stage, b = this.boardEl.getBoundingClientRect();
    if (!b.width) return;
    this.inner = b.width - 24;                                         // поле 12px вокруг клеток занимает рамка
    this.X = b.left - box.left + 12; this.Y = b.top - box.top + 12; this.cell = this.inner / this.n;
    const wrap = this.boardEl.parentNode.getBoundingClientRect(), panel = $('.panel').getBoundingClientRect();
    this.comboX = wrap.left - box.left + wrap.width / 2; this.comboY = wrap.top - box.top + wrap.height * .38; this.wrapW = wrap.width;
    this.goals = $$('#goals .goal > img').map(node => Fx.center(node));
    this.panelX = panel.left - box.left + panel.width / 2; this.panelY = panel.top - box.top + panel.height / 2;
    const key = [this.inner, Gfx.res, panel.width, panel.height, $('#app').className].join();
    if (key !== this.key) { this.key = key; this.bake(); this.bakePanel(panel.width, panel.height); }
    this.backdrop();
  },
  /* Центр клетки на экране */
  center(r, c) { return [this.X + (c + .5) * this.cell, this.Y + (r + .5) * this.cell]; },

  /* ---------- Рамка и клетки ---------- */
  bake() {
    const jade = $('#app').classList.contains('has-frame'), C = this.LACQUER[jade ? 'jade' : 'red'];
    const { n, cells, BAND } = this, u = this.cell * Math.min(Gfx.res, 2.5), N = Math.round((n + BAND * 2) * u);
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
    const ctx = Tex.canvas(N).getContext('2d');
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
    const m = Tex.canvas(N / 2).getContext('2d'), k = m.canvas.width / (n + BAND * 2);
    m.scale(k, k); m.translate(BAND, BAND); m.lineJoin = m.lineCap = 'round';
    m.lineWidth = .5; m.strokeStyle = '#fff'; m.stroke(line);
    m.globalCompositeOperation = 'destination-out'; m.fill(body);
    // Золотое сияние вокруг поля, когда выбран бустер
    const a = Tex.canvas(256).getContext('2d'), z = 256 / (this.inner + 100);
    a.scale(z, z); a.translate(50, 50);
    a.shadowColor = '#ffc93c'; a.shadowBlur = 30 * z; a.fillStyle = '#fff3a8';
    for (let i = 0; i < 2; i++) { this.round(a, -21, -21, this.inner + 42, this.inner + 42, 33); a.fill(); }
    a.shadowColor = 'transparent'; a.globalCompositeOperation = 'destination-out'; this.round(a, -18, -18, this.inner + 36, this.inner + 36, 30); a.fill();
    const old = [this.skin, this.mask, this.aim];
    this.skin = Gfx.add(ctx.canvas, true); this.mask = Gfx.add(m.canvas, true); this.aim = Gfx.add(a.canvas, true);
    old.forEach(pic => Gfx.drop(pic));
  },
  round(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  },

  /* Подложка панели целей лежит на холсте: фишки пролетают над ней и под значками */
  bakePanel(w, h) {
    const pad = 28, z = 2, ctx = Tex.canvas((w + pad * 2) * z, (h + pad * 2) * z).getContext('2d');
    ctx.scale(z, z); ctx.translate(pad, pad);
    ctx.save(); ctx.shadowColor = '#3a120a80'; ctx.shadowBlur = 16 * z; ctx.shadowOffsetY = 10 * z; ctx.fillStyle = '#4a201c'; this.round(ctx, 4, 4, w - 8, h - 8, 20); ctx.fill(); ctx.restore();
    this.round(ctx, 0, 4, w, h, 24); ctx.fillStyle = '#4a201c'; ctx.fill();
    this.round(ctx, 0, 0, w, h, 24); ctx.fillStyle = '#6a3a35'; ctx.fill();
    const g = ctx.createLinearGradient(0, 3, 0, h - 3), top = ctx.createLinearGradient(0, 3, 0, 15), low = ctx.createLinearGradient(0, h - 13, 0, h - 3);
    g.addColorStop(0, '#fffdf6'); g.addColorStop(.55, '#fff2dc'); g.addColorStop(1, '#f0d2a4');
    top.addColorStop(0, '#fffffff0'); top.addColorStop(1, '#fff0'); low.addColorStop(0, '#c98d4a00'); low.addColorStop(1, '#c98d4a80');
    this.round(ctx, 3, 3, w - 6, h - 6, 21); for (const f of [g, top, low]) { ctx.fillStyle = f; ctx.fill(); }
    const old = this.panel;
    this.panel = Gfx.add(ctx.canvas, true); this.panelW = w + pad * 2; this.panelH = h + pad * 2;
    Gfx.drop(old);
  },

  /* ---------- Фон: снимок пекарни размыт заранее ---------- */
  async backdrop() {
    const night = $('#app').classList.contains('has-night'), { w, h } = Stage.box, key = [w, h, night].join();
    if (this.scene === key) return;
    this.scene = key;
    const art = await pictureReady(ASSETS.scene.match);
    if (this.scene !== key) return;
    this.night = night;
    const H = Math.round(270 * h / w), ctx = Tex.canvas(270, H).getContext('2d');
    ctx.fillStyle = '#e9b27c'; ctx.fillRect(0, 0, 270, H);
    if (art) { const k = Math.max(270 / art.naturalWidth, H / art.naturalHeight), W = art.naturalWidth * k, A = art.naturalHeight * k; ctx.drawImage(art, (270 - W) / 2, (H - A) / 2, W, A); }
    if (night) {
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#4a4aa6'; ctx.fillRect(0, 0, 270, H);
      ctx.globalCompositeOperation = 'lighter';
      for (const [x, y, r, c] of [[.5, .56, 150, '#ff8f2e90'], [.2, .74, 100, '#ff6a1a80'], [.5, .4, 90, '#ffae5250']]) { ctx.fillStyle = Tex.radial(ctx, x * 270, y * H, r, [[0, c], [1, '#ff6a1400']]); ctx.fillRect(0, 0, 270, H); }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.translate(135, H * .48); ctx.scale(270 * 1.2, H * .75);         // мягкая тень по краям
    ctx.fillStyle = Tex.radial(ctx, 0, 0, 1, [[0, '#4a1a1e00'], [.55, '#4a1a1e00'], [1, '#4a1a1e66']]); ctx.fillRect(-2, -2, 4, 4);
    const old = this.still;
    this.still = Gfx.add(ctx.canvas, true);
    Gfx.drop(old);
  },

  /* ---------- Движение ---------- */
  update(dt, now) {
    this.t = now;
    const calm = calmMotion.matches, { motes } = this, { tiles } = Match;
    if (!calm) for (let i = 0; i < motes.length; i++) { const m = motes[i]; m.y -= m.v * dt; if (m.y < -.08) m.y = 1.08; }
    let left = 0;                                                      // убираем исчезнувшие фишки, не создавая новый массив
    for (let i = 0; i < tiles.length; i++) if (!tiles[i].gone) tiles[left++] = tiles[i];
    tiles.length = left;
    // Зеркальный блик пробегает по рамке раз в несколько секунд
    if (calm) return;
    if (this.sweep > 0) this.sweep -= dt / 1.35;
    else if ((this.nextSweep -= dt) < 0) { this.sweep = 1; this.nextSweep = 3.2 + Math.random() * 2; }
  },

  /* ---------- Рисование ---------- */
  draw() {
    const G = Gfx, now = this.t, { w: W, h: H } = Stage.box, { n, BAND, night } = this, { tiles, covers, flour, level } = Match;
    G.view(1, 0, 0);
    G.put(this.still, W / 2, H / 2, W, H, 0, 1, 1, 0);
    for (let i = 0; i < 4; i++) G.put(Spr.ray, W * (.1 + i * .3), H * .42, W * .3, H * 1.25, -.42 - i * .05 + Math.sin(now * .1 + i) * .03, 1, (.24 + .16 * Math.sin(now * (.3 + i * .11) + i * 2)) * (night ? .4 : 1), .7);
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i], s = m.s * 1.2;
      G.put(night ? Spr.lime : Spr.moteGlow, (m.x + Math.sin(now * .25 + m.p) * .05) * W, m.y * H, s, s, 0, 1, .28 + .3 * Math.sin(now * .9 + m.p), .7);
    }
    G.put(this.panel, this.panelX, this.panelY, this.panelW, this.panelH, 0, 1, 1, 0);
    if (!level) return;

    // Поле целиком дрожит от взрывов вокруг своего центра
    const q = this.quake, half = this.inner / 2, cos = Math.cos(q.r), sin = Math.sin(q.r), size = n + BAND * 2;
    G.view(this.cell, this.X + half + q.x - (cos - sin) * half, this.Y + half + q.y - (sin + cos) * half, q.r);
    if (Match.booster) { const a = n + 100 / this.cell; G.put(this.aim, n / 2, n / 2, a, a, 0, 1, .725 + .275 * Math.cos(now * 6.283), 0); }
    G.put(this.skin, n / 2, n / 2, size, size, 0, 1, 1, 0);
    for (let i = 0; i < flour.length; i++) if (flour[i]) G.put(flour[i] > 1 ? this.flour2 ||= Gfx.art('tex:flour2') : this.flour1 ||= Gfx.art('tex:flour1'), i % n + .5, (i / n | 0) + .5, .98, .98, 0, 1, 1, 0);
    for (let i = 0; i < tiles.length; i++) { const p = tiles[i], a = p.at.a * p.inner.a; if (!p.gone) G.put(Spr.tileShade, p.c + p.at.x + .5, p.r + p.at.y + .785, .84, .41, 0, 1, a, 0); }
    for (let z = 0; z < 7; z++) for (let i = 0; i < tiles.length; i++) if (tiles[i].z === z && !tiles[i].gone) this.drawTile(tiles[i], now);
    for (let i = 0; i < covers.length; i++) if (covers[i].hp) this.drawCover(covers[i]);
    if (level.drop) {                                                  // стрелки выхода для писем
      const e = calmMotion.matches ? 0 : (1 - Math.cos(now * 6.981)) / 2, pic = Gfx.art(ASSETS.ui.exit), s = .44 * (1 + .22 * e), { exits } = Match.board;
      for (let i = 0; i < exits.length; i++) G.put(pic, exits[i].c + .5, exits[i].r + 1.08 + .097 * e, s, s, 0, 1, 1, 0);
    }
    if (this.sweep > 0) this.drawGlint(size);
  },
  drawTile(p, now) {
    const G = Gfx, { at, inner: v } = p, a = at.a * v.a, calm = calmMotion.matches;
    let x = p.c + .5 + at.x + v.x, y = p.r + .5 + at.y + v.y, sx = v.sx, sy = v.sy;
    if (p.hint) { const e = calm ? 0 : (1 - Math.cos(now * 4.6)) / 2; x += p.hx * e; y += p.hy * e; sx *= 1 + .08 * e; sy *= 1 + .08 * e; }
    if (p.hint) {                                                      // подсказка: мягкое золотое свечение
      const e = calm ? .6 : (1 - Math.cos(now * 4.6)) / 2, s = 1.5 + .22 * e;
      G.put(Spr.halo, x, y, s, s, 0, 1, a * (.65 + .35 * e), .45);
      G.put(Spr.select, x, y, 1, 1, 0, 1, a * (.45 + .55 * e), .2);
    }
    if (p.selected) G.put(Spr.select, x, y, sx, sy, v.r, 1, a, 0);
    if (p.matched) G.put(Spr.matched, x, y, sx, sy, v.r, 1, a, .3);
    if (p.special) {
      const e = calm ? 0 : (1 - Math.cos(now * 4.189)) / 2, s = .96 * (1 + .18 * e);
      G.put(p.special === 'rainbow_lotus' ? Spr.haloLotus : Spr.halo, x, y, s * sx, s * sy, v.r, 1, a * (1 - .4 * e), .25);
    }
    const pic = p.pic || (p.pic = Gfx.art(p.ref));
    let k = p.special ? p.special === 'wind_arrow' ? .86 : 1 : p.item ? .9 : .92;
    if (p.item && !calm) { const e = (1 - Math.cos(now * 4.189)) / 2; y += .045 * e; k *= 1 + .07 * e; }
    if (p.dir === 'v') G.put(pic, x, y, k * sy, k * sx, v.r + Math.PI / 2, 1, a, 0);
    else G.put(pic, x, y, k * sx, k * sy, v.r, 1, a, 0);
  },
  /* Лёд прозрачнее к середине, чтобы фишка под ним читалась; у двойной глазури сверху лежит вторая плитка */
  drawCover(o) {
    const G = Gfx, v = o.pose, x = o.c + .5 + v.x, y = o.r + .5;
    if (o.type === 'glaze') {
      const pic = this.ice || (this.ice = this.bakeIce());
      G.put(pic, x, y, v.sx, v.sy, v.r, 1, 1, 0);
      if (o.hp > 1) G.put(pic, x, y, .82 * v.sx, .82 * v.sy, v.r + Math.PI / 2, 1, 1, 0);
      return;
    }
    G.put(Spr.boxShade, x, y + .315, .96, .43, 0, 1, 1, 0);
    G.put(Gfx.art(o.hp > 1 ? ASSETS.blockers.steamer : ASSETS.blockers.steamerCracked), x, y, v.sx, v.sy, v.r, 1, 1, 0);
  },
  bakeIce() {
    const art = picture(ASSETS.blockers.glaze);
    if (!art) return null;
    const ctx = Tex.canvas(256).getContext('2d');
    ctx.drawImage(art, 0, 0, 256, 256);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = Tex.radial(ctx, 128, 128, 181, [[0, '#0003'], [.3, '#0003'], [.6, '#0009'], [.78, '#000'], [1, '#000']]); ctx.fillRect(0, 0, 256, 256);
    return Gfx.add(ctx.canvas);
  },
  /* Блик виден только на лаке: полоса света рисуется самой маской рамки */
  drawGlint(size) {
    const at = mix(1.55, -.55, this.sweep), x = -this.BAND;
    if (Gfx.gl) {
      Gfx.sheen(this.mask, x, x, size, at, .1, .68, .75);
      Gfx.sheen(this.mask, x, x, size, at + .16, .03, .68, .5);
      return;
    }
    const c = this.glint ||= { ctx: Tex.canvas(256).getContext('2d') }, g = c.ctx;       // запасной 2D-путь
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.globalAlpha = 1; g.drawImage(this.mask.src, 0, 0, 256, 256);
    g.globalCompositeOperation = 'source-in'; g.setTransform(.825, .565, -.565, .825, at * 256, 128); g.drawImage(this.shine(), -26, -300, 52, 600);
    Gfx.put(c.pic ||= { src: g.canvas, w: 256, h: 256 }, this.n / 2, this.n / 2, size, size, 0, 1, .95, 0);
  },
  /* Похвала за каскад: фраза, печатка с множителем у правого верхнего угла и мерцающие искры по бокам */
  drawCombo() {
    const { word, badge, fit, pose: p } = this.combo, G = Gfx;
    if (!word || !p.anim) return;
    const s = p.sx * fit, half = word.text / 2, now = this.t;
    G.view(s, this.comboX, this.comboY + p.y, p.r);
    G.put(word.pic, 0, 0, word.w, word.h, 0, 1, p.a, 0);
    for (let side = -1; side < 2; side += 2) {
      const a = 15 + 4 * Math.sin(now * 9 + side), b = 9 + 3 * Math.sin(now * 11 + side * 2);
      G.put(GOLD.stars[0], side * (half + 13), 3, a, a, now * side, 1, p.a, .4);
      G.put(GOLD.stars[1], side * (half + 23), side * 5 - 4, b, b, -now, 1, p.a, .4);
    }
    G.put(badge.pic, half - 1, -word.size * .72, badge.w, badge.h, .12, 1, p.a, 0);
    G.view(1, 0, 0);
  },
  shine: () => Tex.make('shine', 64, 8, ctx => {
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    for (const [p, a] of [[0, 0], [.35, .25], [.5, 1], [.65, .25], [1, 0]]) g.addColorStop(p, `rgba(255,250,225,${a})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 8);
  }),
};
