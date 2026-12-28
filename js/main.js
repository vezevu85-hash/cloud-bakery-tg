'use strict';
/* Точка входа: загрузка сохранения и переключение экранов */
const App = {
  screens: { bakery: Bakery, match: Match },
  current: null,

  show(name) {
    this.screens[this.current]?.leave?.();
    this.screens[this.current]?.hide?.();
    this.current = name;
    for (const id of Object.keys(this.screens)) $('#' + id).hidden = id !== name;
    this.screens[name].enter();
  },
};

/* Порядок запуска: экран загрузки уже виден → картинки первого экрана → фон запечён → занавес открывается.
 * Диалог и гость появляются только на готовой сцене, остальной арт догружается после */
(async () => {
  Telegram_.init();
  Save.load();
  await window.cssReady;
  Stage.init();
  Spr.init();
  Meter.apply();
  $('#btn-settings').innerHTML = icon('gear');
  $('#btn-pause').innerHTML = icon('pause');
  $('#btn-book .pic').innerHTML = icon('book');
  Modal.init();
  Dialogue.init();
  Fx.init();
  BoardSkin.init();
  Bakery.init();
  Match.init();
  window.booted = true;
  await Splash.hold(Bakery.firstArt(), 'Разжигаем печь…');
  await BakeryFx.whenBaked();
  Bakery.curtain();
  await Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), wait(400)]);   // первый кадр сцены уже на экране
  Splash.hide();
  await wait(280);
  App.show('bakery');
  Loader.later(Bakery.laterArt());
  document.fonts.load("700 40px 'Balsamiq Sans'", 'Вкусно 0+×').catch(() => {}).then(() => Spr.prepare());
})();
