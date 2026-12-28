'use strict';
/* Сохранение прогресса. Живёт в трёх местах:
 *   localStorage KEY      — основная запись;
 *   localStorage BACKUP   — последняя запись, которая успешно прочиталась;
 *   Telegram CloudStorage — копия в облаке (см. Cloud), переживает смену телефона и очистку данных.
 * Всё прочитанное проходит через clean(): битое поле заменяется значением по умолчанию, а не роняет игру.
 * Если localStorage недоступен, игра работает без него. */
const Save = {
  KEY: 'cloud-bakery-save-v1',
  BACKUP: 'cloud-bakery-save-v1-backup',
  BROKEN: 'cloud-bakery-save-v1-broken',      // нечитаемая запись: не затираем её, а откладываем сюда
  VERSION: 3,
  defaults: () => ({
    version: 3,
    level: 1,            // текущий непройденный уровень
    served: 0,           // сколько заказов подано; из этого числа выводятся гость, заказ и сердечки
    serving: false,      // уровень пройден, но блюдо ещё не подано (сцена на террасе не досмотрена)
    coins: 0,
    gifts: Object.fromEntries(BOOSTERS.map(b => [b.id, 1])),   // бесплатные бустеры: тратятся раньше монет
    streak: 0,           // «Жар печи»: победы подряд, см. rewards.js
    risk: false,         // открыто окно поражения, серия под угрозой
    daily: { day: 0, last: '' },       // «Подарок от Бао»: следующая ячейка 0…6 и дата последнего получения
    notice: null,        // { coins } — разовое сообщение после обновления со старой версии
    seenDialogues: [],
    sound: true,
    quality: 'auto',     // чёткость холста: auto | high | normal
    showFps: false,      // отладочный счётчик кадров, включается в настройках
    owned: [],           // купленные украшения (id из SHOP)
    worn: [],            // какие из них сейчас включены
    epoch: 0,            // сколько раз игру начинали заново: сброс новее любого прежнего прогресса
    rev: 0,              // номер записи
  }),
  data: null,

  /* Привести прочитанное к правильным типам. Незнакомые поля из более новой версии не трогаем */
  clean(raw) {
    const base = this.defaults(), out = { ...raw };
    const whole = (v, low, high) => typeof v !== 'boolean' && v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.min(high, Math.max(low, Math.floor(Number(v)))) : null;
    const names = v => Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string'))] : [];
    out.version = Math.max(this.VERSION, whole(raw.version, 0, 999) ?? 0);
    for (const [name, low, high] of [['served', 0, 99999], ['coins', 0, 9999999], ['streak', 0, 99999], ['epoch', 0, 1e9], ['rev', 0, 1e12]]) out[name] = whole(raw[name], low, high) ?? base[name];
    for (const name of ['serving', 'risk', 'sound', 'showFps']) out[name] = typeof raw[name] === 'boolean' ? raw[name] : base[name];
    // Уровень и число заказов идут рядом: если одно потерялось, восстанавливаем по другому
    const level = whole(raw.level, 1, 99999);
    out.level = level ?? out.served + 1 + out.serving;
    if (whole(raw.served, 0, 99999) === null && level) out.served = Math.max(0, level - 1 - out.serving);
    for (const name of ['seenDialogues', 'owned', 'worn']) out[name] = names(raw[name]);
    out.worn = out.worn.filter(id => out.owned.includes(id));
    out.gifts = Object.fromEntries(BOOSTERS.map(b => [b.id, whole(raw.gifts?.[b.id], 0, 99) ?? 1]));
    const { day, last } = raw.daily && typeof raw.daily === 'object' ? raw.daily : {};
    out.daily = { day: whole(day, 0, DAILY_GIFTS.length - 1) ?? 0, last: /^\d{4}-\d\d-\d\d$/.test(last) ? last : '' };
    out.quality = ['auto', 'high', 'normal'].includes(raw.quality) ? raw.quality : base.quality;
    out.notice = raw.notice && typeof raw.notice === 'object' ? { coins: whole(raw.notice.coins, 0, 9999999) ?? 0 } : null;
    delete out.meter;                                // в v5.2 счётчик был включён у всех, теперь он спрятан
    return out;
  },
  /* Текст записи → данные. null, если это вообще не сохранение */
  parse(text) {
    try {
      const raw = JSON.parse(text);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      if (Number(raw.version) >= this.VERSION || 'served' in raw) return this.clean(raw);
      return 'level' in raw || 'coins' in raw ? this.clean(this.migrate(raw)) : null;
    } catch (e) { return null; }
  },
  read(name) { try { return localStorage.getItem(name); } catch (e) { return null; } },
  write(name, text) {
    try { localStorage.setItem(name, text); return true; }
    catch (e) { console.warn('Сохранение не записано', e); return false; }
  },

  load() {
    const text = this.read(this.KEY), main = text && this.parse(text);
    if (text && !main) {
      console.warn('Сохранение повреждено, берём копию');
      this.write(this.BROKEN, text);
    }
    if (main) this.write(this.BACKUP, text);
    const saved = main || this.parse(this.read(this.BACKUP));
    this.data = saved || this.defaults();
    if (saved) this.write(this.KEY, JSON.stringify(saved));
  },
  /* Версии 1–2 (ремонт за звёзды) → 3 (гости). Номер уровня, монеты, обучение и звук остаются,
   * звёзды меняются на монеты, ремонт больше не нужен, а знакомство с гостями начинается с начала */
  migrate(old) {
    const bonus = (Number(old.stars) || 0) * BALANCE.coinsPerOldStar;
    return {
      served: 0,
      level: Number(old.level) || 1,
      coins: (Number(old.coins) || 0) + bonus,
      seenDialogues: (Array.isArray(old.seenDialogues) ? old.seenDialogues : []).filter(key => typeof key === 'string' && key.startsWith('level_')),
      sound: old.sound !== false,
      notice: { coins: bonus },
    };
  },
  /* now — важная запись: сразу обновить копию и облако */
  commit(patch = {}, now = false) {
    Object.assign(this.data, patch, { rev: this.data.rev + 1 });
    const text = JSON.stringify(this.data);
    this.write(this.KEY, text);
    if (now) this.write(this.BACKUP, text);
    Cloud.push(now);
  },
  reset() {
    const { sound, quality, showFps, epoch, daily } = this.data;       // сброс не даёт второй подарок за день
    this.commit({ ...this.defaults(), sound, quality, showFps, daily, epoch: epoch + 1, rev: this.data.rev }, true);
  },
  /* Какая из записей свежее: сначала сбросы, потом заказы и уровень, потом номер записи */
  ahead(a, b) {
    for (const f of [x => x.epoch, x => x.served, x => Number(x.serving), x => x.level, x => x.rev]) if (f(a) !== f(b)) return f(a) > f(b);
    return false;
  },
  get fresh() { return !this.data.epoch && !this.data.served && !this.data.serving && this.data.level === 1; },
};

