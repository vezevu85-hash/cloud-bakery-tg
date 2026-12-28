'use strict';
/* Серия побед и ежедневный подарок: правила без интерфейса. Состояние лежит в Save, а значит и в облаке */

/* «Жар печи»: победы подряд. Гаснет при поражении и при выходе из начатого уровня.
 * Пока открыто окно поражения, серия «под угрозой» (risk): её спасают +5 ходов, а закрыть игру вместо выбора — не выход */
const Streak = {
  get count() { return Save.data.streak; },
  get gifts() { return this.giftsFor(this.count); },
  giftsFor: n => STREAK_GIFTS.slice(0, n),
  /* Часть общей записи о победе, см. Match.bank */
  won: () => ({ streak: Save.data.streak + 1, risk: false }),
  threaten() { if (this.count) Save.commit({ risk: true }, true); },
  rescue: () => ({ risk: false }),
  lose(reason) {
    const { streak, level } = Save.data;
    if (!streak) return false;
    Save.commit({ streak: 0, risk: false }, true);
    track('streak_lost', { level, streak, reason });
    return true;
  },
  /* Игру закрыли на окне поражения */
  settle() { if (Save.data.risk) this.lose('closed'); },
  /* «из 1 победы», «из 3 побед», «из 21 победы» */
  text: n => `${n}\u00a0${n % 10 === 1 && n % 100 !== 11 ? 'победы' : 'побед'}`,
};

/* «Подарок от Бао»: раз в календарные сутки по часам устройства. Пропущенный день круг не сбрасывает */
const Daily = {
  stamp(shift = 0) {
    const d = new Date();
    d.setDate(d.getDate() + shift);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  },
  get day() { return Save.data.daily.day; },                         // 0…6 — какая ячейка следующая
  /* Новичок сначала делает первый ход, подарок не должен стоять между ним и игрой */
  get due() {
    const { daily, seenDialogues } = Save.data, today = this.stamp();
    if (!seenDialogues.includes('level_1') && Save.fresh) return false;
    // Часы ушли вперёд и вернулись: сегодня подарка нет, но завтра будет. День разницы бывает и от перелёта
    if (daily.last > this.stamp(1)) Save.commit({ daily: { ...daily, last: today } });
    return Save.data.daily.last < today;
  },
  /* Награда и дата пишутся одной записью. Второй вызов за день вернёт null */
  claim() {
    if (!this.due) return null;
    const { coins, gifts, daily } = Save.data, prize = DAILY_GIFTS[daily.day], stock = { ...gifts };
    for (const id of prize.gifts || []) stock[id] = Math.min(99, stock[id] + 1);
    Save.commit({ coins: coins + (prize.coins || 0), gifts: stock, daily: { day: (daily.day + 1) % DAILY_GIFTS.length, last: this.stamp() } }, true);
    track('daily_claim', { day: daily.day + 1, coins: prize.coins || 0, gifts: (prize.gifts || []).join() });
    return prize;
  },
};
