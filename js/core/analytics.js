'use strict';
/* ============================================================================
 * Аналитика. Игра знает только track(событие, параметры). Наружу ничего не уходит:
 * события видны в console.debug, а последние 50 лежат в localStorage.
 *
 * Подключить сервис — одна строка в любом месте после этого файла:
 *   Analytics.sinks.push((event, params) => gtag('event', event, params));        // Google Analytics
 *   Analytics.sinks.push((event, params) => amplitude.track(event, params));      // Amplitude
 *   Analytics.sinks.push((event, params) => navigator.sendBeacon('/events', JSON.stringify({ event, ...params })));
 * Посмотреть накопленное: Analytics.read()
 *
 * События (level_* и buy_moves несут ещё tier: intro | easy | medium | hard | super):
 *   level_start  level, order, moves, streak
 *   level_win    level, order, moves_left, boosters, extra_moves, coins, streak (уже с этой победой)
 *   level_fail   level, order, reason: moves | quit, left, boosters, extra_moves, streak
 *   buy_moves    level, cost, coins (осталось), streak
 *   buy_booster  level, id, cost, coins (осталось). Подаренные бустеры сюда не попадают
 *   daily_claim  day, coins, gifts
 *   streak_lost  level, streak, reason: fail | quit | closed
 * ==========================================================================*/
const Analytics = {
  KEY: 'cloud-bakery-events-v1',
  LIMIT: 50,
  sinks: [(event, params) => console.debug('[track]', event, params)],
  read() {
    try {
      const list = JSON.parse(localStorage.getItem(this.KEY));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  },
  store(event, params) {
    localStorage.setItem(this.KEY, JSON.stringify([...this.read(), { event, at: new Date().toISOString(), v: VERSION, ...params }].slice(-this.LIMIT)));
  },
};
Analytics.sinks.push((event, params) => Analytics.store(event, params));

/* Сбой аналитики не должен мешать игре: каждый получатель изолирован */
function track(event, params = {}) {
  for (const sink of Analytics.sinks) try { sink(event, { ...params }); } catch (e) { /* игра важнее */ }
}
