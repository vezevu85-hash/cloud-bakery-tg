'use strict';
/* Общие помощники интерфейса: DOM, спрайты, анимации, звук, вибрация */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const wait = ms => new Promise(r => setTimeout(r, ms));
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

function el(tag, className = '', html = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html) node.innerHTML = html;
  return node;
}

/* Ссылка из ASSETS → адрес. 'svg:имя' превращается в data URI (с кешем), остальное — путь к файлу */
const spriteCache = new Map();
const broken = new Set();                       // файлы, которые не загрузились: сразу берём заглушку
const moved = new Map();                        // файлы, которые загрузились со второй попытки: их новый адрес
function spriteUrl(ref) {
  if (typeof ref === 'object') return broken.has(ref.src) ? spriteUrl(ref.fallback) : moved.get(ref.src) || ref.src;
  if (ref.startsWith('tex:') && !spriteCache.has(ref)) spriteCache.set(ref, (ref === 'tex:puff' ? Tex.puff() : Tex.flour(Number(ref.slice(-1)))).toDataURL());
  if (!ref.startsWith('svg:') && !ref.startsWith('tex:')) return ref;
  if (!spriteCache.has(ref)) {
    spriteCache.set(ref, 'data:image/svg+xml,' + encodeURIComponent(PLACEHOLDERS[ref.slice(4)]));
  }
  return spriteCache.get(ref);
}
const img = (ref, className = '', alt = '') =>
  `<img src="${spriteUrl(ref)}" ${ref.fallback ? `data-src="${ref.src}" data-fallback="${ref.fallback}"` : ''} class="${className}" alt="${alt}" decoding="sync" draggable="false">`;

/* Блюдо на тарелке: одна раскладка для окон, облачка заказа, Книги гостей и летящей тарелки.
   Единица — ширина тарелки. bounds — где на картинке 256×256 сам предмет, foot — ширина его опоры */
const Dish = {
  HEIGHT: .58, PLATE: [.5, .375, 1, .4],
  bounds: { bao: [6, 25, 250, 231, .86], lantern: [48, 6, 207, 250, .5], lotus: [7, 24, 250, 231, .7], mandarin: [13, 6, 242, 250, .62], tea: [6, 38, 250, 218, .6] },
  layout(tiles) {
    const n = tiles.length, [maxW, maxH, lap] = [[.52, .42, 0], [.385, .405, .015], [.3, .34, .04]][n - 1];
    const food = tiles.map(type => {
      const [l, t, r, b, foot] = this.bounds[type], k = Math.min(maxW / (r - l), maxH / (b - t));
      return { type, k, w: (r - l) * k, l, b, foot };
    });
    let x = .5 - (food.reduce((sum, f) => sum + f.w, 0) - lap * (n - 1)) / 2;
    food.forEach((f, i) => {
      const back = n === 3 && i === 1, base = n === 1 ? .43 : back ? .355 : .425;       // средний из трёх стоит в глубине
      Object.assign(f, { back, base, mid: x + f.w / 2, x: x - f.l * f.k, y: base - f.b * f.k, size: 256 * f.k, shade: f.w * f.foot * 1.25 });
      x += f.w - lap;
    });
    return food.sort((a, b) => b.back - a.back);
  },
};
const dishHtml = tiles => {
  const box = (x, y, w, h) => `left:${(x * 100).toFixed(1)}%;top:${(y / Dish.HEIGHT * 100).toFixed(1)}%;width:${(w * 100).toFixed(1)}%;height:${(h / Dish.HEIGHT * 100).toFixed(1)}%`;
  const [px, py, pw, ph] = Dish.PLATE, food = Dish.layout(tiles);
  return `<span class="dish" aria-hidden="true">${img(ASSETS.ui.plate, 'plate').replace('<img', `<img style="${box(px - pw / 2, py - ph / 2, pw, ph)}"`)}${
    food.map(f => `<i style="${box(f.mid - f.shade / 2, f.base - .042, f.shade, .064)}"></i>`).join('')}<span class="food">${
    food.map(f => img(ASSETS.tiles[f.type]).replace('<img', `<img style="${box(f.x, f.y, f.size, f.size)}"`)).join('')}</span></span>`;
};
/* Метка сложного уровня: на кнопке пекарни и в шапке поля */
const tierHtml = level => TIERS[level.tier] ? `<em class="tier">${icon('flame')}${TIERS[level.tier]}</em>` : '';
const heartsHtml = (n, total) => `<span class="hearts" role="img" aria-label="Дружба ${n} из ${total}">${
  Array.from({ length: total }, (_, i) => icon(i < n ? 'heart' : 'heartEmpty')).join('')}</span>`;

