'use strict';
/* Экран 1 «Пекарня»: терраса, гости, подача блюд и Книга гостей */
const Bakery = {
  visit: 0,            // растёт при уходе с экрана и обрывает незаконченные сцены

  init() {
    const pct = (v, total) => (v / total * 100).toFixed(3) + '%';
    const place = o => `left:${pct(o.x, SCENE.width)};top:${pct(o.y, SCENE.height)};` +
      `width:${pct(o.width, SCENE.width)};aspect-ratio:${o.ratio};z-index:${o.z}`;
    // Ночью свет идёт из двери пагоды, поэтому тени расходятся от неё в стороны
    const lit = o => `;--away:${((o.x + o.width / 2 - SCENE.width / 2) / 4.2).toFixed(0)}%`;
    const slot = o => `<div class="slot" data-id="${o.id}" style="${place(o)}${lit(o)}" aria-hidden="true">${
      o.id === 'lanterns' ? `<div class="object">${BakeryFx.lampsHtml()}</div>` : ''}</div>`;

    $('#stage').innerHTML = `<div class="layer sky" aria-hidden="true"><canvas></canvas></div>
      <canvas id="fx-back" aria-hidden="true"></canvas>
      <div class="layer pagoda"><canvas aria-hidden="true"></canvas>${slot(SCENE_OBJECTS.find(o => o.id === 'lanterns'))}</div>
      <div class="layer terrace"><canvas aria-hidden="true"></canvas>${SCENE_OBJECTS.filter(o => o.id !== 'lanterns').map(slot).join('')}${
        SCENE_CHARACTERS.map(c => `<button class="actor" data-who="${c.id}" style="${place(c)}${lit(c)}" aria-label="${Dialogue.NAMES[c.id] || 'Гость'}"></button>`).join('')}</div>
      <canvas id="fx-light" aria-hidden="true"></canvas><canvas id="fx-canvas" aria-hidden="true"></canvas>`;
    BakeryFx.init();
    BakeryFx.lamps = BakeryFx.hangLamps();
    this.dress();

    $('#stage').addEventListener('click', e => {
      const slot = e.target.closest('.slot'), actor = e.target.closest('.actor');
      if (slot) this.poke(SCENE_OBJECTS.find(o => o.id === slot.dataset.id), slot);
      if (actor) { Sound.tap(); this.chat(actor.dataset.who); }
    });
    $('#order').addEventListener('click', () => this.cook());
    $('#btn-play').addEventListener('click', () => this.cook());
    $('#btn-book').addEventListener('click', () => { Sound.tap(); this.openBook(); });
    $('#btn-settings').addEventListener('click', () => { Sound.tap(); this.openSettings(); });
  },

  /* Без чего нельзя поднимать занавес: сцена и только те позы, что видны первыми */
  firstArt() {
    const { characters: { bao, yue }, guests, meta, scene, tiles } = ASSETS, { serving, notice, served } = Save.data, order = this.order(), guest = guests[order.guest.id];
    return [scene.sky, scene.pagoda, scene.cloud, ...Object.values(meta), bao.happy, served >= ORDERS.length ? yue.happy : yue.smug, guest.calm, ...order.icon.map(t => tiles[t]),
      ...(notice ? [yue.happy] : Save.data.seenDialogues.includes('welcome') ? [] : [bao.sad]), ...(serving ? [bao.excited, guest.happy] : [])];
  },
  /* Чем заняться сети после показа пекарни: ближайшие реплики → поле текущего уровня → всё остальное */
  laterArt() {
    const every = node => typeof node === 'string' ? [] : node.src ? [node] : Object.values(node).flatMap(every), order = this.order();
    const said = [...(Save.data.seenDialogues.includes('welcome') ? [] : DIALOGUES.welcome), ...order.greet, ...order.story].map(l => Dialogue.portrait(l.who, l.mood));
    return [...said, ...Match.levelArt(), ...every(ASSETS)];
  },
  /* Сцена без гостя: её видно, пока растворяется экран загрузки */
  curtain() {
    this.actor('guest').hidden = true;
    $('#order').hidden = true;
    this.render();
    BakeryFx.start();
  },

  leave() {
    this.visit++;
    BakeryFx.stop();
    this.clearTable();
    this.zoom(1, 0);
    document.body.classList.remove('busy');
  },

  /* Весь цикл экрана: подать готовое блюдо → встретить следующего гостя */
  async enter() {
    const mine = ++this.visit, here = () => mine === this.visit;
    const guestNode = this.actor('guest');
    $('#order').hidden = true;
    this.clearTable();
    BakeryFx.start();
    guestNode.hidden = !Save.data.serving;
    this.render();

    if (Save.data.notice) {
      const { coins } = Save.data.notice;
      await Dialogue.play([{ who: 'yue', mood: 'happy', text: 'Стройка окончена! Перила, печь и сакура на месте, больше ничего чинить не нужно.' },
        { who: 'bao', mood: 'excited', text: coins ? `Монеты и уровень остались с нами, а за звёзды мы выручили ещё ${coins} монет.` : 'Монеты и уровень остались с нами. Пора встречать гостей!' }]);
      if (!here()) return;
      Save.commit({ notice: null });
    }
    await Dialogue.playOnce('welcome');
    if (!here()) return;
    if (Save.data.serving) {
      await this.serve(here);
      if (!here()) return;
    }
    await this.arrive(here);
  },

  actor: id => $(`.actor[data-who="${id}"]`),
  order: () => getOrder(Save.data.served),

  render() {
    const order = this.order();
    this.renderHud();
    this.setMood('bao', 'happy');
    this.setMood('yue', Save.data.served >= ORDERS.length ? 'happy' : 'smug');
    this.setGuest('calm');
    this.actor('guest').setAttribute('aria-label', order.guest.name);
    $('#order').innerHTML = `${dishHtml(order.icon)}<span class="what">${order.dish}</span><b class="go">Готовить!</b>`;
  },
  renderHud() {
    const { coins, level, served, serving } = Save.data, order = this.order();
    const hearts = Math.min(served, ORDERS.length);
    $('#stat-hearts').innerHTML = icon('heart') + `<b>${hearts}</b>`;
    $('#stat-coins').innerHTML = icon('coin') + `<b>${coins}</b>`;
    $('#btn-play').disabled = serving;
    $('#btn-play').innerHTML = serving ? `<b>Подаём заказ ${order.guest.of}</b>` : `<b>Готовить заказ ${order.guest.of}</b><span>Уровень ${level}</span>`;
    const done = hearts === ORDERS.length;
    $('#btn-book').classList.toggle('done', done);
    $('#book-progress').innerHTML = done ? 'Глава 1 пройдена!' : `${icon('heart')}${hearts} из ${ORDERS.length}`;
  },
  setGuest(mood) { this.paintActor('guest', ASSETS.guests[this.order().guest.id], mood); },
  setMood(who, mood) { this.paintActor(who, ASSETS.characters[who], mood); },
  paintActor(who, poses, mood) {
    const node = this.actor(who), mark = node.mark = {};
    showPose(poses, poses[mood], art => {
      node.innerHTML = `<span class="body">${img(art)}${who === 'bao' ? img(ASSETS.shop.bow, 'bow') : ''}</span>${img(ASSETS.scene.perch, 'perch')}`;
      this.dusk(node);
    }, () => node.mark !== mark);
  },
  paintSlots() {
    for (const o of SCENE_OBJECTS) if (o.id !== 'lanterns') {
      const node = $(`.slot[data-id=${o.id}]`);
      node.innerHTML = img(ASSETS.meta[o.id], 'object');
      this.dusk(node, o.id === 'stove' ? '#dad6d2' : undefined);
    }
  },
  /* Ночью спрайты затемняются один раз на холсте, а не CSS-фильтром в каждом кадре */
  dusk(node, tone = '#9d9ba8') {
    if (!$('#app').classList.contains('has-night')) return;
    for (const pic of $$('img', node)) {
      const paint = () => {
        const w = pic.naturalWidth || 200, h = pic.naturalHeight || 200, k = Math.min(1, 384 / w), c = Tex.canvas(w * k, h * k), ctx = c.getContext('2d');
        c.className = pic.className;
        ctx.drawImage(pic, 0, 0, c.width, c.height);
        ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = pic.classList.contains('perch') ? '#7f78c4' : tone; ctx.fillRect(0, 0, c.width, c.height);
        ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(pic, 0, 0, c.width, c.height);
        pic.replaceWith(c);
      };
      if (pic.complete && pic.naturalWidth) paint(); else pic.addEventListener('load', () => pic.isConnected && paint());
    }
  },

  async cook() {
    Sound.tap();
    const need = Match.levelArt();
    if (need.every(ref => Loader.settled(ref))) return App.show('match');
    const mine = this.visit;                           // поле ещё грузится: короткий экран загрузки вместо пустых клеток
    await Splash.hold(need, 'Раскладываем фишки…');
    if (mine === this.visit) App.show('match');
    Splash.hide();
  },

  /* ---------- Гость приходит и уходит ---------- */
  async arrive(here) {
    const order = this.order(), node = this.actor('guest');
    await Promise.race([Loader.load(ASSETS.guests[order.guest.id].calm), wait(6000)]);   // без портрета гость не выходит, но и не ждём вечно
    if (!here()) return;
    const face = Loader.entry(ASSETS.guests[order.guest.id].calm);
    if (face.state === 'wait') Loader.fail(face);
    this.render();
    node.hidden = false;
    await animate(node, [
      { transform: 'translate(-30%,75%) scale(.75)', opacity: 0 },
      { transform: 'translate(-14%,18%) scale(.9)', opacity: 1, offset: 0.4 },
      { transform: 'translate(-4%,-7%) scale(1.03)', offset: 0.75 },
      { transform: 'none' },
    ], { duration: 720, easing: 'ease-out' });
    if (!here()) return;
    const key = `greet_${order.guest.id}_${order.visit}`;
    if (!order.repeat && !Save.data.seenDialogues.includes(key)) {
      await Dialogue.play(order.greet);
      if (!here()) return;
      Save.commit({ seenDialogues: [...Save.data.seenDialogues, key] });
    }
    const bubble = $('#order');
    bubble.hidden = false;
    animate(bubble, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.07)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 320 });
  },
  leaveTable() {
    const node = this.actor('guest');
    return animate(node, [{ transform: 'none', opacity: 1 }, { transform: 'translate(-6%,-12%)', opacity: 1, offset: 0.3 }, { transform: 'translate(60%,-160%) scale(.6)', opacity: 0 }],
      { duration: 620, easing: 'ease-in' }).then(() => { node.hidden = true; });
  },

  /* ---------- Подача блюда ---------- */
  async serve(here) {
    const order = this.order(), { guest } = order;
    document.body.classList.add('busy');
    this.setMood('bao', 'excited');
    this.zoom(1.06, 1000);                             // камера мягко подаётся к столику
    animate($('.body', this.actor('bao')), [{ transform: 'none' }, { transform: 'scale(1.1,.86)' }, { transform: 'translateY(-12%) scale(.95,1.08)' }, { transform: 'scale(1.05,.95)' }, { transform: 'none' }], { duration: 620 });
    await wait(330);
    if (!here()) return;
    const table = this.setTable(order);                // тарелка уже стоит на столике, но пока невидима
    await this.flyPlate(order, Fx.center(this.actor('bao')), Fx.center(table));
    if (!here()) return;
    table.style.opacity = 1;
    const to = Fx.center(table);
    Sound.serve();
    Telegram_.haptic('success');
    Fx.glow(...to, 62);
    Fx.burst(...to, GOLD, 20, 92, 'spark');
    Fx.puffs(...to, 6, 34, 30, 'warm');
    animate(table, [{ transform: 'translate(-50%,-50%) scale(1.25,.7)' }, { transform: 'translate(-50%,-50%) scale(.92,1.12)' }, { transform: 'translate(-50%,-50%)' }], { duration: 300 });
    this.setGuest('happy');
    await animate($('.body', this.actor('guest')), [{ transform: 'scale(1.14,.82)' }, { transform: 'translateY(-9%) scale(.92,1.12)' }, { transform: 'scale(1.06,.94)' }, { transform: 'none' }], { duration: 560 });
    const face = Fx.center(this.actor('guest'));
    for (const [dx, dy, ms] of [[-46, -26, 0], [44, -40, 110], [6, -62, 220]]) setTimeout(() => here() && Fx.burst(face[0] + dx, face[1] + dy, GOLD, 5, 26, 'spark'), ms);
    await wait(620);
    document.body.classList.remove('busy');
    if (!here()) return;

    // Прогресс засчитывается после рассказа: если закрыть игру раньше, сцена повторится
    await Dialogue.play(order.repeat
      ? [{ who: guest.id, mood: 'happy', text: 'Как в первый раз! Нет, даже вкуснее. Спасибо, друзья.' }]
      : order.story);
    if (!here()) return;
    Save.commit({ served: Save.data.served + 1, serving: false });
    this.renderHud();
    if (!order.repeat) {
      await this.showEntry(order);
      if (!here()) return;
    }
    this.zoom(1, 700);
    this.clearTable();
    await this.leaveTable();
    if (!here()) return;
    if (Save.data.served >= ORDERS.length && !Save.data.seenDialogues.includes('chapter_done')) {
      this.render();
      Sound.win();
      Fx.confetti();
      await Dialogue.playOnce('chapter_done');
    }
  },

  /* Камера: приближение к столику */
  zoom(scale, duration) {
    const stage = $('#stage'), now = getComputedStyle(stage).transform;
    stage.getAnimations().forEach(a => a.cancel());
    const to = scale === 1 ? 'none' : `scale(${scale})`;
    stage.style.transform = to;
    if (duration) animate(stage, [{ transform: now }, { transform: to }], { duration, easing: 'cubic-bezier(.35,0,.2,1)' });
  },
  setTable(order) {
    this.clearTable();
    const node = el('div', 'on-table', dishHtml(order.icon));
    $('.layer.terrace').append(node);
    return node;
  },
  clearTable() { $$('.on-table').forEach(n => n.remove()); },
  /* Горячая тарелка летит по дуге, за ней тянется пар и золотые искры */
  flyPlate(order, from, to) {
    const plate = el('div', 'flyer plate-fly', dishHtml(order.icon)), [x0, y0] = Fx.local(...from), [x1, y1] = Fx.local(...to), box = Fx.layer.getBoundingClientRect();
    const top = Math.min(y0, y1) - 118;
    let t = 0, puff = 0;
    $('#fx').append(plate);
    Sound.whoosh();
    return new Promise(resolve => Loop.add({
      tick(dt) {
        t += dt / .86;
        const u = clamp01(t), k = u * u * (3 - 2 * u), b = 1 - k;
        const x = b * b * x0 + 2 * b * k * (x0 + x1) / 2 + k * k * x1, y = b * b * y0 + 2 * b * k * top + k * k * y1;
        plate.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) rotate(${(Math.sin(u * 6.283) * 7).toFixed(1)}deg) scale(${(u < .3 ? mix(.35, 1.2, u / .3) : mix(1.2, 1, (u - .3) / .7)).toFixed(3)})`;
        if ((puff -= dt) < 0) { puff = .045; Fx.steam(x + box.left, y + box.top - 16, 30); Fx.burst(x + box.left, y + box.top + 14, GOLD, 1, 10, 'spark'); }
        if (u < 1) return;
        plate.remove();
        resolve();
        return false;
      },
    }));
  },

  /* Новая запись в Книге гостей: сердечко и рецепт */
  showEntry(order) {
    const { guest, visit } = order, hearts = visit + 1, total = guest.visits.length;
    return new Promise(resolve => {
      const finish = () => { Modal.close(); resolve(); };
      Modal.open(`<div class="entry-face">${img(ASSETS.guests[guest.id].happy, '', guest.name)}</div>
        <h2>${hearts === total ? `${guest.name} теперь ваш друг!` : 'Дружба крепнет!'}</h2>
        ${heartsHtml(hearts, total)}
        <div class="served">${dishHtml(order.icon)}<span><small>Новый рецепт</small>${order.dish}</span></div>
        <p>${order.summary}</p>
        <button class="btn play" data-act="ok">Записать в Книгу гостей</button>`, { ok: finish }, { dismissable: false, kind: 'entry' });
      animate($$('#modal .hearts .icon')[visit], [{ transform: 'scale(0)' }, { transform: 'scale(0)', offset: 0.35 }, { transform: 'scale(1.7) rotate(-12deg)', offset: 0.65 }, { transform: 'none' }], { duration: 800 });
      Sound.magic();
      if (hearts === total) Fx.confetti();
    });
  },

  /* ---------- Мелочи ---------- */
  poke(o, slot) {
    Sound.pop();
    const box = slot.getBoundingClientRect();
    Fx.burst(box.left + box.width / 2, box.top + box.height * 0.4, o.sparks, 10, 54, o.id === 'sakura' ? 'petal' : 'spark');
    BakeryFx.touch(o.id);
    if (o.id !== 'lanterns') animate($('.object', slot), [{ transform: 'none' }, { transform: 'scale(1.06,.93)' }, { transform: 'scale(.97,1.05)' }, { transform: 'none' }], { duration: 320 });
  },
  chat(who) {
    const { guest, dish, repeat } = this.order();
    const lines = {
      bao: { who, mood: 'happy', text: `${guest.name} ждёт заказ: «${dish}». Я уже надел колпак!` },
      yue: { who, mood: 'grumpy', text: `Гость голодный, а мы болтаем. Марш печь, пекарь.` },
      guest: { who: guest.id, text: repeat ? guest.again : `Мне, пожалуйста, вот это: «${dish}».` },
    };
    Dialogue.play([lines[who]]);
  },

  /* ---------- Книга гостей ---------- */
  openBook() {
    const { served } = Save.data, current = this.order().guest;
    const cards = GUESTS.map(g => {
      const n = heartsOf(g.id, served), total = g.visits.length;
      const pages = g.visits.map((v, i) => i < n
        ? `<li>${dishHtml(v.icon)}<div><b>${v.dish}</b><p>${v.summary}</p></div></li>`
        : `<li class="locked"><span class="unknown">?</span><div>${i === n ? 'Рецепт откроется после следующей встречи' : 'Ещё не открыто'}</div></li>`).join('');
      return `<section class="guest-card" style="--tone:${g.color}">
        <header><span class="face">${img(ASSETS.guests[g.id][n ? 'happy' : 'calm'])}</span>
          <div><h3>${g.name}</h3><small>${g.role}</small>${heartsHtml(n, total)}</div><b class="count">${n}/${total}</b></header>
        ${g === current ? `<p class="now">Сейчас за столиком</p>` : ''}
        <ul>${pages}</ul></section>`;
    }).join('');
    Modal.open(`<h2>Книга гостей</h2>
      ${served >= ORDERS.length ? `<div class="chapter-badge">${icon('heart')}Глава 1 пройдена!</div>` : ''}
      <div class="scroll" tabindex="0" aria-label="Гости и рецепты"><section class="shop">${this.shopHtml()}</section>${cards}</div>`, {
      trade: button => this.trade(SHOP.find(x => x.id === button.dataset.id)),
    }, { kind: 'book' });
  },

  /* ---------- «Приятные мелочи»: украшения за монеты ---------- */
  shopHtml(note = '') {
    const { coins, owned, worn } = Save.data;
    return `<header><h3>Приятные мелочи</h3><span class="purse" aria-label="Монеты: ${coins}">${icon('coin')}${coins}</span></header><ul>${SHOP.map(x => {
      const mine = owned.includes(x.id), on = worn.includes(x.id);
      return `<li>${img(ASSETS.shop[x.id])}<b>${x.title}</b><small>${x.hint}</small>
        <button data-act="trade" data-id="${x.id}" class="${mine ? `owned ${on ? 'worn' : ''}` : coins < x.cost ? 'poor' : ''}" ${mine ? `aria-pressed="${on}"` : `aria-label="Купить: ${x.title}, ${x.cost} монет"`}>${
        mine ? on ? 'Надето' : 'Надеть' : icon('coin') + x.cost}</button></li>`;
    }).join('')}</ul><p role="status">${note}</p>`;
  },
  trade(item) {
    const { coins, owned, worn } = Save.data, mine = owned.includes(item.id);
    let note = '';
    if (!mine && coins < item.cost) {
      Sound.bad();
      note = `Не хватает монет: ${item.cost - coins}. Их дают за победы.`;
    } else if (!mine) {
      Save.commit({ coins: coins - item.cost, owned: [...owned, item.id], worn: [...worn, item.id] });
      Sound.magic();
      note = `Куплено! ${item.title} уже на месте.`;
    } else Save.commit({ worn: worn.includes(item.id) ? worn.filter(id => id !== item.id) : [...worn, item.id] });
    this.dress();
    this.renderHud();
    $('#modal .shop').innerHTML = this.shopHtml(note);
    $(`#modal .shop [data-id="${item.id}"]`).focus({ preventScroll: true });
  },
  dress() {
    for (const { id } of SHOP) $('#app').classList.toggle('has-' + id, Save.data.worn.includes(id));
    BakeryFx.relight();
    this.paintSlots();
    if (App.current === 'bakery') this.render();
  },

  openSettings() {
    const label = () => `Звук: ${Save.data.sound ? 'включён' : 'выключен'}`;
    const effects = () => `Качество эффектов: ${Quality.LABELS[Quality.choice]}`;
    Modal.open(`<h2>Настройки</h2>
      <button class="btn" data-act="sound">${label()}</button>
      <button class="btn" data-act="quality">${effects()}</button>
      <p class="hint-line">Если игра тормозит, выберите «обычное».</p>
      <button class="btn danger" data-act="reset">Начать игру заново</button>`, {
      quality: button => { Quality.next(); button.textContent = effects(); },
      sound: button => { Save.commit({ sound: !Save.data.sound }); button.textContent = label(); Sound.tap(); },
      reset: () => Modal.open(`<h2>Начать заново?</h2><p>Уровни, монеты, покупки, дружба с гостями и рецепты пропадут. Вернуть их не получится.</p>
        <button class="btn danger" data-act="yes">Стереть прогресс</button><button class="btn" data-act="close">Отмена</button>`, {
        yes: () => { Modal.close(); Save.reset(); this.dress(); this.enter(); },
      }),
    });
  },
};