/* ---------- Копия в Telegram CloudStorage (Bot API 6.9). Вне Telegram ничего не делает ---------- */
const Cloud = {
  KEY: 'save', LIMIT: 4096,
  store: null, found: null, timer: 0, busy: false, again: false,
  /* Обещание выполнится, когда облако прочитано или стало ясно, что его нет */
  ready: null, done: null,

  start(app) {
    if (!app?.isVersionAtLeast?.('6.9') || !app.CloudStorage?.getItem) return this.done();
    this.store = app.CloudStorage;
    this.sync();
  },
  /* Прочитать облако и записать туда своё, только если оно свежее. Поэтому новый телефон не сотрёт
   * старый прогресс, а забытый на планшете сеанс — новый. Не прочиталось — не пишем вслепую */
  sync() {
    clearTimeout(this.timer);
    this.timer = 0;
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    const finish = error => {
      if (error) console.warn('Облако недоступно', error);
      this.busy = false;
      this.done();
      if (this.again) { this.again = false; this.sync(); }
    };
    try {
      this.store.getItem(this.KEY, (error, text) => {
        if (error) return finish(error);
        const found = text ? Save.parse(text) : null;
        this.found = found && Save.ahead(found, Save.data) ? found : null;       // его заберёт adopt()
        const mine = JSON.stringify(Save.data);
        if (this.found || found && !Save.ahead(Save.data, found)) return finish();
        if (mine.length > this.LIMIT) return finish('запись не помещается');
        try { this.store.setItem(this.KEY, mine, finish); } catch (e) { finish(e); }
      });
    } catch (e) { finish(e); }
  },
  /* Взять облачную запись, если она свежее. Вызывается только между заказами, не посреди игры */
  adopt() {
    const { found } = this;
    this.found = null;
    if (!found || !Save.ahead(found, Save.data)) return false;
    Save.data = found;
    Save.write(Save.KEY, JSON.stringify(found));
    return true;
  },
  push(now) {
    if (!this.store) return;
    if (now) return this.sync();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), 1200);
  },
  /* Игру сворачивают: дописываем отложенное сейчас */
  flush() { if (this.timer) this.sync(); },
};
Cloud.ready = new Promise(resolve => { Cloud.done = resolve; });
document.addEventListener('visibilitychange', () => { if (document.hidden) Cloud.flush(); });
addEventListener('pagehide', () => Cloud.flush());
