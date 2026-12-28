'use strict';
/* Экран 1 «Пекарня»: терраса, гости, подача блюд и Книга гостей */
const Bakery = {
  visit: 0,            // растёт при уходе с экрана и обрывает незаконченные сцены
  SQUASH: [key(), key(0, 0, 1.06, .92), key(0, 0, .97, 1.05), key()],
  ARRIVE: [key(-.3, .75, .75, .75, 0, 0, 0), key(-.14, .18, .9, .9, 0, 1, .4), key(-.04, -.07, 1.03, 1.03, 0, 1, .75), key(0, 0, 1, 1, 0, 1, 1)],
  DEPART: [key(0, 0, 1, 1, 0, 1, 0), key(-.06, -.12, 1, 1, 0, 1, .3), key(.6, -1.6, .6, .6, 0, 0, 1)],

  init() {
    const pct = (v, total) => (v / total * 100).toFixed(3) + '%';
    const place = o => `left:${pct(o.x, SCENE.width)};top:${pct(o.y, SCENE.height)};` +
      `width:${pct(o.width, SCENE.width)};aspect-ratio:${o.ratio};z-index:${o.z}`;
    // Рисует сцену BakeryFx на холсте. Здесь только невидимые кнопки: нажатия и доступность
    $('#stage').innerHTML = SCENE_OBJECTS.map(o => `<div class="slot" data-id="${o.id}" style="${place(o)}" aria-hidden="true"></div>`).join('') +
      SCENE_CHARACTERS.map(c => `<button class="actor" data-who="${c.id}" style="${place(c)}" aria-label="${Dialogue.NAMES[c.id] || 'Гость'}"></button>`).join('');
    BakeryFx.init();
    BakeryFx.lamps = BakeryFx.hangLamps();
    this.dress();

    $('#stage').addEventListener('click', e => {
      const slot = e.target.closest('.slot'), actor = e.target.closest('.actor');
      if (slot) this.poke(SCENE_OBJECTS.find(o => o.id === slot.dataset.id));
      if (actor) { Sound.tap(); Tween.run(BakeryFx.who(actor.dataset.who).body, this.SQUASH, { duration: 260 }); this.chat(actor.dataset.who); }
    });
    $('#order').addEventListener('click', () => this.cook());
    $('#btn-play').addEventListener('click', () => this.cook());
    $('#btn-book').addEventListener('click', () => { Sound.tap(); this.openBook(); });
    $('#stat-streak').addEventListener('click', () => { Sound.tap(); this.openStreak(); });
    // Игра висела свёрнутой до следующего дня
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && App.current === 'bakery' && !$('#order').hidden && $('#modal').hidden && $('#dialogue').hidden && Daily.due) this.daily();
    });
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
    this.showGuest(false);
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
    $('#order').hidden = true;
    if (Cloud.adopt()) { Streak.settle(); this.dress(); }                   // на другом устройстве ушли дальше
    this.clearTable();
    BakeryFx.start();
    this.showGuest(Save.data.serving);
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
    if (Daily.due) {
      await this.daily();
      if (!here()) return;
    }
    await this.arrive(here);
  },

  actor: id => $(`.actor[data-who="${id}"]`),
  showGuest(on) { this.actor('guest').hidden = !on; BakeryFx.who('guest').hidden = !on; },
  /* Середина героя на экране */
  middle(id) { const a = BakeryFx.who(id); return BakeryFx.spot(a.x + a.w / 2, a.y + a.h / 2); },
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
    $('#stat-streak').hidden = !Streak.count;
    $('#stat-streak').innerHTML = icon('flame') + `<b>${Streak.count}</b>`;
    $('#stat-streak').setAttribute('aria-label', `Жар печи, побед подряд: ${Streak.count}`);
    $('#btn-play').disabled = serving;
    $('#btn-play').innerHTML = serving ? `<b>Подаём заказ ${order.guest.of}</b>` : `<b>Готовить заказ ${order.guest.of}</b><span>Уровень ${level}${tierHtml(getLevel(served, level))}</span>`;
    const done = hearts === ORDERS.length;
    $('#btn-book').classList.toggle('done', done);
    $('#book-progress').innerHTML = served > LAP_FROM ? `Заказы: ${Math.min(served, LEVELS.length)} из\u00a0${LEVELS.length}` : done ? 'Глава 1 пройдена!' : `${icon('heart')}${hearts} из ${ORDERS.length}`;
  },
  setGuest(mood) { this.paintActor('guest', ASSETS.guests[this.order().guest.id], mood); },
  setMood(who, mood) { this.paintActor(who, ASSETS.characters[who], mood); },
  paintActor(who, poses, mood) {
    const a = BakeryFx.who(who), mark = a.mark = {};
    showPose(poses, poses[mood], art => { a.ref = art; a.pic = Gfx.art(art); }, () => a.mark !== mark);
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
    const order = this.order();
    await Promise.race([Loader.load(ASSETS.guests[order.guest.id].calm), wait(6000)]);   // без портрета гость не выходит, но и не ждём вечно
    if (!here()) return;
    const face = Loader.entry(ASSETS.guests[order.guest.id].calm);
    if (face.state === 'wait') Loader.fail(face);
    this.render();
    this.showGuest(true);
    await Tween.run(BakeryFx.who('guest').whole, this.ARRIVE, { duration: 720, easing: 'out', back: true });
    if (!here()) return;
    const greeting = `greet_${order.guest.id}_${order.visit}`;
    const bubble = $('#order');
    if (!order.repeat && !Save.data.seenDialogues.includes(greeting)) {
      const choice = await Dialogue.play(order.greet, { go: 'Готовить!', stay: 'Осмотреться' });
      if (!here()) return;
      Save.commit({ seenDialogues: [...Save.data.seenDialogues, greeting] });
      if (choice !== 'stay') { bubble.hidden = false; return this.cook(); }      // сразу на поле, без лишнего нажатия
    }
    bubble.hidden = false;
    animate(bubble, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.07)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 320 });
  },
  leaveTable() {
    return Tween.run(BakeryFx.who('guest').whole, this.DEPART, { duration: 620, easing: 'in' }).then(() => this.showGuest(false));
  },

  /* ---------- Подача блюда ---------- */
  async serve(here) {
    const order = this.order(), { guest } = order;
    document.body.classList.add('busy');
    this.setMood('bao', 'excited');
    this.zoom(1.06, 1000);                             // камера мягко подаётся к столику
    Tween.run(BakeryFx.who('bao').body, [key(), key(0, 0, 1.1, .86), key(0, -.12, .95, 1.08), key(0, 0, 1.05, .95), key()], { duration: 620 });
    const { dish } = BakeryFx, [plate] = await Promise.all([this.bakeDish(order.icon), Clock.wait(330)]);
    if (!here()) return;
    dish.pic = plate;
    await this.flyPlate(plate, this.middle('bao'));
    if (!here()) return;
    dish.on = true;                                    // тарелка встала на столик
    const to = BakeryFx.spot(695, 1488);
    Sound.serve();
    Telegram_.haptic('success');
    Fx.glow(...to, 62);
    Fx.burst(...to, GOLD, 20, 92, 'spark');
    Fx.puffs(...to, 6, 34, 30, 'warm');
    Tween.run(dish.pose, [key(0, 0, 1.25, .7), key(0, 0, .92, 1.12), key()], { duration: 300 });
    this.setGuest('happy');
    await Tween.run(BakeryFx.who('guest').body, [key(0, 0, 1.14, .82), key(0, -.09, .92, 1.12), key(0, 0, 1.06, .94), key()], { duration: 560 });
    const face = this.middle('guest');
    for (const [dx, dy, ms] of [[-46, -26, 0], [44, -40, 110], [6, -62, 220]]) Clock.after(ms, () => here() && Fx.burst(face[0] + dx, face[1] + dy, GOLD, 5, 26, 'spark'));
    await Clock.wait(620);
    document.body.classList.remove('busy');
    if (!here()) return;

    // Прогресс засчитывается после рассказа: если закрыть игру раньше, сцена повторится
    await Dialogue.play(order.story);
    if (!here()) return;
    Save.commit({ served: Save.data.served + 1, serving: false });
    this.renderHud();
    if (!order.repeat) {
      if (order.visit + 1 < guest.visits.length) this.toast(order);           // сердечко приходит само, без окна
      else await this.showEntry(order);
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
      if (!here()) return;
    }
    if (Save.data.served >= LEVELS.length && !Save.data.seenDialogues.includes('chapter2_done')) {
      this.render();
      Sound.win();
      Fx.confetti();
      await Dialogue.playOnce('chapter2_done');
    }
  },

  /* Камера: приближение к столику */
  zoom(scale, duration) {
    const { cam } = BakeryFx;
    if (duration) return Tween.run(cam, [key(0, 0, cam.sx), key(0, 0, scale)], { duration, easing: 'inOut', hold: true });
    cam.anim = null;
    cam.sx = cam.sy = scale;
  },
  clearTable() { BakeryFx.dish.on = false; },
  /* Тарелка с угощением: собирается один раз в готовый спрайт, 1.5 × 1 */
  async bakeDish(tiles) {
    const name = 'dish' + tiles;
    if (this[name]) return this[name];
    const food = Dish.layout(tiles), [plate, ...art] = await Promise.all([ASSETS.ui.plate, ...food.map(f => ASSETS.tiles[f.type])].map(pictureReady));
    const W = 320, ctx = Tex.canvas(W, Math.round(W * Dish.HEIGHT)).getContext('2d'), [px, py, pw, ph] = Dish.PLATE;
    ctx.scale(W, W);
    ctx.drawImage(plate, px - pw / 2, py - ph / 2, pw, ph);
    for (const f of food) {                               // контактная тень под каждым предметом
      ctx.save(); ctx.translate(f.mid, f.base - .01); ctx.scale(f.shade / 2, .032);
      ctx.fillStyle = Tex.radial(ctx, 0, 0, 1, [[0, '#4a2a2299'], [.55, '#4a2a2266'], [1, '#4a2a2200']]); ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    food.forEach((f, i) => art[i] && ctx.drawImage(art[i], f.x, f.y, f.size, f.size));
    return this[name] = Gfx.add(ctx.canvas);
  },
  /* Горячая тарелка летит по дуге, за ней тянется пар и золотые искры */
  flyPlate(plate, [x0, y0]) {
    const top = Math.min(y0, BakeryFx.spot(695, 1488)[1]) - 118;
    let puff = 0, x = x0, y = y0, rot = 0, s = .35;
    Sound.whoosh();
    return new Promise(resolve => Fx.act(.86, {
      move: (u, dt) => {
        const [x1, y1] = BakeryFx.spot(695, 1488), k = u * u * (3 - 2 * u), b = 1 - k;      // камера ещё подъезжает, столик движется
        x = b * b * x0 + 2 * b * k * (x0 + x1) / 2 + k * k * x1; y = b * b * y0 + 2 * b * k * top + k * k * y1;
        rot = Math.sin(u * 6.283) * .122; s = u < .3 ? mix(.35, 1.2, u / .3) : mix(1.2, .7, (u - .3) / .7);
        if ((puff -= dt) < 0) { puff = .045; Fx.steam(x, y - 16, 30); Fx.burst(x, y + 14, GOLD, 1, 10, 'spark'); }
      },
      draw: () => Gfx.put(plate, x, y, 104 * s, 104 * Dish.HEIGHT * s, rot, 1, 1, 0),
    }, resolve));
  },

  /* Плашка «дружба крепнет»: не ждёт нажатия */
  toast({ guest, visit }) {
    this.pop(heartsHtml(visit + 1, guest.visits.length), 'Дружба крепнет!', 'Новый рецепт в\u00a0Книге гостей', visit);
  },
  pop(pic, title, text, star = 0) {
    const node = $('#toast');
    node.innerHTML = `${pic}<span><b>${title}</b>${text}</span>`;
    node.classList.toggle('big', !pic.includes('hearts'));
    node.hidden = false;
    Sound.magic();
    Telegram_.haptic('success');
    animate($$('.icon', node)[star], [{ transform: 'scale(0)' }, { transform: 'scale(1.7) rotate(-12deg)', offset: .6 }, { transform: 'none' }], { duration: 600 });
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { node.hidden = true; }, 2600);
  },
  /* ---------- «Подарок от Бао» ---------- */
  prizeText: ({ coins, gifts = [], chest }) => chest ? 'Большой сундук' : coins ? `+${coins} монет` : BOOSTERS.find(b => b.id === gifts[0]).title,
  prizeIcon: ({ coins, gifts, chest }) => chest ? icon('chest') : coins ? icon('coin') : img(ASSETS.boosters[gifts[0]], 'icon'),
  daily() {
    const today = Daily.day;
    const cells = DAILY_GIFTS.map((p, i) => `<li class="${i < today ? 'past' : i === today ? 'today' : ''} ${p.chest ? 'chest' : ''}" ${i === today ? 'aria-current="true"' : ''}>
      <small>День ${i + 1}</small>${i < today ? icon('check') : this.prizeIcon(p)}<b>${p.chest ? `+${p.coins} и\u00a0бустеры` : p.coins ? '+' + p.coins : this.prizeText(p)}</b></li>`).join('');
    return new Promise(resolve => {
      Modal.open(`<h2>Подарок от Бао</h2>
        <div class="hero glow">${img(ASSETS.characters.bao.happy, '', 'Бао с подарком')}</div>
        <ul class="days">${cells}</ul>
        <button class="btn play" data-act="take">Забрать</button>`, {
        take: () => {
          const prize = Daily.claim();                 // null, если на этом дне подарок уже взят
          Modal.close();
          if (prize) {
            this.renderHud();
            this.pop(this.prizeIcon(prize), prize.chest ? '+300 монет и\u00a0три бустера!' : this.prizeText(prize) + (prize.coins ? '' : ' ×1'), `Завтра: ${this.prizeText(DAILY_GIFTS[Daily.day]).toLowerCase()}`);
            if (prize.chest) Fx.confetti();
          }
          resolve();
        },
      }, { dismissable: false, kind: 'daily' });
      Sound.magic();
    });
  },
  /* ---------- «Жар печи» ---------- */
  openStreak() {
    const n = Streak.count, names = { wind_arrow: 'Бамбуковый ветер', steamer_bomb: 'Паровой заряд', rainbow_lotus: 'Радужный лотос' };
    Modal.open(`<h2>Жар печи: ${n}</h2>
      <p>Побеждай подряд, и печь подарит особые фишки на\u00a0старте уровня.</p>
      <ul class="heat">${STREAK_GIFTS.map((id, i) => `<li class="${i < n ? 'on' : ''}">${img(ASSETS.specials[id])}<span><b>${names[id]}</b><small>${i < n ? 'Ждёт на\u00a0поле' : `Побед подряд: ${i + 1}`}</small></span>${i < n ? icon('check') : ''}</li>`).join('')}</ul>
      <p>Поражение гасит печь.</p>
      <button class="btn play" data-act="close">Понятно</button>`);
  },

  /* Дружба до конца: окно с сердечками и рецептом */
  showEntry(order) {
    const { guest, visit } = order, hearts = visit + 1, total = guest.visits.length;
    return new Promise(resolve => {
      const finish = () => { Modal.close(); resolve(); };
      Modal.open(`<h2>${hearts === total ? `${guest.name} теперь ваш друг!` : 'Дружба крепнет!'}</h2>
        ${heartsHtml(hearts, total)}
        <div class="hero glow">${img(ASSETS.guests[guest.id].happy, '', guest.name)}</div>
        <div class="served">${dishHtml(order.icon)}<span><small>Новый рецепт</small><b>${order.dish}</b></span></div>
        <p>${order.summary}</p>
        <button class="btn play" data-act="ok">Записать в Книгу гостей</button>`, { ok: finish }, { dismissable: false, kind: 'entry' });
      animate($$('#modal .hearts .icon')[visit], [{ transform: 'scale(0)' }, { transform: 'scale(0)', offset: 0.35 }, { transform: 'scale(1.7) rotate(-12deg)', offset: 0.65 }, { transform: 'none' }], { duration: 800 });
      Sound.magic();
      if (hearts === total) Fx.confetti();
    });
  },

  /* ---------- Мелочи ---------- */
  poke(o) {
    Sound.pop();
    Fx.burst(...BakeryFx.spot(o.x + o.width / 2, o.y + o.width / o.ratio * .4), o.sparks, 10, 54, o.id === 'sakura' ? 'petal' : 'spark');
    BakeryFx.touch(o.id);
    if (o.id !== 'lanterns') Tween.run(BakeryFx.prop(o.id).body, this.SQUASH, { duration: 320 });
  },
  chat(who) {
    const { guest, dish, index } = this.order();
    const lines = {
      bao: { who, mood: 'happy', text: `${guest.name} ждёт заказ: «${dish}». Я уже надел колпак!` },
      yue: { who, mood: 'grumpy', text: `Гость голодный, а мы болтаем. Марш печь, пекарь.` },
      guest: { who: guest.id, text: index >= ORDERS.length && index < LAP_FROM ? guest.again : `Мне, пожалуйста, вот это: «${dish}».` },
    };
    Dialogue.play([lines[who]]);
  },

  /* ---------- Книга гостей ---------- */
  openBook() {
    const { served } = Save.data, current = this.order().guest;
    const cards = GUESTS.map(g => {
      const n = heartsOf(g.id, served), total = g.visits.length, more = secondDishes(g.id, served), all = SECOND_ORDERS.filter(o => o.guest === g).length;
      const pages = g.visits.map((v, i) => i < n
        ? `<li>${dishHtml(v.icon)}<div><b>${v.dish}</b><p>${v.summary}</p></div></li>`
        : `<li class="locked"><span class="unknown">?</span><div>${i === n ? 'Рецепт откроется после следующей встречи' : 'Ещё не открыто'}</div></li>`).join('');
      return `<section class="guest-card" style="--tone:${g.color}">
        <header><span class="face">${img(ASSETS.guests[g.id][n ? 'happy' : 'calm'])}</span>
          <div><h3>${g.name}</h3><small>${g.role}</small>${heartsHtml(n, total)}</div><b class="count">${n}/${total}</b></header>
        ${g === current ? `<p class="now">Сейчас за столиком</p>` : ''}
        <ul>${pages}</ul>
        ${more.length ? `<div class="more"><b>К\u00a0Празднику: ${more.length} из\u00a0${all}</b><p>${more.map(o => o.dish).join(' · ')}</p></div>` : ''}</section>`;
    }).join('');
    Modal.open(`<h2>Книга гостей</h2>
      ${served >= ORDERS.length ? `<div class="chapter-badge">${icon('heart')}Глава ${served >= LEVELS.length ? 2 : 1} пройдена!</div>` : ''}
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
    BakeryFx.bow = Save.data.worn.includes('bow');
    BakeryFx.relight();
    if (App.current === 'bakery') this.render();
  },

  openSettings() {
    const row = (name, value, on = true) => `<span>${name}</span><b class="${on ? '' : 'off'}">${value}</b>`;
    const label = () => row('Звук', Save.data.sound ? 'включён' : 'выключен', Save.data.sound);
    const sharp = () => row('Чёткость', Quality.LABELS[Quality.choice]);
    const meter = () => row('Счётчик кадров', Save.data.showFps ? 'включён' : 'выключен', Save.data.showFps);
    Modal.open(`<h2>Настройки</h2>
      <button class="btn row" data-act="sound">${label()}</button>
      <button class="btn row" data-act="quality">${sharp()}</button>
      <button class="btn row" data-act="meter">${meter()}</button>
      <button class="btn danger" data-act="reset">Начать игру заново</button>
      <p class="version">v${VERSION}</p>`, {
      quality: button => { Quality.next(); button.innerHTML = sharp(); },
      meter: button => { Save.commit({ showFps: !Save.data.showFps }); Meter.apply(); button.innerHTML = meter(); },
      sound: button => { Save.commit({ sound: !Save.data.sound }); button.innerHTML = label(); Sound.tap(); },
      reset: () => Modal.open(`<h2>Начать заново?</h2><p>Уровни, монеты, покупки, дружба с гостями и рецепты пропадут. Вернуть их не получится.</p>
        <button class="btn danger" data-act="yes">Стереть прогресс</button><button class="btn" data-act="close">Отмена</button>`, {
        yes: () => { Modal.close(); Save.reset(); this.dress(); this.enter(); },
      }),
    });
  },
};
