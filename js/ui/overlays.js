'use strict';
/* Модальные окна и диалоги */
const Modal = {
  onAction: null,
  dismissable: false,

  /* actions: { имя: функция }. Кнопки в html ссылаются на них через data-act="имя" */
  open(html, actions = {}, { dismissable = true, kind = '' } = {}) {
    const root = $('#modal');
    this.dismissable = dismissable;
    this.onAction = actions;
    root.className = kind;
    root.innerHTML = `<div class="card" role="dialog" aria-modal="true" tabindex="-1">${html}${
      dismissable ? '<button class="close" data-act="close" aria-label="Закрыть">×</button>' : ''}</div>`;
    root.hidden = false;
    $('.card', root).focus({ preventScroll: true });
  },
  close() {
    $('#modal').hidden = true;
    this.onAction = null;
  },
  init() {
    const root = $('#modal');
    root.addEventListener('click', e => {
      if (e.target === root && this.dismissable) return this.dismiss();
      const button = e.target.closest('[data-act]');
      if (!button || button.disabled) return;
      Sound.tap();
      if (button.dataset.act === 'close') this.dismiss();
      else this.onAction?.[button.dataset.act]?.(button);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !root.hidden && this.dismissable) this.dismiss();
    });
  },
  dismiss() {
    const after = this.onAction?.close;
    this.close();
    after?.();
  },
};

const Dialogue = {
  NAMES: { bao: 'Бао', yue: 'Юэ', ...Object.fromEntries(GUESTS.map(g => [g.id, g.name])) },
  portrait: (who, mood) => ASSETS.guests[who]?.[mood || 'calm'] || ASSETS.characters[who][mood],
  finish: null,

  /* Показать сцену один раз за всё прохождение. Promise завершается, когда игрок её закрыл */
  playOnce(key) {
    if (!DIALOGUES[key] || Save.data.seenDialogues.includes(key)) return Promise.resolve();
    return this.play(DIALOGUES[key]).then(() =>
      Save.commit({ seenDialogues: [...Save.data.seenDialogues, key] }));
  },
  /* go — подпись последней кнопки, stay — второй выход вместо неё: тогда Promise вернёт 'stay' */
  play(lines, { go = 'Понятно', stay = '' } = {}) {
    return new Promise(resolve => {
      this.go = go;
      this.stay = stay;
      this.lines = lines;
      this.index = 0;
      this.finish = how => {
        this.finish = null;
        $('#dialogue').hidden = true;
        BakeryFx.speaking = '';
        resolve(how);
      };
      $('#dialogue').hidden = false;
      this.show();
    });
  },
  show() {
    const { who, mood, text } = this.lines[this.index];
    const root = $('#dialogue');
    root.dataset.who = who;
    root.classList.toggle('guest', who in ASSETS.guests);
    $('.speaker', root).style.backgroundColor = GUESTS.find(g => g.id === who)?.color || '';
    root.classList.toggle('compact', App.current === 'match');   // на поле — низкая плашка под мукой
    BakeryFx.speaking = who in ASSETS.guests ? 'guest' : who;    // двойник на террасе тает
    const line = this.lines[this.index];
    showPose(ASSETS.guests[who] || ASSETS.characters[who], this.portrait(who, mood),
      ref => { $('.portrait', root).innerHTML = img(ref, '', this.NAMES[who]); }, () => !this.finish || this.lines[this.index] !== line);
    $('.speaker', root).textContent = this.NAMES[who];
    $('.line', root).textContent = text;
    const last = this.index === this.lines.length - 1;
    $('.skip', root).hidden = this.lines.length < 2 && !this.stay;     // одну реплику пропускать незачем
    $('.skip', root).textContent = last && this.stay || 'Пропустить';
    $('.next', root).textContent = last ? this.go : 'Далее';
    animate($('.portrait img', root), [
      { transform: 'translateY(24px) scale(.94,1.04)', opacity: 0 },
      { transform: 'translateY(0) scale(1.04,.96)', opacity: 1, offset: 0.7 },
      { transform: 'none' },
    ], { duration: 280, easing: 'ease-out' });
  },
  next() {
    if (!this.finish) return;
    Sound.tap();
    if (++this.index < this.lines.length) this.show();
    else this.finish();
  },
  init() {
    $('#dialogue').addEventListener('click', e => {
      if (e.target.closest('.skip')) { Sound.tap(); this.finish?.('stay'); }
      else this.next();
    });
  },
};
