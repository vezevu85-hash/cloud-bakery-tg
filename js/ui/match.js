'use strict';
/* Экран 2 «3 в ряд»: отрисовка поля, ввод, ход, каскады, победа и поражение */
const Match = {
  session: 0,          // растёт при каждом старте/выходе и обрывает старые асинхронные цепочки
  locked: true,

  init() {
    this.boardEl = $('#board');
    this.boardEl.addEventListener('pointerdown', e => this.onDown(e));
    this.boardEl.addEventListener('pointermove', e => this.onMove(e));
    for (const type of ['pointerup', 'pointercancel']) this.boardEl.addEventListener(type, () => { this.drag = null; });
    $('#boosters').innerHTML = BOOSTERS.map(b => `<button class="booster" data-id="${b.id}" aria-label="${b.title}, ${b.cost} монет">
      ${img(ASSETS.boosters[b.id], 'pic')}<b>${b.title}</b><span class="cost">${icon('coin')}${b.cost}</span></button>`).join('');
    $('#boosters').addEventListener('click', e => {
      const button = e.target.closest('.booster');
      if (button) this.armBooster(BOOSTERS.find(b => b.id === button.dataset.id));
    });
    $('#btn-pause').addEventListener('click', () => { Sound.tap(); this.openPause(); });
  },

  async enter() {
    this.order = getOrder(Save.data.served);
    const mine = this.setup(getLevel(this.order.index, Save.data.level));
    // Обучение до текущего уровня включительно: так новые механики увидят и те, кто прошёл игру раньше
    for (const key of LEVELS.slice(0, this.level.order + 1).flatMap(l => l.intro || [])) {
      await Dialogue.playOnce(key);
      if (mine !== this.session) return;
    }
    this.locked = false;
    this.armHint();
  },
  leave() { this.session++; this.locked = true; this.clearHint(); this.disarm(); },
  hide() { BoardSkin.stop(); },
  tiles: [], covers: [], flour: new Uint8Array(0),    // что нарисовано на поле; рисует BoardSkin

  /* Картинки, без которых поле текущего заказа будет пустым */
  levelArt() {
    const level = getLevel(getOrder(Save.data.served).index, Save.data.level), { blockers: b, items } = ASSETS;
    return [ASSETS.scene.match, ...Object.values(ASSETS.tiles), ASSETS.characters.yue.smug, ...(level.glaze ? [b.glaze] : []), ...(level.steamer_box ? [b.steamer, b.steamerCracked] : []),
      ...(level.drop ? [items[level.drop.item]] : []), ...Object.values(ASSETS.specials), ...Object.values(ASSETS.boosters)];
  },

  setup(level) {
    this.leave();
    this.level = level;
    this.board = new Board(level);
    this.goals = createGoals(level, this.board);
    this.moves = level.moves;
    this.score = 0;
    this.selected = this.drag = null;
    this.flights = [];            // фишки, которые сейчас летят к целям
    this.nodes = new Map();       // id фишки → её вид на поле
    this.tiles.length = 0;

    const n = level.size, { board } = this, cells = board.allCells().filter(({ r, c }) => board.isCell(r, c));
    this.flour = Uint8Array.from(board.flour.flat());
    this.covers = cells.filter(({ r, c }) => board.glaze[r][c] || board.steamer_box[r][c])
      .map(({ r, c }) => ({ r, c, type: board.glaze[r][c] ? 'glaze' : 'steamer_box', hp: board.glaze[r][c] || board.steamer_box[r][c], pose: newPose() }));
    this.eachPiece((piece, r, c) => this.addTile(piece, r, c));

    $('#level-name').innerHTML = `<b>Уровень ${level.number}</b>${level.name}`;
    $('#goals').innerHTML = this.goals.map(g => `<div class="goal" data-type="${g.type}">${img(this.goalArt(g.type))}<b></b></div>`).join('');
    this.shown = this.goals.map(g => g.left);      // что показывает счётчик, пока фишки летят
    this.shown.forEach((_, i) => this.renderGoal(i));
    this.renderBoosters();
    this.renderMoves();
    this.renderScore();
    this.say('smug', `Заказ ${this.order.guest.of}. ${this.goalText()}`);

    BoardSkin.start(this.boardEl, cells, n);         // после вёрстки: здесь один раз читаются размеры

    // Поле «насыпается» по столбцам
    this.eachPiece((piece, r, c) => {
      Tween.run(this.nodes.get(piece.id).inner, this.POUR, { duration: 320, delay: c * 28 + (n - r) * 22, back: true, easing: 'out' });
    });
    return this.session;
  },

  /* ---------- Отрисовка ---------- */
  POUR: [key(0, -.6, .3, .3, 0, 0, 0), key(0, 0, 1.08, .92, 0, 1, .75), key(0, 0, 1, 1, 0, 1, 1)],
  cover(r, c) { return this.covers.find(o => o.r === r && o.c === c && o.hp); },
  eachPiece(fn) {
    this.board.grid.forEach((row, r) => row.forEach((piece, c) => { if (piece) fn(piece, r, c); }));
  },
  goalArt(type) {
    return type === 'drop_item' ? ASSETS.items[this.level.drop.item]
      : { flour: ASSETS.ui.flour, glaze: ASSETS.blockers.glaze, steamer_box: ASSETS.blockers.steamer }[type] || ASSETS.tiles[type];
  },
  goalText() {
    const names = { bao: 'булочки', tea: 'чайники', mandarin: 'мандарины', lantern: 'фонарики', lotus: 'лотосы' };
    const chores = { flour: 'сдуваем муку', glaze: 'колем глазурь', steamer_box: 'ломаем пароварки',
      drop_item: this.level.drop?.item === 'kai_letter' ? 'спускаем письма' : 'спускаем свитки' };
    const collect = this.goals.filter(g => names[g.type]).map(g => names[g.type]).join(' и ');
    const text = [collect && `собираем ${collect}`, ...this.goals.map(g => chores[g.type])].filter(Boolean).join(', ');
    return text[0].toUpperCase() + text.slice(1) + '.';
  },
  /* Вид фишки: клетка (r, c), сдвиг от неё at, сжатия и повороты inner */
  addTile(piece, r, c) {
    const node = { r, c, at: newPose(), inner: newPose(), z: 0, hx: 0, hy: 0, selected: false, matched: false, hint: false, gone: false };
    this.paintTile(node, piece);
    this.nodes.set(piece.id, node);
    this.tiles.push(node);
    return node;
  },
  paintTile(node, piece) {
    node.item = piece.item || null; node.special = piece.special || null; node.dir = piece.dir || null;
    node.ref = piece.item ? ASSETS.items[piece.item] : piece.special ? ASSETS.specials[piece.special] : ASSETS.tiles[piece.type];
    node.pic = null; node.matched = false; node.z = piece.item ? 1 : 0;
  },
  nodeAt({ r, c }) { return this.nodes.get(this.board.grid[r][c].id); },
  cellCenter(r, c) { return BoardSkin.center(r, c); },
  renderGoal(i) {
    const node = $$('#goals .goal')[i], left = this.shown[i];
    node.classList.toggle('done', left === 0);
    $('b', node).innerHTML = left === 0 ? icon('check') : left;
  },
  /* Фишка долетела до счётчика */
  scoreGoal(i) {
    if (this.shown[i] === 0) return;
    this.shown[i]--;
    this.renderGoal(i);
    Sound.pop();
    const node = $$('#goals .goal')[i];
    animate(node, [[1, 1], [1.4, .8], [.84, 1.24], [1.14, .94], [.97, 1.03], [1, 1]].map(k => ({ transform: `scale(${k})` })), { duration: 420, easing: 'ease-out' });
    Fx.burst(...BoardSkin.goals[i], GOLD, 4, 26, 'spark');
  },
  renderMoves() {
    $('#moves b').textContent = this.moves;
    $('#moves').classList.toggle('low', this.moves <= 5);
  },
  renderScore() { $('#score').textContent = this.score.toLocaleString('ru-RU'); },
  say(mood, text) {
    $('#helper .who').innerHTML = img(ASSETS.characters.yue[mood], '', 'Юэ');
    $('#helper p').textContent = text;
  },

  /* ---------- Ввод: свайп или два нажатия ---------- */
  cellFrom(e) {
    const { X, Y, cell } = BoardSkin, { box } = Stage, c = Math.floor((e.clientX - box.left - X) / cell), r = Math.floor((e.clientY - box.top - Y) / cell);
    return this.board.isCell(r, c) ? { r, c } : null;
  },
  onDown(e) {
    if (this.locked || !e.isPrimary) return;
    const cell = this.cellFrom(e);
    if (!cell) return;
    e.preventDefault();
    this.boardEl.setPointerCapture(e.pointerId);
    this.armHint();
    if (this.booster) return this.useBooster(this.booster, cell);
    if (!this.board.isFree(cell.r, cell.c)) return this.nudgeCover(cell);
    if (this.selected?.r === cell.r && this.selected.c === cell.c && this.board.specialAt(cell)) return this.tapSpecial(cell);
    if (this.selected && this.board.isAdjacent(this.selected, cell)) return this.trySwap(this.selected, cell);
    this.select(cell);
    this.drag = { cell, x: e.clientX, y: e.clientY };
  },
  onMove(e) {
    if (this.locked || !this.drag || !e.isPrimary) return;
    const { cell, x, y } = this.drag;
    const dx = e.clientX - x, dy = e.clientY - y;
    const step = BoardSkin.cell * 0.4;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < step) return;
    const to = Math.abs(dx) > Math.abs(dy) ? { r: cell.r, c: cell.c + Math.sign(dx) } : { r: cell.r + Math.sign(dy), c: cell.c };
    this.drag = null;
    if (this.board.isFree(to.r, to.c)) this.trySwap(cell, to);
    else if (this.board.isCell(to.r, to.c)) this.nudgeCover(to);
  },
  /* Глазурь и пароварку не сдвинуть: показываем это и подсказываем, что делать */
  nudgeCover({ r, c }) {
    this.unselect();
    const node = this.cover(r, c);
    if (!node) return;
    Sound.bad();
    Tween.run(node.pose, [0, -.11, .11, -.07, 0].map(x => key(x)), { duration: 240 });
    this.say('grumpy', this.board.glaze[r][c] ? 'Глазурь держит крепко. Собери ряд рядом или прямо с этой фишкой.' : 'Это пароварка. Собери ряд вплотную к ней.');
  },
  select(cell) {
    this.unselect();
    this.selected = cell;
    const node = this.nodeAt(cell);
    node.selected = true;
    node.z = Math.max(node.z, 2);
    Tween.run(node.inner, [key(), key(0, 0, 1.16, .84), key(0, 0, .92, 1.1), key()], { duration: 260 });
    Sound.tap();
    Telegram_.haptic('light');
  },
  unselect() {
    for (const t of this.tiles) if (t.selected) { t.selected = false; t.z = t.item ? 1 : 0; }
    this.selected = null;
  },

  /* ---------- Ход ---------- */
  slide(node, from, to, duration, easing = 'inOut') {
    node.r = to.r; node.c = to.c;
    return Tween.run(node.at, [key(from.c - to.c, from.r - to.r), key()], { duration, easing, back: true });
  },
  async trySwap(a, b) {
    const mine = this.session, na = this.nodeAt(a), nb = this.nodeAt(b);
    this.locked = true;
    this.drag = null;
    this.unselect();
    this.clearHint();
    const valid = this.board.isValidSwap(a, b);
    this.board.swap(a, b);
    await Promise.all([this.slide(na, a, b, 170), this.slide(nb, b, a, 170)]);
    if (mine !== this.session) return;

    if (!valid) {
      this.board.swap(a, b);
      Sound.bad();
      await Promise.all([this.slide(na, b, a, 170), this.slide(nb, a, b, 170)]);
      if (mine !== this.session) return;
      this.locked = false;
      this.armHint();
      return;
    }
    this.moves--;
    this.renderMoves();
    await this.runTurn({ swap: [a, b] }, mine);
  },

  /* Двойное нажатие взрывает особую фишку на месте */
  async tapSpecial(cell) {
    this.locked = true;
    this.unselect();
    this.clearHint();
    this.moves--;
    this.renderMoves();
    await this.runTurn({ tap: cell }, this.session);
  },

  async runTurn(action, mine) {
    await this.cascade(mine, action);
    if (mine === this.session) await this.afterTurn(mine);
  },

  async cascade(mine, action) {
    for (let combo = 1; ; combo++) {
      const step = this.board.resolve(combo === 1 ? action : {});
      if (!step) return;
      const before = this.goals.map(g => g.left);
      applyToGoals(this.goals, step);
      await this.playStep(step, combo, before);
      if (mine !== this.session) return;
      // Предмет, спустившийся до низа, улетает, и на его место снова падают фишки
      for (let items; ;) {
        await this.playDrops(this.board.collapse());
        if (mine !== this.session) return;
        if (!(items = this.board.collectItems()).length) break;
        await this.playItems(items);
        if (mine !== this.session) return;
      }
    }
  },
  async playItems(items) {
    const size = BoardSkin.cell, goal = this.goals.findIndex(g => g.type === 'drop_item');
    applyItems(this.goals, items);
    Sound.magic();
    Telegram_.haptic('success');
    this.say('happy', this.level.drop.item === 'kai_letter' ? 'Письмо доставлено! Кай был бы в восторге.' : 'Свиток у нас. Рецепты Мастера в безопасности.');
    await Promise.all(items.map(({ piece, r, c }) => {
      const node = this.nodes.get(piece.id), at = this.cellCenter(r, c);
      this.nodes.delete(piece.id);
      node.z = 6;
      Fx.glow(...at, size * 1.5);
      Fx.burst(...at, GOLD, 16, size * 1.5, 'spark');
      return Tween.run(node.inner, [key(0, 0, 1, 1, 0, 1, 0), key(0, 0, 1.45, 1.45, 0, 1, .6), key(0, 0, 1.3, 1.3, 0, 1, 1)], { duration: 300, hold: true }).then(() => {
        node.gone = true;
        if (goal >= 0) this.flyToGoal(goal, at, size * 1.2, 0, 'drop_item');
      });
    }));
  },

  /* Один шаг: подсветка рядов → волны взрывов → новые особые фишки.
   * Сначала считаем время каждой волны, потом расставляем эффекты по расписанию. */
  async playStep({ groups, removed, flourHits, glazeHits, steamerHits, blasts, converted, created }, combo, before) {
    const mine = this.session, B = BALANCE, size = BoardSkin.cell;
    const at = (ms, fn) => Clock.after(ms, () => { if (mine === this.session) fn(); });      // те же часы, что у анимаций
    Telegram_.haptic(combo > 1 || blasts.length ? 'medium' : 'light');
    if (combo > 1) this.showCombo(combo);

    // Расписание волн: windup — замах перед ударом. Длинные цепочки радужного комбо идут быстрее
    const WINDUP = { wind_arrow: 40, steamer_bomb: 230, rainbow_lotus: 420, combo: 250, rolling_pin: 0, firework: 0 };
    const quick = converted.length > 0;
    const lastWave = Math.max(0, ...removed.map(x => x.wave), ...blasts.map(x => x.wave));
    const start = [], hit = [];
    for (let w = 0, t = groups.length ? 150 : 0; w <= lastWave; w++) {
      const windup = Math.max(0, ...blasts.filter(b => b.wave === w).map(b => WINDUP[b.special] || 0));   // глазурь под лотосом снимается без замаха
      start[w] = t;
      hit[w] = t + (quick && w > 0 ? Math.min(windup, 35) : windup);
      t = hit[w] + (quick && w > 0 ? 45 : 95);
    }

    // 1. Собранные ряды: очки и подсветка
    if (groups.length) Sound.match(combo);
    for (const { cells } of groups) {
      const points = (B.scorePerMatch + 50 * Math.max(0, cells.length - 3)) * combo;
      this.score += points;
      const mid = cells.reduce((s, x) => [s[0] + x.r / cells.length, s[1] + x.c / cells.length], [0, 0]);
      Fx.points(...this.cellCenter(mid[0] - .3, mid[1]), points, combo > 2);
      for (const { r, c } of cells) {
        const found = removed.find(x => x.r === r && x.c === c);
        if (!found) {                                    // фишка под глазурью остаётся на месте
          Tween.run(this.nodeAt({ r, c }).inner, [key(), key(0, 0, 1.18), key()], { duration: 300 });
          continue;
        }
        const node = this.nodes.get(found.piece.id);
        node.matched = true;
        node.z = 3;
        Tween.run(node.inner, [key(), key(0, 0, 1.18)], { duration: 150, hold: true });
      }
    }
    const blown = removed.filter(x => !groups.some(g => g.cells.some(p => p.r === x.r && p.c === x.c))).length;
    if (blown) this.score += blown * B.scorePerBlastTile * combo;
    this.renderScore();

    // 2. Взрывы
    const fuse = new Map(blasts.map(b => [b.r + '-' + b.c, hit[b.wave]]));   // особая фишка живёт до своего удара
    for (const blast of blasts) {
      const node = removed.find(x => x.r === blast.r && x.c === blast.c && x.piece.special);
      at(start[blast.wave], () => this.windUp(blast, node && this.nodes.get(node.piece.id), hit[blast.wave] - start[blast.wave]));
      at(hit[blast.wave], () => { this.showBlast(blast, size, quick); this.shove(blast); });
    }
    // Мир замирает на 40 мс перед самым сильным ударом
    const heavy = blasts.find(b => b.radius && hit[b.wave] - start[b.wave] > 100);
    if (heavy) at(hit[heavy.wave] - 42, () => Fx.hitstop(40));
    if (quick) at(hit[0] - 60, () => converted.forEach(({ piece }) => {
      const node = this.nodes.get(piece.id);
      if (node) { this.paintTile(node, piece); node.matched = true; node.z = 3; }
    }));

    // 3. Мука сдувается слоями
    const flourGoal = this.goals.findIndex(g => g.type === 'flour');
    for (const { r, c, left, wave } of flourHits) at(hit[wave], () => {
      this.flour[r * this.level.size + c] = left;
      Fx.puffs(...this.cellCenter(r, c), 5, size * 0.55, size * 0.6);
      if (left === 0 && flourGoal >= 0) this.flyToGoal(flourGoal, this.cellCenter(r, c), size * 0.8, Math.random() * 120, 'flour');
    });
    for (const [type, hits, colors] of [['glaze', glazeHits, ['214,244,250', '140,205,222', '255,255,255']], ['steamer_box', steamerHits, ['246,208,136', '185,121,58', '122,69,36']]]) {
      const goal = this.goals.findIndex(g => g.type === type);
      for (const { r, c, left, wave } of hits) at(hit[wave] + (wave ? 0 : 90), () => {
        const cover = this.cover(r, c), from = this.cellCenter(r, c);
        if (cover) cover.hp = left;
        Sound.crack(type);
        Fx.burst(...from, colors, left ? 7 : 12, size * 0.95, 'shard');
        if (type === 'steamer_box') Fx.puffs(...from, 4, size * 0.4, size * 0.5, 'warm');
        if (left && cover) Tween.run(cover.pose, [key(), key(0, 0, 1.16, 1.16, .07), key(0, 0, .94, .94, -.05), key()], { duration: 240 });
        if (!left && goal >= 0) this.flyToGoal(goal, from, size * 0.8, Math.random() * 100, type);
      });
    }

    // 4. Фишки исчезают; нужные летят к счётчику, а собранные в особую стягиваются к ней
    const quota = before.slice(), rich = removed.length < 20;
    let order = 0;
    for (const { piece, r, c, wave } of [...removed].sort((a, b) => a.wave - b.wave)) {
      const node = this.nodes.get(piece.id), from = this.cellCenter(r, c);
      const goal = this.goals.findIndex((g, i) => g.type === piece.type && quota[i] > 0);
      const merge = created.find(x => x.cells.some(p => p.r === r && p.c === c));
      const when = piece.special && fuse.has(r + '-' + c) ? fuse.get(r + '-' + c) : hit[wave];
      const fx = TILE_FX[piece.special ? 'special' : piece.type], delay = Math.min(order * 22, 260);
      if (goal >= 0) { quota[goal]--; order++; }
      this.nodes.delete(piece.id);
      if (quick) this.nodes.set(piece.id, node);         // понадобится для превращения, уберём при ударе
      at(when, () => {
        this.nodes.delete(piece.id);
        if (goal >= 0) this.flyToGoal(goal, from, size, delay, piece.type);
        if (goal >= 0 && !merge) node.gone = true;
        else if (merge) {
          this.slide(node, { r, c }, merge, 150, 'in').then(() => { node.gone = true; });
        } else {
          Tween.run(node.inner, [key(0, 0, 1.18), key(0, 0, 0, 0, .7, 0)], { duration: 170, hold: true }).then(() => { node.gone = true; });
        }
        Fx.burst(...from, fx.colors, rich ? 6 : 3, size * 0.85, fx.shape);
      });
    }

    // 5. Награда за длинный ряд
    for (const { piece, r, c } of created) at(hit[0] + 130, () => {
      const node = this.addTile(piece, r, c);
      Sound.magic();
      Fx.burst(...this.cellCenter(r, c), TILE_FX.special.colors, 10, size, 'spark');
      Tween.run(node.inner, [key(0, 0, .2, .2, -.52, 0, 0), key(0, 0, 1.35, 1.35, 0, 1, .5), key(0, 0, .92, .92, 0, 1, .75), key(0, 0, 1, 1, 0, 1, 1)], { duration: 340, back: true });
    });
    await Clock.wait(hit[lastWave] + (created.length ? 330 : blasts.length ? 230 : 150));
  },

  flyToGoal(i, from, size, delay, type) {
    const mine = this.session, target = BoardSkin.goals[i];
    const flight = Fx.fly(this.goalArt(type), from, target, size, delay)
      .then(() => { if (mine === this.session) this.scoreGoal(i); });
    this.flights.push(flight);
  },

  /* Замах: бомба раздувается, лотос пускает молнии */
  windUp(blast, node, duration) {
    const from = this.cellCenter(blast.r, blast.c);
    if (node) node.z = 5;
    if (blast.special === 'rainbow_lotus') {
      Sound.magic();
      if (blast.targets?.length) Fx.lightning(from, blast.targets.map(t => this.cellCenter(t.r, t.c)));
      if (node) Tween.run(node.inner, [key(), key(0, 0, 1.5, 1.5, 3.14), key(0, 0, 1.2, 1.2, 6.28)], { duration: duration || 1, hold: true });
    } else if (node && duration > 60) {
      Tween.run(node.inner, [key(0, 0, 1, 1, 0, 1, 0), key(0, 0, 1.25, .7, 0, 1, .35), key(0, 0, .85, 1.3, 0, 1, .65), key(0, 0, 1.55, 1.55, 0, 1, 1)], { duration, hold: true });
    }
  },

  showBlast({ special, r, c, rows, cols, radius }, size, quick) {
    const { X, Y, inner } = BoardSkin, [x, y] = this.cellCenter(r, c);
    const wide = rows.length > 1;
    if (special !== 'rolling_pin') {
      if (rows.length) Fx.beam(X, Y, inner, x, y, false, size * (wide ? 2.9 : 0.9));
      if (cols.length) Fx.beam(X, Y, inner, x, y, true, size * (wide ? 2.9 : 0.9));
      if (rows.length || cols.length) Sound.whoosh();
    }
    if (radius) {
      const reach = Math.min(radius, this.level.size / 2) + 0.6;
      Fx.explosion(x, y, size * reach);
      Sound.boom();
      Telegram_.haptic('heavy');
    }
    if (radius || wide) Fx.shake(quick ? 4 : radius > 1 || wide ? 11 : 6);
    if (special === 'combo') this.say('shocked', 'Бао! Не взорви мне крышу!');
  },

  /* Ударная волна расталкивает уцелевшие фишки: чем дальше от центра, тем позже и слабее */
  shove({ r, c, radius }) {
    if (!radius || calmMotion.matches) return;
    this.eachPiece((piece, y, x) => {
      const d = Math.hypot(y - r, x - c), node = this.nodes.get(piece.id);
      if (!d || d > radius + 2.6 || !node) return;
      const k = 0.3 * (1 - d / (radius + 3.2)), dx = (x - c) / d * k, dy = (y - r) / d * k;
      Tween.run(node.inner, [key(0, 0, 1, 1, 0, 1, 0), key(dx, dy, .93, .93, 0, 1, .3), key(-dx * .3, -dy * .3, 1.03, 1.03, 0, 1, .65), key(0, 0, 1, 1, 0, 1, 1)],
        { duration: 300, delay: Math.max(0, d - radius) * 34, easing: 'out' });
    });
  },

  /* Падение по тактам: у каждой фишки свой путь, но часы у всех общие, поэтому они не налезают друг на друга */
  playDrops(drops) {
    const clock = tick => tick && 45 + 58 * tick, mine = this.session, size = BoardSkin.cell;
    // При большом обвале мука взлетает только из-под нижней фишки каждого столбца: она бьётся об опору
    const lowest = new Map();
    for (const { piece, path } of drops) {
      const { r, c } = path[path.length - 1];
      if (!(lowest.get(c)?.r > r)) lowest.set(c, { r, id: piece.id });
    }
    const dusty = new Set(drops.length < 16 ? drops.map(d => d.piece.id) : [...lowest.values()].map(x => x.id));
    return Promise.all(drops.map(({ piece, path, isNew }) => {
      const last = path[path.length - 1], total = clock(last.tick);
      const node = isNew ? this.addTile(piece, last.r, last.c) : this.nodes.get(piece.id);
      const spot = (q, a, o) => key(q.c - last.c, q.r - last.r, 1, 1, 0, a, o), frames = [spot(path[0], isNew ? 0 : 1, 0)];
      path.slice(1).forEach((q, i) => {
        const start = clock(q.tick - 1) / total;
        if (start > frames[frames.length - 1].o) frames.push(spot(path[i], isNew && !i ? 0 : 1, start));
        frames.push(spot(q, 1, clock(q.tick) / total));
      });
      node.r = last.r; node.c = last.c;
      const speed = Math.min(1, (path.length - 1) / 4), sx = 1.1 + speed * 0.13, sy = 0.88 - speed * 0.14;     // чем выше падала, тем сильнее сплющится
      Tween.run(node.inner, [key(), key(0, (1 - sy) * .5, sx, sy), key(0, -.05, .94, 1.07), key(0, 0, 1.02, .98), key()], { duration: 250, delay: total });
      if (dusty.has(piece.id)) Clock.after(total, () => { if (mine === this.session) Fx.dust(...this.cellCenter(last.r, last.c), size); });
      return Tween.run(node.at, frames, { duration: total, back: true });
    }));
  },

  showCombo(combo) {
    const { words } = COMBO_WORDS.findLast(w => combo >= w.from), fresh = words.filter(w => w !== this.lastWord), look = BoardSkin.combo;
    const text = this.lastWord = fresh[Math.random() * fresh.length | 0], tilt = Math.random() < .5 ? -.052 : .052;     // ±3°
    look.word = Fx.phrase(text, combo);
    look.badge = Fx.badge(combo);
    look.fit = Math.min(1, BoardSkin.wrapW * .84 / look.word.text);
    Tween.run(look.pose, [key(0, 6, .6, .6, 0, 0, 0), key(0, 0, 1.08, 1.08, tilt, 1, .16), key(0, 0, 1, 1, tilt, 1, .28), key(0, -5, 1, 1, tilt, 1, .55), key(0, -46, .97, .97, tilt, 0, 1)], { duration: 900 });
    if (combo >= 3) this.say(combo >= 4 ? 'happy' : 'smug', combo >= 4 ? 'Ладно, это было красиво.' : 'Хм. Неплохо, пекарь.');
  },

  /* ---------- Бустеры ---------- */
  renderBoosters() {
    $('#purse').innerHTML = icon('coin') + `<b>${Save.data.coins}</b>`;
    $$('.booster').forEach((node, i) => {
      node.classList.toggle('poor', Save.data.coins < BOOSTERS[i].cost);
      node.classList.toggle('armed', this.booster === BOOSTERS[i]);
      node.setAttribute('aria-pressed', this.booster === BOOSTERS[i]);
    });
    this.boardEl.classList.toggle('aiming', Boolean(this.booster));
  },
  disarm() { this.booster = null; this.renderBoosters(); },
  armBooster(booster) {
    if (this.locked) return;
    Sound.tap();
    this.unselect();
    this.armHint();
    if (this.booster === booster) { this.disarm(); this.say('grumpy', 'Передумал? Клади на место.'); return; }
    if (Save.data.coins < booster.cost) {
      Sound.bad();
      animate($(`.booster[data-id="${booster.id}"]`), [0, -6, 6, -4, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 260 });
      this.disarm();
      this.say('grumpy', `Нужно монет: ${booster.cost}. Монеты дают за победы.`);
      return;
    }
    this.booster = booster;
    this.renderBoosters();
    this.say('smug', booster.hint);
  },
  async useBooster(booster, cell) {
    if (!this.board.canUse(booster.id, cell)) {          // монеты не списываем
      Sound.bad();
      this.say('grumpy', 'Предмет палочками не взять, он спускается сам. Выбери другую клетку.');
      return;
    }
    const mine = this.session, button = $(`.booster[data-id="${booster.id}"] .pic`);
    this.locked = true;
    this.clearHint();
    Save.commit({ coins: Save.data.coins - booster.cost });
    this.disarm();
    await this.playBooster(booster.id, Fx.center(button), cell);
    if (mine !== this.session) return;
    await this.runTurn({ booster: booster.id, cell }, mine);
  },
  async playBooster(id, from, { r, c }) {
    const { cell: size, X, inner } = BoardSkin;
    const [x, y] = this.cellCenter(r, c), node = el('div', 'flyer', img(ASSETS.boosters[id]));
    node.style.width = node.style.height = size * 1.7 + 'px';
    const to = (px, py, extra = '') => `translate(calc(-50% + ${px - from[0]}px),calc(-50% + ${py - from[1]}px)) ${extra}`;
    const paths = {
      chopsticks: [to(...from, 'scale(.7)'), to(x + 18, y - 34, 'rotate(20deg)'), to(x + 4, y - 8, 'rotate(-8deg)')],
      rolling_pin: [to(...from, 'scale(.7)'), to(X, y, 'rotate(45deg)'), to(X + inner, y, 'rotate(45deg)')],
      firework: [to(...from, 'scale(.7)'), to((from[0] + x) / 2 + 40, (from[1] + y) / 2, 'scale(1.1)'), to(x, y, 'scale(.8)')],
    };
    Sound.whoosh();
    if (id === 'rolling_pin') {
      for (let k = 0; k < this.level.size; k++) Clock.after(250 + k * 38, () => Fx.puffs(...this.cellCenter(r, k), 3, size * 0.5, size * 0.5));
    }
    await Fx.spawn(node, ...from, paths[id].map((transform, i) => ({ transform, offset: [0, 0.45, 1][i] })), { duration: id === 'chopsticks' ? 420 : 560, easing: 'ease-in-out' });
  },

  async afterTurn(mine) {
    if (goalsDone(this.goals)) { await Promise.all(this.flights); await Clock.wait(350); if (mine === this.session) this.win(); return; }
    if (this.moves <= 0) { await Clock.wait(450); if (mine === this.session) this.lose(); return; }
    if (!this.board.findMoves().length) {
      this.say('shocked', 'Ходов нет. Сейчас всё перемешаю.');
      await this.reshuffle();
      if (mine !== this.session) return;
    }
    this.locked = false;
    this.armHint();
  },

  async reshuffle() {
    const old = new Map();
    this.eachPiece((p, r, c) => old.set(p.id, { r, c }));
    this.board.shuffle();
    const jobs = [];
    this.eachPiece((p, r, c) => {
      const node = this.nodes.get(p.id);
      this.paintTile(node, p);
      jobs.push(this.slide(node, old.get(p.id), { r, c }, 480));
    });
    await Promise.all(jobs);
  },

  /* ---------- Автоподсказка ---------- */
  armHint() {
    this.clearHint();
    this.hintTimer = setTimeout(() => {
      if (this.locked || this.booster || !$('#modal').hidden) return this.armHint();
      const moves = this.board.findMoves();
      if (!moves.length) return;
      const { a, b } = moves[Math.floor(Math.random() * moves.length)];
      const sideways = a.r === b.r;
      [[a, 1], [b, -1]].forEach(([cell, dir]) => {
        const node = this.nodeAt(cell);
        node.hx = sideways ? dir * 7 / BoardSkin.cell : 0; node.hy = sideways ? 0 : dir * 7 / BoardSkin.cell;
        node.hint = true;
        node.z = Math.max(node.z, 2);
      });
      this.say('grumpy', 'Попробуй эту пару. Я не подсказываю, я ворчу.');
    }, BALANCE.hintDelayMs);
  },
  clearHint() {
    clearTimeout(this.hintTimer);
    for (const t of this.tiles) if (t.hint) { t.hint = false; t.z = t.item ? 1 : 0; }
  },

  /* ---------- Итог уровня ---------- */
  win() {
    this.leave();
    const B = BALANCE, bonus = this.moves * B.coinsPerMoveLeft;
    Save.commit({
      level: this.level.number + 1,
      serving: true,
      coins: Save.data.coins + B.winCoins + bonus,
    });
    Sound.win();
    Telegram_.haptic('success');
    const { guest, dish, icon: plate } = this.order;
    Modal.open(`<h2>Готово, с\u00a0пылу с\u00a0жару!</h2>
      <div class="hero glow">${img(ASSETS.characters.bao.excited, '', 'Радостный Бао')}</div>
      <div class="served tall">${dishHtml(plate)}<b>${dish}</b></div>
      <dl class="tally"><div><dt>Счёт</dt><dd>${this.score.toLocaleString('ru-RU')}</dd></div><div><dt>Монеты</dt><dd>${icon('coin')}+${B.winCoins + bonus}</dd></div>${
        bonus ? `<p>За победу ${B.winCoins} и за ходы в\u00a0запасе\u00a0${bonus}</p>` : ''}</dl>
      <button class="btn play" data-act="serve">Подать блюдо</button>`, {
      serve: () => { Modal.close(); App.show('bakery'); },
    }, { dismissable: false });
    Fx.confetti();
  },

  lose() {
    this.locked = true;
    this.clearHint();
    Sound.lose();
    Telegram_.haptic('error');
    const B = BALANCE, enough = Save.data.coins >= B.extraMovesCost;
    const left = this.goals.filter(g => g.left).map(g => `<span>${img(this.goalArt(g.type))}${g.left}</span>`).join('');
    Modal.open(`<h2>Ходы закончились</h2>
      <div class="hero dim">${img(ASSETS.characters.bao.sad, '', 'Грустный Бао')}</div>
      <div class="served tall"><span>Осталось собрать</span><div class="rewards">${left}</div></div>
      <button class="btn primary" data-act="more" ${enough ? '' : 'disabled'}>+${B.extraMoves} ходов ${icon('coin')}${B.extraMovesCost}</button>
      <button class="btn ${enough ? '' : 'play'}" data-act="retry">Ещё раз</button>
      <button class="btn" data-act="home">В пекарню</button>`, {
      more: () => {
        Save.commit({ coins: Save.data.coins - B.extraMovesCost });
        Modal.close();
        this.moves += B.extraMoves;
        this.renderMoves();
        this.renderBoosters();
        this.say('happy', 'Ещё немного. Не подведи.');
        this.afterTurn(this.session);
      },
      retry: () => { Modal.close(); this.enter(); },
      home: () => { Modal.close(); App.show('bakery'); },
    }, { dismissable: false });
  },

  openPause() {
    if (!$('#modal').hidden) return;
    Modal.open(`<h2>Пауза</h2><p>Если выйти, этот заход на уровень сгорит. Заказ подождёт, монеты останутся.</p>
      <button class="btn play" data-act="close">Продолжить</button>
      <button class="btn" data-act="retry">Начать уровень заново</button>
      <button class="btn" data-act="home">В пекарню</button>`, {
      retry: () => { Modal.close(); this.enter(); },
      home: () => { Modal.close(); App.show('bakery'); },
    });
  },
};