/* Ошибка загрузки любой картинки: подставляем SVG-заглушку */
document.addEventListener('error', e => {
  const { fallback, src } = e.target.dataset || {};
  if (e.target.tagName !== 'IMG' || !fallback) return;
  broken.add(src);
  delete e.target.dataset.fallback;
  e.target.classList.add('is-fallback');
  e.target.src = spriteUrl(fallback);
}, true);

const icon = name => img(ASSETS.ui[name], 'icon');

/* Web Animations с безопасным ожиданием: отмена анимации не роняет игровой цикл */
function animate(node, frames, options) {
  return node.animate(frames, { fill: 'none', ...options }).finished.catch(() => {});
}

/* ---------- Звук: короткие синтезированные ноты, без файлов ----------
 * iOS усыпляет звук после звонка, блокировки или сворачивания (suspended или interrupted) и будит его
 * только из касания. Поэтому просыпаемся из любого состояния на каждом касании и при возврате в игру,
 * а если контекст не ожил, следующее касание создаёт новый */
const Sound = {
  ctx: null, out: null, stuck: false,
  init() {
    for (const type of ['pointerup', 'click', 'keydown']) document.addEventListener(type, () => this.wake(true), true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });
    addEventListener('pageshow', () => this.wake());
  },
  /* touch — вызов из касания: только в нём iOS разрешает создать или разбудить звук */
  wake(touch = false) {
    if (!Save.data?.sound) return Promise.resolve();
    try {
      if (touch && (this.stuck || !this.ctx || this.ctx.state === 'closed')) {
        const old = this.ctx;
        this.stuck = false;
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.out = this.ctx.createDynamicsCompressor();                 // салют из многих взрывов не хрипит
        this.out.connect(this.ctx.destination);
        if (old && old.state !== 'closed') old.close().catch(() => {});
      }
      const { ctx } = this;
      if (!ctx || ctx.state === 'running') return Promise.resolve();
      if (touch) setTimeout(() => { if (this.ctx === ctx && ctx.state !== 'running' && !document.hidden) this.stuck = true; }, 600);
      return Promise.resolve(ctx.resume()).catch(() => {});
    } catch (e) { return Promise.resolve(); }                           // без звука игра полноценна
  },
  tone(freq, at = 0, length = 0.14, type = 'sine', volume = 0.12) {
    if (!Save.data.sound || document.hidden) return;
    if (this.ctx?.state === 'running') return this.play(freq, at, length, type, volume);
    // Спящий звук копил бы ноты и выдал их разом: играем, только если он проснулся сразу
    const asked = performance.now();
    this.wake().then(() => { if (this.ctx?.state === 'running' && performance.now() - asked < 200) this.play(freq, at, length, type, volume); });
  },
  play(freq, at, length, type, volume) {
    try {
      const t = this.ctx.currentTime + at;
      const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(gain).connect(this.out);
      osc.start(t);
      osc.stop(t + length);
    } catch (e) { /* без звука игра полноценна */ }
  },
  tap()    { this.tone(520, 0, 0.07, 'triangle', 0.07); },
  bad()    { this.tone(210, 0, 0.12, 'triangle'); this.tone(170, 0.09, 0.14, 'triangle'); },
  /* Пентатоника от до второй октавы: чем выше комбо, тем выше нота. Растёт до ×13, дальше ухо уже не различает */
  note(i) { return 523.25 * 2 ** (Math.floor(i / 5) + [0, 2, 4, 7, 9][i % 5] / 12); },
  match(combo) {
    const i = Math.min(combo - 1, 12), soft = i > 6 ? .08 : .12;
    this.tone(this.note(i), 0, .14, 'sine', soft); this.tone(this.note(i + 2), .06, .14, 'sine', soft);
    if (combo > 3) this.tone(this.note(i + 4), .12, .2, 'sine', soft * .7);
  },
  land(n)   { this.tone(150 + Math.random() * 25, 0, .06, 'triangle', Math.min(.035 + n * .008, .08)); },      // мягкий стук
  shuffle() { [392, 330, 440, 370, 494, 587].forEach((f, i) => this.tone(f, i * .065, .1, 'triangle', .045)); },
  goal()    { [784, 1047, 1319].forEach((f, i) => this.tone(f, i * .07, .24, 'sine', .1)); },
  near()    { [523, 494, 587].forEach((f, i) => this.tone(f, i * .16, .3, 'triangle', .1)); },
  whoosh() { [880, 1175, 1568].forEach((f, i) => this.tone(f, i * 0.04, 0.16, 'sine', 0.08)); },
  boom()   { this.tone(110, 0, 0.32, 'triangle', 0.3); this.tone(62, 0.02, 0.42, 'sine', 0.3); },
  magic()  { [784, 988, 1175, 1568, 1976].forEach((f, i) => this.tone(f, i * 0.06, 0.26, 'sine', 0.09)); },
  crack(type) {
    if (type === 'glaze') [1760, 2349, 2093].forEach((f, i) => this.tone(f, i * 0.035, 0.09, 'triangle', 0.07));
    else { this.tone(180, 0, 0.09, 'square', 0.07); this.tone(120, 0.05, 0.14, 'triangle', 0.18); }
  },
  pop()    { this.tone(1200, 0, 0.05, 'sine', 0.05); },
  win()    { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.12, 0.3, 'triangle')); },
  lose()   { [392, 330, 262].forEach((f, i) => this.tone(f, i * 0.17, 0.3, 'triangle')); },
  serve()  { [440, 554, 659, 880, 1109].forEach((f, i) => this.tone(f, i * 0.08, 0.32)); },
};

