'use strict';
/* Экран 2 «3 в ряд»: отрисовка поля, ввод, ход, каскады, победа и поражение */
const Match = {
  session: 0,          // растёт при каждом старте/выходе и обрывает старые асинхронные цепочки
  locked: true,

  init() {
    this.boardEl = $('#board');
    this.boardEl.addEventListener('pointerdown', e => this.onDown(e));
    this.boardEl.addEventListener('pointermove', e => this.onMove(e));
    this.boardEl.addEventListener('pointerup', e => this.onUp(e));
    this.boardEl.addEventListener('pointercancel', e => { if (e.isPrimary) this.drag = null; });
    $('#btn-skip').addEventListener('click', () => this.skipSalute());
    $('#boosters').innerHTML = BOOSTERS.map(b => `<button class="booster" data-id="${b.id}" aria-label="${b.title}, ${b.cost} монет">
      ${img(ASSETS.boosters[b.id], 'pic')}<b>${b.title}</b><span class="cost"></span></button>`).join('');
    $('#boosters').addEventListener('click', e => {
      const button = e.target.closest('.booster');
      if (button) this.armBooster(BOOSTERS.find(b => b.id === button.dataset.id));
    });
    $('#btn-pause').addEventListener('click', () => { Sound.tap(); if (this.saluting) this.skipSalute(); else this.openPause(); });
  },

  async enter() {
    this.order = getOrder(Save.data.served);
    const mine = this.setup(getLevel(this.order.index, Save.data.level));
    track('level_start', { ...this.where(), moves: this.moves });
    // Обучение до текущего уровня включительно: так новые механики увидят и те, кто прошёл игру раньше
    for (const key of LEVELS.slice(0, this.level.order + 1).flatMap(l => l.intro || [])) {
      await Dialogue.playOnce(key);
      if (mine !== this.session) return;
    }
    this.coach = this.level.order === 0 && !Save.data.seenDialogues.includes('level_1');
    if (this.coach) this.lesson();
    if (Streak.count) await this.warmUp(mine);
    if (mine === this.session) this.unlock();
  },
  renderStreak() {
    const node = $('#match-streak');
    node.hidden = !Streak.count;
    node.innerHTML = icon('flame') + `<b>${Streak.count}</b>`;
    node.setAttribute('aria-label', `Побед подряд: ${Streak.count}`);
  },
  /* Общая часть событий аналитики */
  where() { return { level: this.level.number, order: this.level.order + 1, tier: this.level.tier || 'intro', streak: Streak.count }; },
  /* «Жар печи»: от значка серии на поле слетают подаренные особые фишки. Свайп в это время запоминается */
  async warmUp(mine) {
    const size = BoardSkin.cell, from = Fx.center($('#match-streak')), placed = this.board.bestow(Streak.gifts);
    this.busy = true;
    this.say('happy', `Побед подряд: ${Streak.count}! Жаркая печь дарит ${['бамбуковый ветер', 'ветер и\u00a0паровой заряд', 'ветер, заряд и\u00a0лотос'][placed.length - 1]}.`);
    animate($('#match-streak'), [{ transform: 'none' }, { transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 420 });
    await Clock.wait(300);
    if (mine !== this.session) return;
    await Promise.all(placed.map(async ({ r, c, piece }, i) => {
      const at = this.cellCenter(r, c), node = this.nodes.get(piece.id);
      await Clock.wait(i * 130);
      if (mine !== this.session) return;
      Sound.whoosh();
      await Fx.fly(ASSETS.specials[piece.special], from, at, size);
      if (mine === this.session) this.land(node, piece, at, size);
    }));
  },
  /* Фишка превратилась в особую: прилетела с салютом или с подарком */
  land(node, piece, at, size) {
    this.paintTile(node, piece);
    Sound.pop();
    Telegram_.haptic('light');
    Fx.burst(...at, GOLD, 5, size * .8, 'spark');
    Tween.run(node.inner, [key(0, 0, 1.4), key(0, 0, .9), key()], { duration: 220 });
  },
  /* Первый уровень учит без диалога: подсветка нужной пары и короткая строка */
  lesson() {
    this.say('smug', 'Сдвинь светящуюся фишку: собери три в\u00a0ряд!');
    $('#level-name').innerHTML = `<b>Уровень ${this.level.number}</b>Собери три в\u00a0ряд!`;   // ровно одна строка: иначе поле сдвинется
  },
  endLesson() {
    this.coach = false;
    $('#level-name').innerHTML = `<b>Уровень ${this.level.number}</b>${this.level.name}`;
    Save.commit({ seenDialogues: [...new Set([...Save.data.seenDialogues, 'level_1'])] });
  },
  leave() {
    this.session++;
    this.locked = true;
    this.drag = this.queued = null;
    this.busy = false;
    this.saluting = false;
    Stage.speed = 1;
    $('#btn-skip').hidden = true;
    this.clearHint();
    this.disarm();
  },
  /* Поле снова слушается. Если игрок успел сделать свайп во время анимации, выполняем его */
  unlock() {
    this.locked = false;
    this.armHint();
    const move = this.queued;
    this.queued = null;
    if (!move || !$('#modal').hidden) return;
    const a = this.find(move.a), b = this.find(move.b);                // фишки могли вместе упасть ниже
    if (a && b && this.board.isAdjacent(a, b) && this.board.isValidSwap(a, b)) this.trySwap(a, b);
  },
  find(id) { return this.board.allCells().find(({ r, c }) => this.board.grid[r][c]?.id === id); },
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
    this.selected = null;
    this.used = this.extra = 0;   // бустеров потрачено, раз куплены ходы
    this.touched = false;         // сделан хотя бы один ход: выход уже считается поражением
    this.won = false;             // победа уже записана, идёт только представление
    this.flights = [];            // фишки, которые сейчас летят к целям
    this.nodes = new Map();       // id фишки → её вид на поле
    this.tiles.length = 0;

    const n = level.size, { board } = this, cells = board.allCells().filter(({ r, c }) => board.isCell(r, c));
    this.flour = Uint8Array.from(board.flour.flat());
    this.covers = cells.filter(({ r, c }) => board.glaze[r][c] || board.steamer_box[r][c])
      .map(({ r, c }) => ({ r, c, type: board.glaze[r][c] ? 'glaze' : 'steamer_box', hp: board.glaze[r][c] || board.steamer_box[r][c], pose: newPose() }));
    this.eachPiece((piece, r, c) => this.addTile(piece, r, c));

    $('#level-name').innerHTML = `<b>Уровень ${level.number}</b>${tierHtml(level) || level.name}`;
    $('#goals').innerHTML = this.goals.map(g => `<div class="goal" data-type="${g.type}">${img(this.goalArt(g.type))}<b></b></div>`).join('');
    this.shown = this.goals.map(g => g.left);      // что показывает счётчик, пока фишки летят
    this.shown.forEach((_, i) => this.renderGoal(i));
    this.renderStreak();
    this.renderBoosters();
    this.renderMoves();
    this.renderScore();
    this.say('smug', TIERS[level.tier] ? `${TIERS[level.tier]} заказ! Каждый ход на\u00a0счету, бустеры внизу.` : `Заказ ${this.order.guest.of}. ${this.goalText()}`);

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
    if (this.shown[i] === 0) { Sound.goal(); Telegram_.haptic('success'); } else Sound.pop();
    const node = $$('#goals .goal')[i];
    animate(node, [[1, 1], [1.4, .8], [.84, 1.24], [1.14, .94], [.97, 1.03], [1, 1]].map(k => ({ transform: `scale(${k})` })), { duration: 420, easing: 'ease-out' });
    Fx.burst(...BoardSkin.goals[i], GOLD, 4, 26, 'spark');
  },
  renderMoves() {
    $('#moves b').textContent = this.moves;
    $('#moves').classList.toggle('low', this.moves <= 5 && !this.won);     // после победы тревожиться не о чем
  },
  renderScore() { $('#score').textContent = this.score.toLocaleString('ru-RU'); },
  say(mood, text) {
    $('#helper .who').innerHTML = img(ASSETS.characters.yue[mood], '', 'Юэ');
    $('#helper p').textContent = text;
  },

  /* ---------- Ввод: свайп или два нажатия ----------
   * Нажатие засчитывается только при отпускании пальца, свайп — как только палец прошёл 0.4 клетки.
   * Поэтому свайп всегда важнее: особая фишка не взорвётся, пока палец ещё решает, куда её вести */
  cellFrom(e) {
    const { X, Y, cell } = BoardSkin, { box } = Stage, c = Math.floor((e.clientX - box.left - X) / cell), r = Math.floor((e.clientY - box.top - Y) / cell);
    return this.board.isCell(r, c) ? { r, c } : null;
  },
  onDown(e) {
    if (!e.isPrimary) return;
    this.drag = null;
    if (this.saluting) return this.skipSalute(true);
    const cell = this.cellFrom(e);
    if (!cell) { if (!this.locked) this.unselect(); return; }
    e.preventDefault();
    this.boardEl.setPointerCapture(e.pointerId);
    this.drag = { cell, x: e.clientX, y: e.clientY, session: this.session };
    if (this.locked) return;
    this.armHint();
    if (!this.booster && this.board.isFree(cell.r, cell.c)) this.press(cell);
  },
  onMove(e) {
    if (!this.drag || !e.isPrimary) return;
    const { cell, x, y, session } = this.drag, dx = e.clientX - x, dy = e.clientY - y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < BoardSkin.cell * .4) return;
    this.drag = null;
    if (session === this.session) this.swipe(cell, Math.abs(dx) > Math.abs(dy) ? { r: cell.r, c: cell.c + Math.sign(dx) } : { r: cell.r + Math.sign(dy), c: cell.c });
  },
  onUp(e) {
    if (!e.isPrimary) return;
    this.onMove(e);                                    // быстрый свайп мог обойтись без pointermove
    const { drag } = this;
    this.drag = null;
    if (drag && drag.session === this.session && !this.locked) this.tap(drag.cell);
  },
  tap(cell) {
    if (this.booster) return this.useBooster(this.booster, cell);
    if (!this.board.isFree(cell.r, cell.c)) return this.nudgeCover(cell);
    const { selected } = this;
    if (selected?.r === cell.r && selected.c === cell.c) return this.board.specialAt(cell) ? this.tapSpecial(cell) : this.unselect();
    if (selected && this.board.isAdjacent(selected, cell)) return this.trySwap(selected, cell);
    this.select(cell);
  },
  swipe(from, to) {
    const { board } = this;
    if (this.locked) {                                 // идёт анимация: запоминаем последний свайп
      if (!this.busy || !board.isFree(from.r, from.c) || !board.isFree(to.r, to.c)) return;
      this.queued = { a: board.grid[from.r][from.c].id, b: board.grid[to.r][to.c].id };
      Telegram_.haptic('light');
      return;
    }
    if (this.booster) return this.useBooster(this.booster, from);
    this.unselect();                                   // свайп за край тоже снимает выделение
    if (!board.isFree(from.r, from.c)) this.nudgeCover(from);
    else if (board.isFree(to.r, to.c)) this.trySwap(from, to);
    else if (board.isCell(to.r, to.c)) this.nudgeCover(to);
  },
  /* Фишка пружинит под пальцем сразу, ещё до решения «нажатие или свайп» */
  press(cell) {
    Tween.run(this.nodeAt(cell).inner, [key(), key(0, 0, 1.16, .84), key(0, 0, .92, 1.1), key()], { duration: 260 });
    Sound.tap();
    Telegram_.haptic('light');
  },
  /* Глазурь и пароварку не сдвинуть: показываем это и подсказываем, что делать */
  nudgeCover({ r, c }) {
    this.unselect();
    const node = this.cover(r, c);
    if (!node) return;
    Sound.bad();
    Telegram_.haptic('warning');
    Tween.run(node.pose, [0, -.11, .11, -.07, 0].map(x => key(x)), { duration: 240 });
    this.say('grumpy', this.board.glaze[r][c] ? 'Глазурь держит крепко. Собери ряд рядом или прямо с этой фишкой.' : 'Это пароварка. Собери ряд вплотную к ней.');
  },
  select(cell) {
    this.unselect();
    this.selected = cell;
    const node = this.nodeAt(cell);
    node.selected = true;
    node.z = Math.max(node.z, 2);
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
    this.locked = this.busy = true;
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
      Telegram_.haptic('warning');
      await Promise.all([this.slide(na, b, a, 170), this.slide(nb, a, b, 170)]);
      if (mine === this.session) this.unlock();
      return;
    }
    if (this.coach) this.endLesson();
    this.moves--;
    this.touched = true;
    this.renderMoves();
    await this.runTurn({ swap: [a, b] }, mine);
  },

  /* Двойное нажатие взрывает особую фишку на месте */
  async tapSpecial(cell) {
    this.locked = this.busy = true;
    this.unselect();
    this.clearHint();
    this.moves--;
    this.touched = true;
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
      this.bank();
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
      if (this.saluting && Clock.now > this.saluteEnd) return this.skipSalute();     // салют не должен надоесть
    }
  },
  async playItems(items) {
    const size = BoardSkin.cell, goal = this.goals.findIndex(g => g.type === 'drop_item');
    applyItems(this.goals, items);
    this.bank();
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
  async playStep(step, combo, before) {
    const { groups, removed, flourHits, glazeHits, steamerHits, blasts, converted, created } = step;
    const mine = this.session, size = BoardSkin.cell;
    const at = (ms, fn) => Clock.after(ms, () => { if (mine === this.session) fn(); });      // те же часы, что у анимаций
    Telegram_.haptic(combo > 1 || blasts.length ? 'medium' : 'light');
    if (combo > 1) this.showCombo(combo);

    // Расписание волн: windup — замах перед ударом. Длинные цепочки радужного комбо идут быстрее
    const WINDUP = { wind_arrow: 40, steamer_bomb: 230, rainbow_lotus: 420, combo: 250, rolling_pin: 0, firework: 0 };
    const quick = converted.length > 0 || step.salvo;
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
      const points = this.groupPoints(cells) * combo;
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
    this.score += this.stepPoints(step, combo);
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
        Telegram_.haptic(type === 'glaze' ? 'rigid' : 'medium');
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
      Telegram_.haptic('medium');
      this.tip(piece.special);
      Fx.burst(...this.cellCenter(r, c), TILE_FX.special.colors, 10, size, 'spark');
      Tween.run(node.inner, [key(0, 0, .2, .2, -.52, 0, 0), key(0, 0, 1.35, 1.35, 0, 1, .5), key(0, 0, .92, .92, 0, 1, .75), key(0, 0, 1, 1, 0, 1, 1)], { duration: 340, back: true });
    });
    await Clock.wait(hit[lastWave] + (created.length ? 330 : blasts.length ? 230 : 150));
  },

  groupPoints: cells => BALANCE.scorePerMatch + 50 * Math.max(0, cells.length - 3),
  stepPoints({ groups, removed }, combo) {
    const blown = removed.filter(x => !groups.some(g => g.cells.some(p => p.r === x.r && p.c === x.c))).length;
    return (groups.reduce((sum, g) => sum + this.groupPoints(g.cells), 0) + blown * BALANCE.scorePerBlastTile) * combo;
  },
  /* Что умеет особая фишка: Юэ объясняет один раз, когда игрок впервые её получил */
  tip(special) {
    const key = 'tip_' + special;
    if (this.saluting || Save.data.seenDialogues.includes(key)) return;
    Save.commit({ seenDialogues: [...Save.data.seenDialogues, key] });
    this.say('smug', SPECIAL_TIPS[special]);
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
    if (special === 'combo' && !this.saluting) this.say('shocked', 'Бао! Не взорви мне крышу!');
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
    const landed = new Map();                                          // фишки, что коснулись опоры вместе, звучат как один стук
    for (const { path } of drops) { const at = clock(path[path.length - 1].tick); landed.set(at, (landed.get(at) || 0) + 1); }
    for (const [ms, count] of landed) Clock.after(ms, () => { if (mine === this.session) Sound.land(count); });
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
    if (combo >= 3 && !this.saluting) this.say(combo >= 4 ? 'happy' : 'smug', combo >= 4 ? 'Ладно, это было красиво.' : 'Хм. Неплохо, пекарь.');
  },

  /* ---------- Бустеры ---------- */
  renderBoosters() {
    $('#purse').innerHTML = icon('coin') + `<b>${Save.data.coins}</b>`;
    $$('.booster').forEach((node, i) => {
      const { id, title, cost } = BOOSTERS[i], gifts = Save.data.gifts[id];
      $('.cost', node).innerHTML = gifts ? `×${gifts}` : icon('coin') + cost;
      node.setAttribute('aria-label', gifts ? `${title}, в подарок: ${gifts}` : `${title}, ${cost} монет`);
      node.classList.toggle('gift', gifts > 0);
      node.classList.toggle('poor', !gifts && Save.data.coins < cost);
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
    if (!Save.data.gifts[booster.id] && Save.data.coins < booster.cost) {
      Sound.bad();
      Telegram_.haptic('warning');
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
      Telegram_.haptic('warning');
      this.say('grumpy', 'Предмет палочками не взять, он спускается сам. Выбери другую клетку.');
      return;
    }
    const mine = this.session, button = $(`.booster[data-id="${booster.id}"] .pic`);
    const { gifts, coins } = Save.data;
    this.locked = this.busy = true;
    this.clearHint();
    Save.commit(gifts[booster.id] ? { gifts: { ...gifts, [booster.id]: gifts[booster.id] - 1 } } : { coins: coins - booster.cost });
    if (!gifts[booster.id]) track('buy_booster', { level: this.level.number, id: booster.id, cost: booster.cost, coins: Save.data.coins });
    this.used++;
    this.touched = true;
    Telegram_.haptic('medium');
    this.disarm();
    await this.playBooster(booster.id, Fx.center(button), cell);
    if (mine !== this.session) return;
    Telegram_.haptic('heavy');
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
    if (this.won) {
      this.queued = null;
      await Promise.all(this.flights);
      if (mine === this.session && this.moves > 0) await this.salute(mine);
      await Clock.wait(350);
      if (mine === this.session) this.win();
      return;
    }
    if (this.moves <= 0) { this.queued = null; await Clock.wait(450); if (mine === this.session) this.lose(); return; }
    if (!this.board.findMoves().length) {
      this.say('shocked', 'Ходов нет. Сейчас всё перемешаю.');
      await this.reshuffle();
      if (mine !== this.session) return;
    }
    this.unlock();
  },

  /* ---------- Салют победы ----------
   * Награда к этому моменту уже записана в bank(), поэтому салют можно пропустить или закрыть игру */
  /* Сначала по очереди вылетают все оставшиеся ходы, потом всё взрывается одним залпом */
  SALUTE: { limit: 5000, speed: 1.3 },   // мс игрового времени на всё и ускорение после первого залпа
  async salute(mine) {
    const { board } = this, size = BoardSkin.cell, step = BALANCE.coinsPerMoveLeft, from = Fx.center($('#moves')), gap = Math.min(130, 1500 / this.moves);
    const flying = [], free = board.allCells().filter(({ r, c }) => board.typeAt(r, c) && !board.glaze[r][c]);
    this.saluting = true;
    this.saluteAt = performance.now();
    this.saluteEnd = Clock.now + this.SALUTE.limit;
    this.purse = Save.data.coins - this.moves * step;
    this.say('happy', 'Заказ готов! Оставшиеся ходы — в\u00a0салют!');
    $('#purse b').textContent = this.purse;
    $('#btn-skip').hidden = false;
    while (this.moves > 0) {
      this.moves--;
      this.purse += step;
      this.renderMoves();
      $('#purse b').textContent = this.purse;
      const cell = free.splice(Math.random() * free.length | 0, 1)[0];
      if (cell) flying.push(this.launch(cell, from, size, mine));
      else { this.score += BALANCE.scorePerMatch; this.renderScore(); }     // ходов больше, чем фишек
      await Clock.wait(gap);
      if (mine !== this.session) return;
    }
    await Promise.all(flying);
    await Clock.wait(160);
    if (mine !== this.session) return;
    Stage.speed = this.SALUTE.speed;
    // Взрывы рождают новые особые фишки: добиваем и их
    for (let round = 0, cells; round < 3 && mine === this.session && (cells = this.specials()).length; round++) await this.cascade(mine, { salvo: cells });
  },
  specials() { return this.board.allCells().filter(x => this.board.specialAt(x) && this.board.isFree(x.r, x.c)); },
  charge({ r, c }) {
    const piece = this.board.grid[r][c], bomb = Math.random() < .3;
    piece.special = bomb ? 'steamer_bomb' : 'wind_arrow';
    piece.dir = bomb ? undefined : Math.random() < .5 ? 'h' : 'v';
    return piece;
  },
  async launch(cell, from, size, mine) {
    const piece = this.charge(cell), node = this.nodes.get(piece.id), at = this.cellCenter(cell.r, cell.c);
    Sound.whoosh();
    await Fx.fly(ASSETS.specials[piece.special], from, at, size);
    if (mine !== this.session) return;
    this.score += BALANCE.scorePerMatch;
    this.renderScore();
    this.land(node, piece, at, size);
  },
  /* stray — касание поля: первые полсекунды это может быть хвост последнего свайпа */
  skipSalute(stray = false) {
    if (!this.saluting || (stray && performance.now() - this.saluteAt < 600)) return;
    const { board } = this;
    // Досчитываем без анимации, чтобы счёт не зависел от спешки
    this.session++;
    for (const { r, c } of board.allCells()) if (board.typeAt(r, c) && !board.glaze[r][c] && this.moves > 0) { this.moves--; this.score += BALANCE.scorePerMatch; this.charge({ r, c }); }
    for (let round = 0; round < 4; round++) {
      let action = { salvo: this.specials() };
      if (!action.salvo.length && round) break;
      for (let combo = 1, step; (step = board.resolve(action)); combo++, action = {}) { this.score += this.stepPoints(step, combo); board.collapse(); }
    }
    this.moves = 0;
    this.renderMoves();
    this.renderScore();
    this.repaint();
    this.win();
  },
  /* Нарисовать поле заново по логике, без анимаций */
  repaint() {
    const { board } = this;
    this.nodes.clear();
    this.tiles.length = 0;
    this.eachPiece((piece, r, c) => this.addTile(piece, r, c));
    this.flour = Uint8Array.from(board.flour.flat());
    for (const o of this.covers) o.hp = board[o.type][o.r][o.c];
  },

  async reshuffle() {
    const old = new Map();
    this.eachPiece((p, r, c) => old.set(p.id, { r, c }));
    this.board.shuffle();
    Sound.shuffle();
    Telegram_.haptic('medium');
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
      const move = this.board.bestMove(this.goals);
      if (!move) return;
      const { a, b } = move, sideways = a.r === b.r;
      [[a, .15], [b, -.15]].forEach(([cell, shift]) => {
        const node = this.nodeAt(cell);
        node.hx = sideways ? shift : 0; node.hy = sideways ? 0 : shift;
        node.hint = true;
        node.z = Math.max(node.z, 2);
      });
      if (!this.coach) this.say('grumpy', 'Попробуй эту пару. Я не подсказываю, я ворчу.');
    }, this.coach ? 700 : BALANCE.hintDelayMs);
  },
  clearHint() {
    clearTimeout(this.hintTimer);
    for (const t of this.tiles) if (t.hint) { t.hint = false; t.z = t.item ? 1 : 0; }
  },

  /* ---------- Итог уровня ---------- */
  /* Цели собраны: победа и монеты записываются сразу, до всех анимаций */
  bank() {
    if (this.won || !goalsDone(this.goals)) return;
    this.won = true;
    this.prize = { bonus: this.moves * BALANCE.coinsPerMoveLeft };
    this.prize.total = BALANCE.winCoins + this.prize.bonus;
    Save.commit({ level: this.level.number + 1, serving: true, coins: Save.data.coins + this.prize.total, ...Streak.won() }, true);
    this.renderStreak();
    track('level_win', { ...this.where(), moves_left: this.moves, boosters: this.used, extra_moves: this.extra, coins: this.prize.total });
  },
  win() {
    const { bonus, total } = this.prize;
    this.leave();
    Sound.win();
    Telegram_.haptic('success');
    const { guest, dish, icon: plate } = this.order;
    Modal.open(`<h2>Готово, с\u00a0пылу с\u00a0жару!</h2>
      <div class="hero glow">${img(ASSETS.characters.bao.excited, '', 'Радостный Бао')}</div>
      <div class="served tall">${dishHtml(plate)}<b>${dish}</b></div>
      <dl class="tally"><div><dt>Счёт</dt><dd>${this.score.toLocaleString('ru-RU')}</dd></div><div><dt>Монеты</dt><dd>${icon('coin')}+${total}</dd></div>${
        bonus ? `<p>За победу ${BALANCE.winCoins} и за ходы в\u00a0запасе\u00a0${bonus}</p>` : ''}</dl>
      <div class="warm">${icon('flame')}<b>Побед подряд: ${Streak.count}</b><span aria-label="На старте следующего уровня">${Streak.gifts.map(id => img(ASSETS.specials[id])).join('')}</span></div>
      <button class="btn play" data-act="serve">Подать блюдо</button>`, {
      serve: () => { Modal.close(); App.show('bakery'); },
    }, { dismissable: false });
    Fx.confetti();
  },

  /* «Остался всего 1 чайник!» — если до победы не хватило трёх предметов или меньше */
  nearMiss() {
    const rest = this.goals.filter(g => g.left), n = rest.reduce((sum, g) => sum + g.left, 0);
    if (n > 3) return null;
    if (rest.length > 1) return { title: 'Ещё чуть-чуть!', text: 'Не хватило совсем немного' };
    const type = rest[0].type === 'drop_item' ? this.level.drop.item : rest[0].type;
    const [verb, one, few] = {
      bao: ['Осталась', 'булочка', 'булочки'], tea: ['Остался', 'чайник', 'чайника'], mandarin: ['Остался', 'мандарин', 'мандарина'],
      lantern: ['Остался', 'фонарик', 'фонарика'], lotus: ['Остался', 'лотос', 'лотоса'], flour: ['Осталась', 'горстка муки', 'горстки муки'],
      glaze: ['Осталась', 'корочка глазури', 'корочки глазури'], steamer_box: ['Осталась', 'пароварка', 'пароварки'],
      kai_letter: ['Осталось', 'письмо', 'письма'], recipe_scroll: ['Остался', 'свиток', 'свитка'],
    }[type];
    return n === 1 ? { title: `${verb} всего 1\u00a0${one}!`, text: 'Ещё чуть-чуть!' } : { title: `Осталось всего ${n}\u00a0${few}!`, text: 'Ещё чуть-чуть!' };
  },
  lose() {
    this.locked = true;
    this.busy = false;
    this.queued = null;
    this.clearHint();
    const B = BALANCE, enough = Save.data.coins >= B.extraMovesCost, near = this.nearMiss(), streak = Streak.count;
    this.fail('moves');
    Streak.threaten();
    if (near) Sound.near(); else Sound.lose();
    Telegram_.haptic(near ? 'warning' : 'error');
    const left = this.goals.filter(g => g.left).map(g => `<span>${img(this.goalArt(g.type))}${g.left}</span>`).join('');
    Modal.open(`<h2>${near ? near.title : 'Ходы закончились'}</h2>
      <div class="hero ${near ? 'glow' : 'dim'}">${img(ASSETS.characters.bao[near ? 'surprised' : 'sad'], '', near ? 'Взволнованный Бао' : 'Грустный Бао')}</div>
      <div class="served tall ${near ? 'near' : ''}"><span>${near ? near.text : 'Осталось собрать'}</span><div class="rewards">${left}</div></div>
      ${streak ? `<div class="warm risk">${icon('flame')}<b>Серия из\u00a0${Streak.text(streak)} сгорит!</b></div>` : ''}
      <button class="btn ${near && enough ? 'play' : 'primary'}" data-act="more" ${enough ? '' : 'disabled'}>+${B.extraMoves} ходов ${icon('coin')}${B.extraMovesCost}</button>
      <button class="btn ${enough ? '' : 'play'}" data-act="retry">Ещё раз</button>
      <button class="btn" data-act="home">В пекарню</button>`, {
      more: () => {
        Save.commit({ coins: Save.data.coins - B.extraMovesCost, ...Streak.rescue() }, true);
        this.extra++;
        track('buy_moves', { ...this.where(), cost: B.extraMovesCost, coins: Save.data.coins });
        Modal.close();
        this.moves += B.extraMoves;
        this.renderMoves();
        this.renderBoosters();
        this.say('happy', 'Ещё немного. Не подведи.');
        this.busy = true;
        this.afterTurn(this.session);
      },
      retry: () => { Streak.lose('fail'); Modal.close(); this.enter(); },
      home: () => { Streak.lose('fail'); Modal.close(); App.show('bakery'); },
    }, { dismissable: false });
  },

  fail(reason) {
    track('level_fail', { ...this.where(), reason, left: this.goals.reduce((sum, g) => sum + g.left, 0), boosters: this.used, extra_moves: this.extra });
  },
  /* Бросить начатый уровень — то же поражение, иначе серию можно было бы сберечь выходом */
  quit() {
    if (this.won || !this.touched) return;
    this.fail('quit');
    Streak.lose('quit');
  },
  openPause() {
    if (!$('#modal').hidden) return;
    this.queued = this.drag = null;
    const home = () => { this.quit(); Modal.close(); App.show('bakery'); }, burn = this.touched && !this.won && Streak.count;
    Modal.open(`<h2>Пауза</h2><p>Если выйти, этот заход на уровень сгорит. Заказ подождёт, монеты останутся.</p>
      ${burn ? `<div class="warm risk">${icon('flame')}<b>Серия из\u00a0${Streak.text(burn)} сгорит!</b></div>` : ''}
      <button class="btn play" data-act="close">Продолжить</button>
      <button class="btn" data-act="retry">Начать уровень заново</button>
      <button class="btn" data-act="home">В пекарню</button>`, {
      retry: () => { if (this.won) return home(); this.quit(); Modal.close(); this.enter(); },      // пока окно было открыто, уровень уже выигран
      home,
    });
  },
};
