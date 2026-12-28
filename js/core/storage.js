'use strict';
/* Сохранение прогресса. Если localStorage недоступен, игра работает без сохранения. */
const Save = {
  KEY: 'cloud-bakery-save-v1',
  VERSION: 3,
  defaults: () => ({
    version: 3,
    level: 1,            // текущий непройденный уровень
    served: 0,           // сколько заказов подано; из этого числа выводятся гость, заказ и сердечки
    serving: false,      // уровень пройден, но блюдо ещё не подано (сцена на террасе не досмотрена)
    coins: 0,
    notice: null,        // { coins } — разовое сообщение после обновления со старой версии
    seenDialogues: [],
    sound: true,
    quality: 'auto',     // чёткость холста: auto | high | normal
    showFps: false,      // отладочный счётчик кадров, включается в настройках
    owned: [],           // купленные украшения (id из SHOP)
    worn: [],            // какие из них сейчас включены
  }),
  data: null,

  load() {
    this.data = this.defaults();
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      if (!saved) return;
      delete saved.meter;                              // в v5.2 счётчик был включён у всех, теперь он спрятан
      if (saved.version === this.VERSION) Object.assign(this.data, saved);
      else this.commit(this.migrate(saved));
    } catch (e) { console.warn('Сохранение не прочитано', e); }
  },
  /* Версии 1–2 (ремонт за звёзды) → 3 (гости). Номер уровня, монеты, обучение и звук остаются,
   * звёзды меняются на монеты, ремонт больше не нужен, а знакомство с гостями начинается с начала */
  migrate(old) {
    const bonus = (Number(old.stars) || 0) * BALANCE.coinsPerOldStar;
    return {
      level: Number(old.level) || 1,
      coins: (Number(old.coins) || 0) + bonus,
      seenDialogues: (old.seenDialogues || []).filter(key => key.startsWith('level_')),
      sound: old.sound !== false,
      notice: { coins: bonus },
    };
  },
  commit(patch = {}) {
    Object.assign(this.data, patch);
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); }
    catch (e) { console.warn('Сохранение не записано', e); }
  },
  reset() { this.commit({ ...this.defaults(), sound: this.data.sound, quality: this.data.quality, showFps: this.data.showFps }); },
};
