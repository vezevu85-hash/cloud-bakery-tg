'use strict';
/* ============================================================================
 * Загрузка картинок и экран загрузки.
 *
 *   Loader.load(ref)      — скачать и заранее раскодировать картинку из ASSETS
 *   Loader.later([refs])  — догрузить в фоне по три штуки, не мешая игре
 *   Splash.hold([refs])   — держать экран загрузки, пока эти картинки не готовы
 *
 * Ошибка сети: одна тихая попытка ещё раз, затем игрок видит «Повторить» и «Играть так».
 * «Играть так» ставит на место недостающих картинок SVG-заглушки.
 * ==========================================================================*/
const Loader = {
  STALL: 7000,                 // столько мс без единой новой картинки считаем зависшей сетью
  entries: new Map(),          // адрес → { ref, state: wait | ok | failed, image, tries, waiters }
  queue: [], busy: 0,

  key: ref => typeof ref === 'string' ? spriteUrl(ref) : ref.src,
  entry(ref) {
    const key = this.key(ref);
    let e = this.entries.get(key);
    if (!e) {
      e = { ref, key, state: 'new', image: null, tries: 0, waiters: [] };
      this.entries.set(key, e);
    }
    return e;
  },
  state(ref) { return this.entries.get(this.key(ref))?.state; },
  settled(ref) { const s = this.state(ref); return s === 'ok' || s === 'failed'; },

  /* Promise завершается, когда картинка готова к показу (true) или окончательно не загрузилась (false) */
  load(ref, priority = 'high') {
    const e = this.entry(ref);
    if (e.state === 'new') this.begin(e, priority);
    if (e.state !== 'wait') return Promise.resolve(e.state === 'ok');
    return new Promise(resolve => e.waiters.push(resolve));
  },
  begin(e, priority) {
    const image = new Image(), own = typeof e.ref !== 'string', url = own && e.tries ? `${e.key}?r=${e.tries}` : e.key;
    e.state = 'wait'; e.tries++; e.image = image;
    image.decoding = 'async';
    image.fetchPriority = priority;
    image.onload = async () => {
      try { await image.decode(); } catch (err) { /* раскодируется при показе */ }
      if (e.image !== image) return;                  // пока грузилась, игрок нажал «Повторить»
      const late = e.state === 'failed';
      if (own) { broken.delete(e.key); if (url !== e.key) moved.set(e.key, url); }
      if (/tiles|blockers|items|meta|(happy|excited|calm|smug)\./.test(e.key)) uploads.push(e.ref);   // нужна холсту: отправим на видеочип заранее
      this.settle(e, 'ok');
      if (late) BakeryFx.rebake();
    };
    image.onerror = () => {
      if (e.image !== image || e.state !== 'wait') return;
      if (own && e.tries % 2) setTimeout(() => e.image === image && e.state === 'wait' && this.begin(e, priority), 900);
      else this.fail(e);
    };
    image.src = url;
  },
  settle(e, state) {
    e.state = state;
    e.waiters.splice(0).forEach(fn => fn(state === 'ok'));
  },
  fail(e) {
    if (typeof e.ref !== 'string') broken.add(e.key);
    this.settle(e, 'failed');
  },
  retry(refs) {
    for (const ref of refs) {
      const e = this.entry(ref);
      if (e.state === 'ok') continue;
      const old = e.image;
      e.image = null;
      if (old) old.src = '';                          // обрываем зависший запрос
      if (typeof ref !== 'string') broken.delete(e.key);
      e.tries += e.tries % 2;                         // у новой попытки снова есть один тихий повтор
      e.tries ||= 2;
      this.begin(e, 'high');
    }
  },

  later(refs) {
    for (const ref of refs) if (!this.state(ref) && !this.queue.includes(ref)) this.queue.push(ref);
    this.pump();
  },
  pump() {
    while (this.busy < 3 && this.queue.length) {
      this.busy++;
      this.load(this.queue.shift(), 'low').then(() => { this.busy--; this.pump(); });
    }
  },
};

/* Готовая картинка для drawImage. Пока файл не загрузился, вернёт null */
function picture(ref) {
  const e = Loader.entry(ref);
  if (e.state === 'new') Loader.load(ref);
  if (e.state === 'failed') return ref.fallback ? picture(ref.fallback) : null;
  return e.state === 'ok' ? e.image : null;
}
/* Дождаться картинки или её заглушки */
async function pictureReady(ref) {
  if (await Loader.load(ref)) return Loader.entry(ref).image;
  return ref.fallback ? pictureReady(ref.fallback) : null;
}
/* Поза героя: пока нужная не загрузилась, показываем любую готовую этого же героя, а потом меняем.
 * draw(ref) вызывается один или два раза; stale() говорит, что показ уже не нужен */
function showPose(poses, ref, draw, stale) {
  if (Loader.settled(ref)) return draw(ref);
  draw(Object.values(poses).find(r => Loader.state(r) === 'ok') || ref);
  Loader.load(ref).then(() => { if (!stale()) draw(ref); });
}

/* ---------- Экран загрузки. Разметка и стили лежат прямо в index.html, чтобы он появлялся первым ---------- */
const Splash = {
  get root() { return $('#splash'); },
  note(text) { $('.note', this.root).textContent = text; },
  progress(k) { $('.bar i', this.root).style.transform = `scaleX(${k.toFixed(3)})`; },

  /* Показать экран и дождаться картинок. Качаем по шесть сразу, мелкие вперёд: так полоска идёт ровно */
  async hold(refs, note) {
    const { root } = this, heavy = ref => /pagoda/.test(ref.src) ? 4 : 1;
    refs = [...new Set(refs)];
    const total = refs.reduce((n, r) => n + heavy(r), 0), queue = [...refs];
    let done = 0, moved_ = performance.now(), left = refs.length;
    root.hidden = false;
    root.classList.remove('gone', 'slow');
    this.note(note);
    this.progress(.06);
    await new Promise(finish => {
      const wake = () => { moved_ = performance.now(); root.classList.remove('slow'); };
      const check = () => {
        const stuck = refs.filter(r => Loader.state(r) !== 'ok');
        if (!stuck.length) return end();
        if (stuck.every(r => Loader.state(r) === 'failed') || performance.now() - moved_ > Loader.STALL) root.classList.add('slow');
      };
      const timer = setInterval(check, 300);
      const end = () => { clearInterval(timer); root.classList.remove('slow'); finish(); };
      const watch = ref => Loader.load(ref).then(ok => {
        if (ok) { done += heavy(ref); left--; wake(); this.progress(.06 + .94 * done / total); }
        if (!left) end();
      });
      const lane = async () => { while (queue.length) await watch(queue.shift()); };
      for (let i = 0; i < 6; i++) lane();
      $('.retry', root).onclick = () => {
        const lost = refs.filter(r => Loader.state(r) !== 'ok' && !queue.includes(r)), dead = lost.filter(r => Loader.state(r) === 'failed');
        wake();
        Loader.retry(lost);
        dead.forEach(watch);                          // остальные всё ещё ждут в своих дорожках
      };
      $('.anyway', root).onclick = () => {
        queue.length = 0;
        refs.forEach(r => { const e = Loader.entry(r); if (e.state === 'new') Loader.load(r); if (e.state === 'wait') Loader.fail(e); });
        end();
      };
    });
    this.progress(1);
  },
  hide() {
    const { root } = this;
    root.classList.add('gone');
    setTimeout(() => { if (root.classList.contains('gone')) root.hidden = true; }, 520);
  },
};
