'use strict';
/* ============================================================================
 * Награды, ради которых возвращаются. Правила их выдачи — в js/core/rewards.js.
 * ==========================================================================*/

/* «Жар печи»: особые фишки на старте уровня. N побед подряд дают первые N, больше трёх не бывает */
const STREAK_GIFTS = ['wind_arrow', 'steamer_bomb', 'rainbow_lotus'];

/* «Подарок от Бао»: 7 дней по кругу. gifts — бустеры (id из BOOSTERS) */
const DAILY_GIFTS = [
  { coins: 50 },
  { gifts: ['chopsticks'] },
  { coins: 100 },
  { gifts: ['rolling_pin'] },
  { coins: 150 },
  { gifts: ['firework'] },
  { coins: 300, gifts: ['chopsticks', 'rolling_pin', 'firework'], chest: true },
];
