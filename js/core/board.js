'use strict';
/* ============================================================================
 * Board: чистая логика «3 в ряд». Не знает о DOM, поэтому её можно тестировать в Node.
 * Клетка: { r, c }.  Фишка: { id, type, special?, dir?, item? }.
 *
 * Форма поля (level.mask, см. levels.js):
 *   '.' клетка   '-' дыра, сквозь которую фишки пролетают   '#' дыра, которую фишки обтекают сбоку
 * Препятствия хранятся в картах прочности, 0 — ничего нет:
 *   flour    мука под фишкой, слой снимает собранная или взорванная на ней фишка
 *   glaze    глазурь поверх фишки: фишка не двигается и не падает, но собирается в ряд. Слой снимает
 *            ряд с ней или по соседству и любой взрыв; сама фишка при этом остаётся
 *   steamer_box  пароварка вместо фишки: бьётся рядом по соседству или взрывом
 * За один шаг глазурь и пароварка теряют не больше одного слоя.
 * Предмет спуска (item) не собирается и не взрывается. Выход для него есть под каждым столбцом: в любой клетке,
 * ниже которой прямого пути уже нет (край поля или дыра '#'), его забирает collectItems().
 *
 * Особые фишки бесцветные: в ряд не собираются, а срабатывают от свапа с любой соседней,
 * от двойного нажатия или от чужого взрыва.
 *   wind_arrow    4 в ряд; dir: 'h' чистит ряд, 'v' чистит колонку
 *   steamer_bomb  L или T; взрыв 3×3
 *   rainbow_lotus 5 в ряд; убирает все фишки одного цвета
 *
 * Любое событие (свап, нажатие, бустер, каскад) проходит через resolve() и даёт «шаг»:
 *   groups     собранные ряды { type, cells }
 *   removed    убранные фишки { piece, r, c, wave }; wave — номер волны цепной реакции
 *   flourHits, glazeHits, steamerHits   где сняли слой { r, c, left, wave }
 *   blasts     взрывы для отрисовки { special, r, c, wave, rows, cols, radius, targets }
 *   converted  фишки, превращённые радужным комбо в особые { piece, r, c }
 *   created    новые особые фишки { piece, r, c, cells }
 * ==========================================================================*/
class Board {
  constructor(level, rng = Math.random) {
    this.size = level.size;
    this.types = level.types;
    this.rng = rng;
    this.nextId = 1;
    const map = rows => Array.from({ length: this.size }, (_, r) =>
      Array.from({ length: this.size }, (_, c) => Number(rows?.[r]?.[c]) || 0));
    this.flour = map(level.flour);
    this.glaze = map(level.glaze);
    this.steamer_box = map(level.steamer_box);
    this.drop = level.drop;
    this.holes = Array.from({ length: this.size }, (_, r) =>
      Array.from({ length: this.size }, (_, c) => ({ '-': 'pass', '#': 'solid' })[level.mask?.[r]?.[c]] || ''));
    this.exits = this.allCells().filter(({ r, c }) => this.isExit(r, c));
    this.generate();
  }

  piece(type) { return { id: this.nextId++, type }; }
  randomType() { return this.types[Math.floor(this.rng() * this.types.length)]; }
  isCell(r, c) { return r >= 0 && c >= 0 && r < this.size && c < this.size && !this.holes[r][c]; }
  /* Ниже этой клетки прямого пути нет: дыры '-' пролетаем, а край поля и дыра '#' — это выход */
  isExit(r, c) {
    if (!this.isCell(r, c)) return false;
    do r++; while (this.holes[r]?.[c] === 'pass');
    return !this.isCell(r, c);
  }
  /* Фишку можно двигать пальцем, и она падает */
  isFree(r, c) { return Boolean(this.grid[r]?.[c]) && !this.glaze[r][c]; }
  typeAt(r, c) {
    const piece = this.grid[r]?.[c];
    return piece && !piece.special && !piece.item ? piece.type : undefined;
  }
  specialAt({ r, c }) { return this.grid[r]?.[c]?.special; }
  allCells() {
    return Array.from({ length: this.size ** 2 }, (_, i) => ({ r: Math.floor(i / this.size), c: i % this.size }));
  }