/* ---------- Telegram Mini App: вне Telegram все вызовы ничего не делают ---------- */
const Telegram_ = {
  get app() { return window.Telegram?.WebApp; },
  init() {
    // SDK грузится только внутри Telegram: клиент передаёт tgWebAppData в адресе
    document.addEventListener('click', e => { if (e.target.closest('button:not(:disabled)')) this.haptic('light'); }, true);
    if (!/tgWebApp/.test(location.hash + location.search)) return Cloud.done();
    const script = el('script');
    script.src = 'https://telegram.org/js/telegram-web-app.js';
    script.onerror = () => Cloud.done();
    script.onload = () => {
      const app = this.app;
      if (!app) return Cloud.done();
      Cloud.start(app);
      app.onEvent?.('activated', () => Sound.wake());                  // Bot API 8.0: игру развернули
      app.onEvent?.('deactivated', () => Cloud.flush());
      app.ready();
      app.expand();
      for (const event of ['safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged', 'fullscreenFailed']) app.onEvent?.(event, () => this.insets());
      // Bot API 8.0: на телефоне убираем шапку Telegram целиком. На компьютере окно остаётся окном
      if (app.isVersionAtLeast('8.0') && /^(ios|android)/.test(app.platform) && app.requestFullscreen && !app.isFullscreen) {
        try { app.requestFullscreen(); } catch (e) { /* клиент отказал: остаёмся развёрнутыми */ }
      }
      this.insets();
      if (app.isVersionAtLeast('6.1')) { app.setHeaderColor('#5bb5ea'); app.setBackgroundColor('#5bb5ea'); }
      if (app.isVersionAtLeast('7.7')) app.disableVerticalSwipes();   // свайп по полю не закроет игру
    };
    document.head.append(script);
  },
  /* Отступы от «чёлки» и от кнопок Telegram «Закрыть» и «⋯». Интерфейс сдвигается, холст остаётся во весь экран */
  insets() {
    const { safeAreaInset: safe = {}, contentSafeAreaInset: content = {}, isFullscreen } = this.app, root = document.documentElement.style;
    root.setProperty('--safe-top', (safe.top || 0) + 'px');
    root.setProperty('--safe-bottom', (safe.bottom || 0) + 'px');
    // Кнопки Telegram лежат поверх игры, даже если клиент ещё не прислал их высоту
    root.setProperty('--content-top', (content.top || (isFullscreen ? 46 : 0)) + 'px');
    document.documentElement.classList.toggle('full', !!isFullscreen);
    root.setProperty('--content-bottom', (content.bottom || 0) + 'px');
    if (Gfx.canvas) Stage.resize();                               // поле сдвинулось: холст и касания узнают новые координаты
  },
  /* light | medium | heavy | rigid — удары, success | error | warning — уведомления.
   * Залп сливается в одну вибрацию: в пределах 45 мс проходит только более сильная */
  RANK: { light: 1, rigid: 2, medium: 3, heavy: 4, warning: 5, error: 5, success: 6 }, last: 0, rank: 0,
  haptic(kind) {
    const app = this.app, now = performance.now();
    if (!app?.isVersionAtLeast?.('6.1') || !app.HapticFeedback || (now - this.last < 45 && this.RANK[kind] <= this.rank)) return;
    this.last = now; this.rank = this.RANK[kind];
    if (this.rank > 4) app.HapticFeedback.notificationOccurred(kind);
    else app.HapticFeedback.impactOccurred(kind);
  },
};
