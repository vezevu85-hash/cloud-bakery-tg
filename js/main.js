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
    $('#scenery').hidden = name !== 'match';
    this.screens[name].enter();
  },
};

Save.load();
Quality.apply();
Telegram_.init();
$('#btn-settings').innerHTML = icon('gear');
$('#btn-pause').innerHTML = icon('pause');
$('#btn-book .pic').innerHTML = icon('book');
Modal.init();
Dialogue.init();
Fx.init();
BoardSkin.init();
Bakery.init();
Match.init();
App.show('bakery');
setTimeout(preload, 250);      // остальной арт — когда терраса уже на экране