  /* Новое поле: без готовых совпадений и хотя бы с одним ходом */
  generate() {
    do {
      this.grid = Array.from({ length: this.size }, () => Array(this.size).fill(null));
      for (let r = 0; r < this.size; r++) {
        for (let c = 0; c < this.size; c++) {
          if (!this.isCell(r, c) || this.steamer_box[r][c]) continue;
          if (this.drop?.cells.some(([y, x]) => y === r && x === c)) {
            this.grid[r][c] = { ...this.piece(null), item: this.drop.item };
            continue;
          }
          let type;
          do type = this.randomType();
          while ((type === this.typeAt(r, c - 1) && type === this.typeAt(r, c - 2)) ||
                 (type === this.typeAt(r - 1, c) && type === this.typeAt(r - 2, c)));
          this.grid[r][c] = this.piece(type);
        }
      }
    } while (!this.findMoves().length);
  }

  /* Подаренные особые фишки на старте. Занимают места обычных фишек: никогда не попадают на глазурь, пароварку,
   * предмет, дыру или другую особую фишку, а рядом всегда есть с чем поменяться. Возвращает [{ r, c, piece }] */
  bestow(kinds) {
    const placed = [], sides = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    for (const special of kinds) {
      const free = this.allCells().filter(({ r, c }) => this.typeAt(r, c) && this.isFree(r, c) && sides.some(([y, x]) => this.typeAt(r + y, c + x) && this.isFree(r + y, c + x)));
      const apart = free.filter(a => placed.every(b => Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c)) > 1));      // порознь, если есть место
      const list = apart.length ? apart : free, at = list[Math.floor(this.rng() * list.length)];
      if (!at) break;
      const piece = Object.assign(this.grid[at.r][at.c], { type: null, special, dir: special === 'wind_arrow' ? this.rng() < .5 ? 'h' : 'v' : undefined });
      placed.push({ ...at, piece });
    }
    return placed;
  }

  isAdjacent(a, b) { return Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1; }

  swap(a, b) {
    const g = this.grid;
    [g[a.r][a.c], g[b.r][b.c]] = [g[b.r][b.c], g[a.r][a.c]];
  }

  /* Входит ли клетка в ряд из 3+ */
  matchesAt(r, c) {
    const type = this.typeAt(r, c);
    if (!type) return false;
    const run = (dr, dc) => {
      let n = 0;
      while (this.typeAt(r + dr * (n + 1), c + dc * (n + 1)) === type) n++;
      return n;
    };
    return run(0, 1) + run(0, -1) >= 2 || run(1, 0) + run(-1, 0) >= 2;
  }

  isValidSwap(a, b) {
    if (!this.isFree(a.r, a.c) || !this.isFree(b.r, b.c)) return false;
    if (this.specialAt(a) || this.specialAt(b)) return true;
    this.swap(a, b);
    const ok = this.matchesAt(a.r, a.c) || this.matchesAt(b.r, b.c);
    this.swap(a, b);
    return ok;
  }

  /* Все ходы, которые дают совпадение: [{ a, b }] */
  findMoves() {
    const moves = [];
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        for (const b of [{ r, c: c + 1 }, { r: r + 1, c }]) {
          if (b.r >= this.size || b.c >= this.size) continue;
          const a = { r, c };
          if (this.isValidSwap(a, b)) moves.push({ a, b });
        }
      }
    }
    return moves;
  }

  /* Группы совпавших клеток. Соседние совпавшие клетки одного типа дают одну группу (L, T, крест) */
  findGroups() {
    const key = (r, c) => r * this.size + c;
    const matched = new Set();
    for (let r = 0; r < this.size; r++)
      for (let c = 0; c < this.size; c++)
        if (this.matchesAt(r, c)) matched.add(key(r, c));

    const groups = [];
    while (matched.size) {
      const first = matched.values().next().value;
      matched.delete(first);
      const cells = [];
      const queue = [first];
      const type = this.typeAt(Math.floor(first / this.size), first % this.size);
      while (queue.length) {
        const k = queue.pop();
        const r = Math.floor(k / this.size), c = k % this.size;
        cells.push({ r, c });
        for (const [nr, nc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
          if (this.typeAt(nr, nc) === type && matched.delete(key(nr, nc))) queue.push(key(nr, nc));
        }
      }
      groups.push({ type, cells });
    }
    return groups;
  }

  /* Какую особую фишку заслужила группа: { special, dir, at } или null */
  rewardFor({ cells }, preferred) {
    const open = list => list.filter(x => !this.glaze[x.r][x.c]);     // под глазурью место занято
    const has = new Set(cells.map(({ r, c }) => r * this.size + c));
    const run = (r, c, dr, dc) => {
      let n = 1;
      for (const s of [1, -1])
        for (let k = 1; ; k++) {
          const rr = r + dr * k * s, cc = c + dc * k * s;
          if (cc < 0 || cc >= this.size || !has.has(rr * this.size + cc)) break;
          n++;
        }
      return n;
    };
    const info = cells.map(({ r, c }) => ({ r, c, h: run(r, c, 0, 1), v: run(r, c, 1, 0) }));
    const long = Math.max(...info.map(x => Math.max(x.h, x.v)));
    // Новая фишка появляется там, куда игрок сделал ход, а в каскаде — в середине ряда
    const place = list => {
      const free = open(list).length ? open(list) : open(info);
      return free.find(x => preferred.some(p => p.r === x.r && p.c === x.c)) || free[Math.floor(free.length / 2)];
    };
    if (long >= 5) return { special: 'rainbow_lotus', at: place(info.filter(x => Math.max(x.h, x.v) >= 5)) };
    const corners = info.filter(x => x.h >= 3 && x.v >= 3);
    if (corners.length) return { special: 'steamer_bomb', at: place(corners) };
    if (long === 4) {
      const line = info.filter(x => x.h === 4 || x.v === 4);
      return { special: 'wind_arrow', dir: line[0].h === 4 ? 'h' : 'v', at: place(line) };
    }
    return null;
  }

  commonType() {
    const count = {};
    for (const { r, c } of this.allCells()) {
      const type = this.typeAt(r, c);
      if (type) count[type] = (count[type] || 0) + 1;
    }
    return Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  }

  /* Один шаг. action: { swap: [a, b] } после свапа, { tap: клетка }, { booster, cell },
   * { salvo: клетки } — залп особых фишек по очереди, или ничего (каскад).
   * Возвращает null, если убирать нечего */
  resolve(action = {}) {
    const step = { groups: this.findGroups(), removed: [], flourHits: [], glazeHits: [], steamerHits: [], blasts: [], converted: [], created: [] };
    const queue = [];                                  // взрывы, которые ещё предстоит обработать
    const chipped = new Set();                         // глазурь и пароварки, уже задетые в этом шаге

    const blowFlour = (r, c, wave) => {
      if (this.flour[r][c] > 0) step.flourHits.push({ r, c, left: --this.flour[r][c], wave });
    };
    /* Снять слой глазури или пароварки. true — удар пришёлся в препятствие */
    const chip = (r, c, wave) => {
      if (!this.isCell(r, c)) return false;
      const key = r * this.size + c;
      if (chipped.has(key)) return true;
      const [layer, hits] = this.steamer_box[r][c] ? [this.steamer_box, step.steamerHits] : [this.glaze, step.glazeHits];
      if (!layer[r][c]) return false;
      chipped.add(key);
      hits.push({ r, c, left: --layer[r][c], wave });
      return true;
    };
    const hit = (r, c, wave, armed = true) => {        // armed: особая фишка сработает от удара
      if (chip(r, c, wave)) return;
      const piece = this.grid[r]?.[c];
      if (!piece || piece.item) return;
      this.grid[r][c] = null;
      step.removed.push({ piece, r, c, wave });
      blowFlour(r, c, wave);
      if (piece.special && armed) queue.push(this.blastOf(piece, r, c, wave + 1));
    };

    const rewards = step.groups
      .map(g => ({ ...this.rewardFor(g, action.swap || []), cells: g.cells }))
      .filter(x => x.special && x.at);

    if (action.swap) this.startSwap(action.swap, queue, hit, step);
    if (action.tap) {
      const { r, c } = action.tap, piece = this.grid[r][c];
      hit(r, c, 0, false);
      queue.push(this.blastOf(piece, r, c, 0));
    }
    if (action.booster) {
      const { r, c } = action.cell;
      if (action.booster === 'chopsticks') {
        if (this.flour[r][c] && !this.glaze[r][c]) blowFlour(r, c, 0); else hit(r, c, 0);
      }
      if (action.booster === 'rolling_pin') queue.push({ special: 'rolling_pin', r, c, wave: 0, rows: [r], cols: [] });
      if (action.booster === 'firework') queue.push({ special: 'firework', r, c, wave: 0, rows: [], cols: [], radius: 1 });
    }

    if (action.salvo) {
      step.salvo = true;
      action.salvo.forEach(({ r, c }, i) => queue.push({ r, c, wave: i, rows: [], cols: [], arm: this.grid[r][c] }));
    }

    for (const { cells } of step.groups) for (const { r, c } of cells) hit(r, c, 0);
    for (const { cells } of step.groups) for (const { r, c } of cells)
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) chip(r + dr, c + dc, 0);

    while (queue.length) {
      queue.sort((a, b) => a.wave - b.wave);
      const blast = queue.shift(), { r, c, wave } = blast;
      if (blast.arm) {                                 // превращённая фишка могла уже взорваться раньше
        if (this.grid[r][c] !== blast.arm) continue;
        hit(r, c, wave, false);
        Object.assign(blast, this.blastOf(blast.arm, r, c, wave));
      }
      if (blast.color) blast.targets = this.allCells().filter(x => this.typeAt(x.r, x.c) === blast.color);
      step.blasts.push(blast);
      for (const x of this.allCells()) {
        const reached = blast.rows.includes(x.r) || blast.cols.includes(x.c) ||
          (blast.radius && Math.max(Math.abs(x.r - r), Math.abs(x.c - c)) <= blast.radius) ||
          blast.targets?.some(t => t.r === x.r && t.c === x.c);
        if (reached) hit(x.r, x.c, wave);
      }
    }

    // Награды ставим в самом конце, чтобы их не задел взрыв этого же шага
    for (const { special, dir, at, cells } of rewards) {
      const piece = { ...this.piece(null), special, dir };
      this.grid[at.r][at.c] = piece;
      step.created.push({ piece, r: at.r, c: at.c, cells });
    }
    return ['removed', 'flourHits', 'glazeHits', 'steamerHits'].some(k => step[k].length) ? step : null;
  }

  /* Есть ли бустеру что делать в этой клетке: иначе монеты не списываем */
  canUse(booster, { r, c }) {
    if (!this.isCell(r, c)) return false;
    return booster !== 'chopsticks' || Boolean(this.steamer_box[r][c] || this.glaze[r][c] || this.flour[r][c] ||
      (this.grid[r][c] && !this.grid[r][c].item));
  }

  blastOf({ special, dir }, r, c, wave) {
    const blast = { special, r, c, wave, rows: [], cols: [] };
    if (special === 'wind_arrow') blast[dir === 'h' ? 'rows' : 'cols'].push(dir === 'h' ? r : c);
    if (special === 'steamer_bomb') blast.radius = 1;
    if (special === 'rainbow_lotus') blast.color = this.commonType();
    return blast;
  }

  /* Свап с особой фишкой. Клетка b — куда вели палец, там и центр эффекта */
  startSwap([a, b], queue, hit, step) {
    const pa = this.grid[b.r][b.c], pb = this.grid[a.r][a.c];   // фишки уже поменялись местами
    if (!pa.special && !pb.special) return;

    if (!pa.special || !pb.special) {
      const [piece, at, other] = pa.special ? [pa, b, pb] : [pb, a, pa];
      const blast = this.blastOf(piece, at.r, at.c, 0);
      if (piece.special === 'rainbow_lotus') blast.color = other.type || this.commonType();
      hit(at.r, at.c, 0, false);
      queue.push(blast);
      return;
    }

    const kinds = [pa.special, pb.special], count = k => kinds.filter(x => x === k).length;
    const rainbow = count('rainbow_lotus'), bombs = count('steamer_bomb');
    hit(a.r, a.c, 0, false);
    hit(b.r, b.c, 0, false);
    const near = n => [n - 1, n, n + 1];
    const blast = { special: 'combo', r: b.r, c: b.c, wave: 0, rows: [], cols: [] };
    if (rainbow === 2) blast.radius = this.size;                                       // всё поле
    else if (rainbow) {
      const other = kinds.find(k => k !== 'rainbow_lotus'), color = this.commonType();
      const targets = this.allCells().filter(x => this.typeAt(x.r, x.c) === color);
      targets.forEach(({ r, c }, i) => {
        if (this.glaze[r][c]) {                         // под глазурью фишка не превращается, но слой слетает
          queue.push({ r, c, wave: 1 + i, rows: [], cols: [], targets: [{ r, c }] });
          return;
        }
        const piece = this.grid[r][c];                  // type сохраняем: фишка засчитается в цель
        piece.special = other;
        if (other === 'wind_arrow') piece.dir = i % 2 ? 'v' : 'h';
        step.converted.push({ piece, r, c });
        queue.push({ r, c, wave: 1 + i, rows: [], cols: [], arm: piece });
      });
      step.blasts.push({ ...blast, special: 'rainbow_lotus', targets });
      return;
    }
    else if (bombs === 2) blast.radius = 2;                                            // 5×5
    else if (bombs) { blast.rows = near(b.r); blast.cols = near(b.c); }                // крест 3 на 3 линии
    else { blast.rows = [b.r]; blast.cols = [b.c]; }                                   // крест
    queue.push(blast);
  }

  /* Падение и спавн по тактам: за такт каждая фишка сдвигается на одну клетку.
   *   1. Пустую клетку заполняет фишка сверху; дыры '-' она пролетает.
   *   2. Верхняя клетка каждого столбца получает новые фишки, даже если над ней дыра.
   *   3. Если сверху путь закрыт (пароварка, глазурь, дыра '#'), фишка соскальзывает по диагонали.
   * Возвращает перемещения: { piece, isNew, path: [{ r, c, tick }] }, path[0] — откуда фишка начала */
  collapse() {
    const drops = new Map(), n = this.size;
    const top = Array.from({ length: n }, (_, c) => this.holes.findIndex(row => !row[c]));
    const above = (r, c) => { do r--; while (r >= 0 && this.holes[r][c] === 'pass'); return r; };
    /* Дойдёт ли до клетки что-нибудь сверху без диагоналей */
    const fed = (r, c) => {
      for (;;) {
        if (r === top[c]) return true;
        r = above(r, c);
        if (this.holes[r][c] || this.steamer_box[r][c] || this.glaze[r][c]) return false;
        if (this.grid[r][c]) return true;
      }
    };
    for (let tick = 1, moved = true; moved; tick++) {
      moved = false;
      const busy = new Set();                          // кто уже сделал шаг в этом такте
      const move = (piece, from, r, c) => {
        if (from) this.grid[from.r][from.c] = null;
        this.grid[r][c] = piece;
        busy.add(piece);
        if (!drops.has(piece)) drops.set(piece, { piece, isNew: !from, path: [{ ...(from || { r: r - 1, c }), tick: tick - 1 }] });
        drops.get(piece).path.push({ r, c, tick });
        moved = true;
      };
      const ready = (r, c) => this.isCell(r, c) && this.isFree(r, c) && !busy.has(this.grid[r][c]);
      for (let r = n - 1; r >= 0; r--) for (let k = 0; k < n; k++) {
        const c = tick % 2 ? k : n - 1 - k;            // чередуем стороны, чтобы осыпь не кренилась
        if (!this.isCell(r, c) || this.grid[r][c] || this.steamer_box[r][c]) continue;
        if (r === top[c]) { move(this.piece(this.randomType()), null, r, c); continue; }
        const up = above(r, c);
        if (ready(up, c)) { move(this.grid[up][c], { r: up, c }, r, c); continue; }
        if (fed(r, c)) continue;
        const side = [c - 1, c + 1].filter(x => ready(r - 1, x));
        if (side.length) {
          const x = side[side.length > 1 && (tick + r) % 2 ? 1 : 0];
          move(this.grid[r - 1][x], { r: r - 1, c: x }, r, c);
        }
      }
    }
    return [...drops.values()];
  }

  /* Предметы, добравшиеся до выхода, покидают поле: [{ piece, r, c }] */
  collectItems() {
    const out = [];
    for (const { r, c } of this.exits) {
      const piece = this.grid[r][c];
      if (!piece?.item) continue;
      this.grid[r][c] = null;
      out.push({ piece, r, c });
    }
    return out;
  }

  /* Копия для примерки хода */
  clone() {
    const rows = map => map.map(row => row.slice());
    return Object.assign(Object.create(Board.prototype), this, {
      grid: this.grid.map(row => row.map(p => p && { ...p })), flour: rows(this.flour), glaze: rows(this.glaze), steamer_box: rows(this.steamer_box),
    });
  }
  /* Сколько клеток предметам осталось до выхода, в сумме */
  itemsWay() {
    let way = 0;
    for (const { r, c } of this.allCells()) if (this.grid[r][c]?.item) for (let y = r; !this.isExit(y, c); y++) way++;
    return way;
  }
  /* Ход для подсказки: прежде всего помогает целям, при равенстве создаёт особую фишку */
  bestMove(goals) {
    const PRIZE = { rainbow_lotus: 5, steamer_bomb: 3.5, wind_arrow: 3 };
    let best = null, top = -1;
    for (const move of this.findMoves()) {
      const trial = this.clone();
      trial.swap(move.a, move.b);
      const step = trial.resolve({ swap: [move.a, move.b] });
      if (!step) continue;
      let score = this.rng() * .5 + step.created.reduce((sum, x) => sum + PRIZE[x.piece.special], 0);
      for (const { type, left } of goals) {
        if (!left) continue;
        if (type in LAYER_GOALS) score += 3 * step[LAYER_GOALS[type]].length;
        else if (type === 'drop_item') { trial.collapse(); score += 2.5 * (this.itemsWay() - trial.itemsWay()); }
        else score += 2 * Math.min(left, step.removed.filter(x => x.piece.type === type).length);
      }
      if (score > top) { top = score; best = move; }
    }
    return best;
  }

  /* Перемешать до доски без совпадений, но с ходом. Глазурь и предметы остаются на местах */
  shuffle() {
    const cells = this.allCells().filter(({ r, c }) => this.isFree(r, c) && !this.grid[r][c].item);
    const pieces = cells.map(({ r, c }) => this.grid[r][c]);
    const good = () => !this.findGroups().length && this.findMoves().length;
    for (let attempt = 0; attempt < 300; attempt++) {
      for (let i = pieces.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
      }
      cells.forEach(({ r, c }, i) => { this.grid[r][c] = pieces[i]; });
      if (good()) return;
    }
    // Набор фишек оказался безнадёжным: раздаём обычным фишкам новые типы
    for (let attempt = 0; attempt < 2000; attempt++) {
      pieces.forEach(p => { if (!p.special) p.type = this.randomType(); });
      if (good()) return;
    }
    // Свободных клеток почти нет: дарим особую фишку, она ходит всегда
    const spot = cells.find(({ r, c }) => this.isFree(r, c + 1) || this.isFree(r, c - 1) || this.isFree(r + 1, c) || this.isFree(r - 1, c));
    if (spot) Object.assign(this.grid[spot.r][spot.c], { type: null, special: 'steamer_bomb' });
  }
}

/* ---------- Цели уровня ----------
 * Цели-препятствия считаются по клеткам, полностью очищенным от всех слоёв */
const LAYER_GOALS = { flour: 'flourHits', glaze: 'glazeHits', steamer_box: 'steamerHits' };

function createGoals(level, board) {
  return level.goals.map(({ type, count }) => ({
    type,
    left: type in LAYER_GOALS ? board[type].flat().filter(Boolean).length
      : type === 'drop_item' ? level.drop.cells.length : count,
  }));
}

function applyToGoals(goals, step) {
  for (const goal of goals) {
    const got = goal.type in LAYER_GOALS
      ? step[LAYER_GOALS[goal.type]].filter(h => h.left === 0).length
      : step.removed.filter(x => x.piece.type === goal.type).length;
    goal.left = Math.max(0, goal.left - got);
  }
}

function applyItems(goals, items) {
  for (const goal of goals) if (goal.type === 'drop_item') goal.left = Math.max(0, goal.left - items.length);
}

const goalsDone = goals => goals.every(g => g.left === 0);
