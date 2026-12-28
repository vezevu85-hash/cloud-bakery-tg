'use strict';
/* ============================================================================
 * SVG-заглушки для ASSETS ('svg:<имя>'). Каждая — отдельная картинка,
 * поэтому замена на .webp ничего не меняет в вёрстке и логике.
 * Когда все спрайты будут готовы, файл можно удалить вместе с ветками 'svg:'.
 * ==========================================================================*/
const PLACEHOLDERS = (() => {
  const INK = '#6a3a35';                       // общий тёплый контур
  const PALETTES = {
    red:    { main: '#d8412f', dark: '#a92c28', light: '#f47a5f', trim: '#ffc93c', trimD: '#e29a1c', soft: '#ffe9c4',
              wood: '#c98647', woodD: '#9c5f30', bloom: '#ffa6bb', bloomD: '#ee7f9d', bloomL: '#ffd5de', glow: '#fff2a8' },
    jade:   { main: '#3fae86', dark: '#26806a', light: '#86dab7', trim: '#fdfaf0', trimD: '#b9d5e4', soft: '#eef8f5',
              wood: '#b5bd84', woodD: '#7f8f58', bloom: '#eef3ff', bloomD: '#b4cdf0', bloomL: '#ffffff', glow: '#e4fff0' },
    broken: { main: '#a8a09f', dark: '#857c7e', light: '#c2bbb8', trim: '#cbc4bd', trimD: '#a39a95', soft: '#d6d0ca',
              wood: '#a99d92', woodD: '#867a72', bloom: '#bdb5b3', bloomD: '#a09796', bloomL: '#d0c9c6', glow: '#6d6466' },
  };

  const svg = (w, h, body, stroke = 4) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
    `<g stroke="${INK}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round" fill="none">${body}</g></svg>`;
  const flat = body => `<g stroke="none">${body}</g>`;
  const puffs = (list, fill, extra = '') =>
    list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`).join('');
  /* Облако: сначала общий контур, потом заливка поверх, чтобы не было внутренних линий */
  const cloud = (list, fill, w = 4) => puffs(list, INK, `stroke-width="${w * 2}"`) + flat(puffs(list, fill));
  const dust = (x, y) => flat(`<g opacity=".85">${puffs([[x, y, 9], [x + 12, y + 3, 7], [x - 11, y + 4, 6]], '#e6e0da')}</g>`);

  const art = {};

  /* ---------- Фишки 100×100 ---------- */
  art['tile-bao'] = svg(100, 100, `
    <path d="M10 62C9 38 30 24 43 20Q50 8 57 20C70 24 91 38 90 62C89 82 70 89 50 89S11 82 10 62Z" fill="#fff8ea"/>
    ${flat('<path d="M12.500 64C22 78 38 80 50 80S78 78 87.500 64C86 81 68 86.500 50 86.500S14 81 12.500 64Z" fill="#f0d5b6"/>')}
    <path d="M50 21Q48 34 37 41M50 21Q51 34 63 41M44 23Q36 28 28 34M56 23Q64 28 72 34" stroke-width="3" stroke="#d9ab86"/>
    ${flat('<circle cx="26" cy="64" r="6" fill="#ffb3a1"/><circle cx="74" cy="64" r="6" fill="#ffb3a1"/>' +
           `<circle cx="37" cy="56" r="4.500" fill="${INK}"/><circle cx="63" cy="56" r="4.500" fill="${INK}"/>`)}
    <path d="M44 63Q50 69 56 63" stroke-width="3.500"/>`);

  art['tile-tea'] = svg(100, 100, `
    <path d="M74 42C98 34 99 72 72 72" stroke-width="13"/><path d="M74 42C98 34 99 72 72 72" stroke="#2f9a72" stroke-width="6"/>
    <path d="M26 66C14 62 14 46 5 40L16 34C24 40 24 48 32 50Z" fill="#37a87d"/>
    <path d="M50 30C74 30 84 46 82 62C80 80 68 88 50 88S20 80 18 62C16 46 26 30 50 30Z" fill="#4cc393"/>
    ${flat('<path d="M20 64C28 76 40 78 52 78S74 74 80 64C77 79 66 86 50 86S23 79 20 64Z" fill="#2f9a72"/><path d="M28 48Q32 38 43 36" stroke="#c4f5de" stroke-width="6"/>')}
    <path d="M31 33Q50 20 69 33Q50 41 31 33Z" fill="#7fe0b6"/><circle cx="50" cy="19" r="6.500" fill="#ffd257"/>
    <path d="M50 70V58M50 62Q41 62 40 54Q49 53 50 62Q51 53 60 54Q59 62 50 62" stroke="#eafff4" stroke-width="3.500"/>`);

  art['tile-mandarin'] = svg(100, 100, `
    <path d="M50 24C78 20 91 38 90 56C89 78 70 89 50 89S11 78 10 56C9 38 22 20 50 24Z" fill="#ff9230"/>
    ${flat('<path d="M12.500 60C22 76 38 79 52 79S80 74 87.500 60C85 78 68 86.500 50 86.500S15 78 12.500 60Z" fill="#e66a1b"/><path d="M22 48Q26 36 38 33" stroke="#ffd59a" stroke-width="7"/>' +
           '<g fill="#e66a1b"><circle cx="62" cy="46" r="2.500"/><circle cx="72" cy="56" r="2.500"/><circle cx="56" cy="60" r="2.500"/></g>')}
    <path d="M50 27C50 10 66 4 84 10C80 26 66 32 50 27Z" fill="#6cc24a"/><path d="M52 26Q64 20 74 14" stroke-width="3"/>
    <path d="M50 28Q46 20 40 16" stroke-width="5"/>`);

  art['tile-lantern'] = svg(100, 100, `
    <path d="M50 4V14M50 84V95M43 86V93M57 86V93" stroke-width="4"/>
    <path d="M34 20H66C88 28 90 42 90 50S88 72 66 80H34C12 72 10 58 10 50S12 28 34 20Z" fill="#ffcb38"/>
    ${flat('<path d="M12.500 54C16 66 26 70 50 70S84 66 87.500 54C87 66 80 73 66 78H34C20 73 13 66 12.500 54Z" fill="#eda321"/><path d="M22 44Q24 34 33 29" stroke="#fff3bd" stroke-width="6"/>')}
    <path d="M38 21Q26 50 38 79M62 21Q74 50 62 79" stroke="#d98a16" stroke-width="3.500"/>
    <rect x="32" y="12" width="36" height="10" rx="4" fill="#d8412f"/><rect x="32" y="78" width="36" height="10" rx="4" fill="#d8412f"/>
    <path d="M50 38L60 50L50 62L40 50Z" fill="#d8412f" stroke-width="3"/>`);

  art['tile-lotus'] = svg(100, 100, `
    <path d="M50 80C22 84 6 70 4 50C20 48 38 56 50 80Z" fill="#3f94dc"/><path d="M50 80C78 84 94 70 96 50C80 48 62 56 50 80Z" fill="#3f94dc"/>
    <path d="M50 82C28 74 16 52 20 28C38 34 50 54 50 82Z" fill="#66b9f3"/><path d="M50 82C72 74 84 52 80 28C62 34 50 54 50 82Z" fill="#66b9f3"/>
    <path d="M50 84C32 66 32 34 50 12C68 34 68 66 50 84Z" fill="#a9defd"/>
    ${flat('<path d="M50 80C62 64 63 38 51 18C57 38 57 62 50 80Z" fill="#66b9f3"/>')}
    <path d="M26 82Q50 96 74 82Q62 74 50 80Q38 74 26 82Z" fill="#ffd257"/>`);

  /* ---------- Облако муки ---------- */
  const flourCells = [[24, 26, 20], [54, 20, 18], [78, 30, 18], [20, 58, 18], [82, 62, 18], [30, 80, 18], [58, 80, 20], [80, 80, 14], [50, 50, 32]];
  /* Светлое пушистое кольцо, а середина чуть голубее, чтобы белая булочка читалась */
  const flour = (halo, rim, extra) => svg(100, 100, `<defs><radialGradient id="g"><stop offset=".55" stop-color="#fff" stop-opacity="${halo}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>` + flat(
    '<rect width="100" height="100" fill="url(#g)"/>' + puffs(flourCells.map(([x, y, r]) => [x, y + 4, r]), '#c9cfe6') +
    puffs(flourCells, '#ffffff') + `<circle cx="50" cy="50" r="30" fill="${rim}"/>` + extra));
  art['flour-1'] = flour(.55, '#dbe5f6', '');
  art['flour-2'] = flour(.95, '#c6d4ee', puffs([[14, 82, 15], [34, 90, 13], [86, 82, 15], [66, 90, 13], [12, 16, 12], [88, 16, 12]], '#c9cfe6') +
    puffs([[14, 79, 15], [34, 87, 13], [86, 79, 15], [66, 87, 13], [12, 13, 12], [88, 13, 12]], '#ffffff'));

  /* ---------- Глазурь: полупрозрачная корочка поверх фишки ---------- */
  const DRIP = 'M14 6H86Q95 6 95 16V76Q95 88 87 88T78 79Q76 71 70 73T63 86Q61 96 53 96T44 84Q43 75 36 76T28 84Q26 92 17 91T5 78V16Q5 6 14 6Z';
  const glaze = (alpha, edge, extra) => svg(100, 100, `
    <path d="${DRIP}" fill="#ff8fc4" fill-opacity="${alpha}" stroke="#a8336f" stroke-width="7"/>
    <path d="${DRIP}" stroke="${edge}" stroke-width="3.5"/>
    <path d="M15 34V24Q15 15 25 15H42" stroke="#fff" stroke-width="7"/><path d="M54 15H60" stroke="#fff" stroke-width="7"/>
    <path d="M85 50V68" stroke="#fff" stroke-opacity=".8" stroke-width="5"/>${extra}`);
  art['glaze-1'] = glaze(.2, '#ffd3e8', '');

  /* ---------- Бамбуковая пароварка: ящик с плетёной решёткой ---------- */
  const steamerBox = (rim, extra) => svg(100, 100, `
    <rect x="5" y="5" width="90" height="90" rx="20" fill="${rim}" stroke-width="6"/>
    <rect x="17" y="17" width="66" height="66" rx="10" fill="#7a4524" stroke-width="4"/>
    ${[30, 50, 70].map(x => `<path d="M${x} 19V81" stroke-width="13"/><path d="M${x} 19V81" stroke="#e8b766" stroke-width="8"/>`).join('')}
    ${[30, 50, 70].map(y => `<path d="M19 ${y}H81" stroke-width="13"/><path d="M19 ${y}H81" stroke="#f6d088" stroke-width="8"/>`).join('')}
    <path d="M22 11H60" stroke="#fff3cd" stroke-width="4"/>${extra}`);
  const CRACK = 'M8 40L26 46L34 34L50 52L46 68L62 76L66 93M50 52L68 42L72 24L88 16';
  art['steamer-1'] = steamerBox('#dfa353', '');
  art['steamer-cracked'] = steamerBox('#dfa353', `
    <path d="${CRACK}" stroke="#4a221c" stroke-width="9"/><path d="M8 42L26 48L34 36" stroke="#fff3cd" stroke-width="2.5"/>
    <path d="M78 95L95 78V88Q95 95 88 95Z" fill="#7a4524" stroke-width="4"/>`);

  /* ---------- Предметы спуска ---------- */
  const halo = (body, id) => svg(100, 100, `<defs><radialGradient id="${id}"><stop offset=".35" stop-color="#fff3a8"/><stop offset="1" stop-color="#ffc93c" stop-opacity="0"/></radialGradient></defs>
    ${flat(`<circle cx="50" cy="50" r="50" fill="url(#${id})"/>`)}${body}`);
  art.kai_letter = halo(`
    <path d="M10 26H90V78H10Z" fill="#fff3d6" stroke-width="6"/><path d="M11 77L40 50M89 77L60 50" stroke-width="4"/>
    <path d="M10 26L50 58L90 26Z" fill="#ffe0a0" stroke-width="5"/><path d="M14 72V31M86 72V31" stroke="#2f6ea5" stroke-width="5" stroke-dasharray="6 9"/>
    <circle cx="50" cy="55" r="14" fill="#d8412f" stroke-width="5"/><path d="M44 57Q50 45 56 57Q50 62 44 57" stroke="#ffd9a8" stroke-width="3.5"/>`, 'k');
  art.recipe_scroll = halo(`
    <path d="M22 20H78V80H22Z" fill="#fff0c2" stroke-width="6"/><path d="M34 38H66M34 50H66M34 62H54" stroke="#c0842f" stroke-width="5"/>
    <rect x="12" y="10" width="76" height="17" rx="8.5" fill="#ffc93c" stroke-width="6"/><rect x="12" y="73" width="76" height="17" rx="8.500" fill="#ffc93c" stroke-width="6"/>
    <path d="M22 16H50M22 79H50" stroke="#fff3b8" stroke-width="4"/><path d="M71 48L78 56L88 58L81 65L82 75L73 70L64 75L65 65L58 58L68 56Z" fill="#d8412f" stroke-width="4"/>`, 's');
  art['exit-arrow'] = svg(100, 100, '<path d="M50 90L12 46H34V12H66V46H88Z" fill="#ffc93c" stroke-width="10"/>');

  /* ---------- Приятные мелочи ---------- */
  art.shop_bow = svg(120, 80, `<path d="M52 44L40 76L56 66L62 74L66 44ZM68 44L80 76L66 66Z" fill="#a92c28"/><path d="M56 36Q28 2 8 14Q2 40 12 62Q34 66 56 46ZM64 36Q92 2 112 14Q118 40 108 62Q86 66 64 46Z" fill="#d8412f"/>
    <path d="M18 24Q34 24 48 38M102 24Q86 24 72 38" stroke="#f47a5f" stroke-width="5"/><rect x="49" y="28" width="22" height="26" rx="9" fill="#ffc93c"/>`);
  art.shop_frame = svg(100, 100, `<rect x="8" y="8" width="84" height="84" rx="20" fill="#3fae86" stroke-width="6"/><rect x="16" y="16" width="68" height="68" rx="13" stroke="#e4fff0" stroke-width="4"/>
    <rect x="24" y="24" width="52" height="52" rx="8" fill="#235a55" stroke-width="5"/>${flat('<rect x="27" y="27" width="23" height="23" fill="#2d6d65"/><rect x="50" y="50" width="23" height="23" fill="#2d6d65"/>')}`);
  art.shop_night = svg(100, 100, `<circle cx="50" cy="50" r="42" fill="#34437f" stroke-width="6"/><path d="M58 22A30 30 0 1 0 78 62A25 25 0 0 1 58 22Z" fill="#ffe89a" stroke-width="4"/>${flat('<g fill="#fff"><circle cx="72" cy="34" r="4"/><circle cx="82" cy="50" r="3"/><circle cx="24" cy="30" r="3"/></g>')}`);

  /* ---------- Особые фишки и бустеры 100×100 ---------- */
  art.wind_arrow = svg(100, 100, `<path d="M4 50L32 22V38H68V22L96 50L68 78V62H32V78Z" fill="#e2b45f"/><path d="M14 70Q40 92 62 72T92 74M12 30Q36 10 56 28T90 24" stroke="#7fdfe3" stroke-width="6"/>`);
  art.steamer_bomb = svg(100, 100, `<path d="M10 46V76Q50 98 90 76V46Z" fill="#d79a4c"/><ellipse cx="50" cy="46" rx="40" ry="18" fill="#f0c67d"/><circle cx="50" cy="45" r="6" fill="#ff8a2b"/><path d="M66 40Q70 22 80 20" stroke-width="5"/><path d="M80 6L84 16L95 18L85 24L86 34L78 27L69 30L74 20L68 12L78 14Z" fill="#ffc93c" stroke-width="3"/>${cloud([[26, 20, 9], [38, 16, 10]], '#ffffff', 3)}`);
  art.rainbow_lotus = art['tile-lotus'].replaceAll('#3f94dc', '#a7c8ff').replaceAll('#66b9f3', '#ffb8e2').replaceAll('#a9defd', '#fff3a6');
  art.chopsticks = svg(100, 100, `${[0, 16].map(d => `<path d="M${14 + d} 90L${70 + d} 10" stroke-width="13"/><path d="M${14 + d} 90L${70 + d} 10" stroke="#ecc27a" stroke-width="6"/><path d="M${42 + d} 50L${70 + d} 10" stroke="#d8412f" stroke-width="6"/>`).join('')}`);
  art.rolling_pin = svg(100, 100, '<path d="M12 88L88 12" stroke-width="16"/><path d="M12 88L88 12" stroke="#b97843" stroke-width="8"/><path d="M30 70L70 30" stroke-width="34"/><path d="M30 70L70 30" stroke="#ecc27a" stroke-width="26"/>');
  art.firework = svg(100, 100, '<path d="M34 70Q20 74 20 90" stroke-width="4"/><path d="M26 56L56 26L74 44L44 74Z" fill="#d8412f"/><path d="M50 20L88 12L80 50Z" fill="#f47a5f"/><path d="M36 46L54 64" stroke="#ffc93c" stroke-width="6"/>');
  art.sky = svg(90, 160, flat('<rect width="90" height="160" fill="#a9dbf6"/>'));

  /* ---------- Бао 200×240 ---------- */
  const EYES = {
    normal: `${flat(`<circle cx="74" cy="112" r="7" fill="#fff"/><circle cx="126" cy="112" r="7" fill="#fff"/><circle cx="75" cy="113" r="4.500" fill="#2c2530"/><circle cx="125" cy="113" r="4.500" fill="#2c2530"/>`)}
             <path d="M90 137Q95 142 100 137Q105 142 110 137"/>`,
    happy:  `<path d="M66 114Q74 104 82 114M118 114Q126 104 134 114" stroke="#fff" stroke-width="5"/>
             <path d="M88 135Q100 139 112 135Q110 152 100 152T88 135Z" fill="#c4413a"/>`,
    sad:    `${flat(`<circle cx="74" cy="114" r="8" fill="#fff"/><circle cx="126" cy="114" r="8" fill="#fff"/><circle cx="76" cy="117" r="4.500" fill="#2c2530"/><circle cx="124" cy="117" r="4.500" fill="#2c2530"/>`)}
             <path d="M91 143Q100 135 109 143M62 88L78 84M138 88L122 84"/><path d="M146 122Q154 134 146 138T146 122" fill="#8fd4f7" stroke-width="2.500"/>`,
  };
  const FUR = '#40383f';
  const bao = mood => svg(200, 240, `
    <ellipse cx="66" cy="226" rx="24" ry="12" fill="${FUR}"/><ellipse cx="134" cy="226" rx="24" ry="12" fill="${FUR}"/>
    <ellipse cx="100" cy="190" rx="60" ry="42" fill="#fffaf0"/>
    <path d="M62 164Q100 180 138 164L148 212Q100 236 52 212Z" fill="#d8412f"/>
    ${flat('<path d="M54 204Q100 226 146 204L147 211Q100 234 53 211Z" fill="#a92c28"/>')}
    <circle cx="100" cy="198" r="15" fill="#ffc93c" stroke-width="3"/>${flat('<circle cx="106" cy="194" r="11" fill="#d8412f"/>')}
    ${mood === 'happy'
      ? `<path d="M48 172Q18 158 20 130Q34 122 42 134Q46 152 66 160Z" fill="${FUR}"/><path d="M152 172Q182 158 180 130Q166 122 158 134Q154 152 134 160Z" fill="${FUR}"/>`
      : `<path d="M52 164Q24 184 34 208Q48 214 54 202Q56 186 70 178Z" fill="${FUR}"/><path d="M148 164Q176 184 166 208Q152 214 146 202Q144 186 130 178Z" fill="${FUR}"/>`}
    <circle cx="42" cy="78" r="19" fill="${FUR}"/><circle cx="158" cy="78" r="19" fill="${FUR}"/>
    <path d="M30 118C30 82 60 62 100 62S170 82 170 118S142 170 100 170S30 154 30 118Z" fill="#fffaf0"/>
    ${flat('<path d="M33 126C44 150 70 158 100 158S156 150 167 126C164 152 138 167.500 100 167.500S36 152 33 126Z" fill="#ecd9c6"/>' +
      `<ellipse cx="72" cy="114" rx="17" ry="20" transform="rotate(24 72 114)" fill="${FUR}"/><ellipse cx="128" cy="114" rx="17" ry="20" transform="rotate(-24 128 114)" fill="${FUR}"/>` +
      '<ellipse cx="50" cy="138" rx="10" ry="7" fill="#ffb3a1"/><ellipse cx="150" cy="138" rx="10" ry="7" fill="#ffb3a1"/>')}
    ${EYES[mood]}<ellipse cx="100" cy="129" rx="8" ry="5.500" fill="${FUR}"/>
    ${cloud([[70, 38, 20], [100, 26, 24], [130, 38, 20], [100, 44, 26]], '#ffffff')}
    ${flat('<path d="M58 48Q100 62 142 48Q130 60 100 60T58 48Z" fill="#dbe8f3"/>')}
    <path d="M62 56Q100 46 138 56L136 76Q100 66 64 76Z" fill="#d8412f"/>${flat('<circle cx="100" cy="62" r="5" fill="#ffc93c"/>')}`);
  for (const m of ['normal', 'happy', 'sad']) art[`bao-${m}`] = bao(m);

  /* ---------- Юэ 200×240 ---------- */
  const YUE_FACE = {
    normal: `<path d="M62 122L86 129M138 122L114 129" stroke-width="6"/>${flat(`<circle cx="77" cy="138" r="8" fill="${INK}"/><circle cx="123" cy="138" r="8" fill="${INK}"/><circle cx="80" cy="135" r="2.500" fill="#fff"/><circle cx="126" cy="135" r="2.500" fill="#fff"/>`)}
             <path d="M91 161Q100 154 109 161"/>`,
    happy:  `<path d="M67 138Q77 126 87 138M113 138Q123 126 133 138" stroke-width="5"/><path d="M89 155Q100 168 111 155"/>`,
    sad:    `${flat(`<circle cx="77" cy="137" r="11" fill="${INK}"/><circle cx="123" cy="137" r="11" fill="${INK}"/><circle cx="81" cy="133" r="4" fill="#fff"/><circle cx="127" cy="133" r="4" fill="#fff"/>`)}
             <path d="M64 120L82 115M136 120L118 115"/><ellipse cx="100" cy="162" rx="6" ry="7" fill="#c4413a"/>`,
  };
  const yue = mood => svg(200, 240, `
    <path d="M70 100C48 70 46 22 62 10C82 14 92 60 90 96Z" fill="#f2effb"/><path d="M130 100C152 70 154 22 138 10C118 14 108 60 110 96Z" fill="#f2effb"/>
    ${flat('<path d="M73 84C62 62 60 36 65 26C74 36 82 62 81 84Z" fill="#ffc4c9"/><path d="M127 84C138 62 140 36 135 26C126 36 118 62 119 84Z" fill="#ffc4c9"/>')}
    <ellipse cx="100" cy="206" rx="46" ry="28" fill="#f2effb"/>
    <ellipse cx="74" cy="230" rx="20" ry="8" fill="#f2effb"/><ellipse cx="126" cy="230" rx="20" ry="8" fill="#f2effb"/>
    <path d="M36 138C36 106 64 92 100 92S164 106 164 138S136 184 100 184S36 170 36 138Z" fill="#fbf9ff"/>
    ${flat('<path d="M39 146C50 166 74 172 100 172S150 166 161 146C158 168 134 181.500 100 181.500S42 168 39 146Z" fill="#d9d2ee"/><ellipse cx="56" cy="156" rx="9" ry="6" fill="#ffb9c0"/><ellipse cx="144" cy="156" rx="9" ry="6" fill="#ffb9c0"/>')}
    ${YUE_FACE[mood]}<path d="M95 147H105L100 152Z" fill="#ee7f9d" stroke-width="3"/>
    <path d="M92 104A11 11 0 1 0 110 116A13 13 0 0 1 92 104Z" fill="#ffc93c" stroke-width="3"/>
    <path d="M60 178Q100 198 140 178L143 192Q100 212 57 192Z" fill="#3fae86"/><path d="M122 192L136 222L116 218L112 197Z" fill="#3fae86"/>`);
  for (const m of ['normal', 'happy', 'sad']) art[`yue-${m}`] = yue(m);

  /* ---------- Объекты меты. ok = отремонтировано ---------- */
  const lanterns = (p, ok) => {
    const spots = [[30, 14, 0], [82, 24, 0], [133, 28, 0], [184, 24, 0], [236, 14, 0]];
    const one = ([x, y], i) => {
      if (!ok && (i === 1 || i === 4)) return `<path d="M${x} ${y}v12" stroke-width="2.500"/>`;
      const alt = i % 2, body = alt ? p.trim : p.main, shade = alt ? p.trimD : p.dark, cap = alt ? p.main : p.trim;
      const tilt = ok ? 0 : [18, 0, -26, 14, 0][i];
      return `<g transform="rotate(${tilt} ${x} ${y}) translate(${x} ${y})">
        <path d="M0 0V7M0 41V50" stroke-width="2.500"/>
        <path d="M-9 8H9C19 13 20 20 20 24S19 36 9 40H-9C-19 36 -20 28 -20 24S-19 13 -9 8Z" fill="${body}"/>
        ${flat(`<path d="M-18.5 27Q0 36 18.5 27Q17 35 9 38.500H-9Q-17 35 -18.5 27Z" fill="${shade}"/>${ok ? `<ellipse cx="0" cy="21" rx="8" ry="9" fill="${p.glow}" opacity=".8"/>` : ''}`)}
        <path d="M-10 7H10M-10 41H10" stroke-width="6"/><path d="M-9 7H9M-9 41H9" stroke="${cap}" stroke-width="2.500"/>
        ${ok ? '' : '<path d="M-6 14L2 22L-4 28L5 34" stroke-width="2.500"/>'}</g>`;
    };
    return svg(266, 82, `<path d="M4 4Q133 52 262 4" stroke-width="3"/>${spots.map(one).join('')}${ok ? '' : dust(134, 70)}`, 3);
  };

  const stove = (p, ok) => svg(122, 142, `
    ${ok ? '<g stroke="#ffffff" stroke-width="5" opacity=".9"><path d="M44 20Q36 12 44 4M62 16Q54 9 62 2M80 20Q72 12 80 4"/></g>' : ''}
    <path d="M8 74H114L110 134Q61 142 12 134Z" fill="${p.main}"/>
    ${flat(`<path d="M94 76H112L108.500 132.500Q98 135 90 136Z" fill="${p.dark}"/><path d="M18 92H34M20 108H32M84 92H94M20 124H34" stroke="${p.light}" stroke-width="4"/>`)}
    <rect x="3" y="66" width="116" height="14" rx="6" fill="${p.trim}"/>
    <path d="M38 134V112C38 90 84 90 84 112V134Z" fill="#4a2b2e"/>
    ${ok ? `${flat('<path d="M44 132C40 114 54 114 56 100C66 106 64 112 70 112C80 116 80 126 77 132Z" fill="#ff8a2b"/><path d="M53 132C52 122 60 120 61 112C70 120 70 126 68 132Z" fill="#ffe066"/>')}`
         : `<path d="M46 130L74 124M48 124L72 131" stroke="#857c7e" stroke-width="6"/>`}
    <g transform="${ok ? '' : 'rotate(-13 60 66)'}">
      <rect x="28" y="46" width="66" height="20" rx="5" fill="${p.wood}"/><path d="M30 56H92" stroke="${p.woodD}" stroke-width="3"/>
      <rect x="31" y="28" width="60" height="19" rx="5" fill="${p.wood}"/><path d="M33 38H89" stroke="${p.woodD}" stroke-width="3"/>
      ${ok ? cloud([[45, 25, 9], [61, 22, 10], [77, 25, 9]], '#fff8ea', 3) : ''}
    </g>
    ${ok ? '' : `<path d="M22 80L34 98L26 112M98 82L90 100L100 116" stroke-width="3"/>${dust(20, 130)}${dust(100, 62)}`}`);

  const teaTable = (p, ok) => svg(140, 104, `
    <ellipse cx="22" cy="84" rx="19" ry="10" fill="${p.trimD}"/><ellipse cx="118" cy="84" rx="19" ry="10" fill="${p.trimD}"/>
    <ellipse cx="22" cy="79" rx="19" ry="10" fill="${p.trim}"/><ellipse cx="118" cy="79" rx="19" ry="10" fill="${p.trim}"/>
    <g transform="${ok ? '' : 'rotate(9 70 80)'}">
      <path d="M36 62L30 95H42L48 66M104 62L110 95H98L92 66" fill="${p.dark}"/>
      <path d="M14 54V62Q70 86 126 62V54Z" fill="${p.dark}"/>
      <ellipse cx="70" cy="54" rx="56" ry="18" fill="${p.main}"/>${flat(`<ellipse cx="70" cy="52" rx="46" ry="12" fill="${p.light}"/>`)}
      ${ok ? `<path d="M90 32C104 28 104 48 88 46" stroke-width="4"/>
        <path d="M52 40L41 30L48 27L58 34Z" fill="${p.trim}"/>
        <path d="M71 22C88 22 92 33 91 40S82 53 71 53S51 48 51 40S54 22 71 22Z" fill="${p.trim}"/>
        ${flat(`<path d="M53 43Q71 51 89 43Q86 51 71 51T53 43Z" fill="${p.trimD}"/>`)}
        <path d="M59 24Q71 16 83 24Z" fill="${p.main}"/><circle cx="71" cy="14" r="4" fill="${p.main}"/>
        <path d="M24 46H42Q41 58 33 58T24 46ZM100 48H118Q117 60 109 60T100 48Z" fill="#fff" stroke-width="3"/>
        <path d="M30 40Q27 35 30 30M109 42Q106 37 109 32" stroke="#fff" stroke-width="3"/>`
      : `<path d="M32 48H50L46 57L40 54L36 60Z" fill="${p.trim}" stroke-width="3"/><path d="M76 44L84 54L78 62M96 46L88 56" stroke-width="3"/>`}
    </g>${ok ? '' : dust(98, 48) + dust(28, 92)}`);

  const bridge = (p, ok) => {
    const deck = (x1, x2) => {
      const y = x => 62 - 36 * Math.sin(Math.PI * x / 180);
      let s = '';
      for (let x = x1; x < x2; x += 14) {
        s += `<path d="M${x} ${y(x)}L${x + 13} ${y(x + 13)}L${x + 13} ${y(x + 13) + 22}L${x} ${y(x) + 22}Z" fill="${(x / 14) % 2 < 1 ? p.wood : p.trim}"/>`;
      }
      return s;
    };
    const rail = ok
      ? `<path d="M8 40Q90 -34 172 40" stroke-width="11"/><path d="M8 40Q90 -34 172 40" stroke="${p.main}" stroke-width="5"/>`
      : `<path d="M8 40Q36 14 58 8M126 10Q154 22 172 40" stroke-width="11"/><path d="M8 40Q36 14 58 8M126 10Q154 22 172 40" stroke="${p.main}" stroke-width="5"/>`;
    const posts = (ok ? [10, 50, 90, 130, 170] : [10, 50, 130, 170]).map(x => {
      const top = 40 - 38 * Math.sin(Math.PI * (x - 8) / 164);
      return `<path d="M${x} ${top}V${top + 34}" stroke-width="10"/><path d="M${x} ${top}V${top + 34}" stroke="${p.trim}" stroke-width="4"/>`;
    }).join('');
    return svg(180, 96, `${ok ? deck(4, 172) : deck(4, 60) + deck(130, 172) + `<path d="M70 66L88 82L82 88L64 72ZM106 60L118 80L110 84L98 64Z" fill="${p.wood}"/>`}
      ${posts}${rail}${ok ? '' : dust(40, 74) + dust(146, 76)}`, 3.5);
  };

  const sakura = (p, ok) => {
    const crown = [[40, 74, 28], [74, 44, 34], [108, 70, 30], [30, 108, 22], [116, 106, 24], [74, 92, 40]];
    const petals = [[40, 66], [66, 34], [92, 58], [108, 88], [54, 98], [84, 110], [30, 104], [72, 72]];
    return svg(146, 236, `
      <path d="M60 222C68 184 58 160 44 128L52 122Q64 142 70 148Q70 120 66 96H80Q80 124 84 144Q94 128 104 118L112 124C94 150 88 186 98 222Z" fill="${ok ? '#9a5f45' : p.woodD}"/>
      ${flat(`<path d="M82 160Q82 196 95 220H84Q74 190 82 160Z" fill="${ok ? '#74432f' : p.dark}"/>`)}
      ${ok ? cloud(crown, p.bloom) + flat(
          puffs([[108, 82, 18], [116, 112, 18], [76, 108, 26], [34, 112, 16]], p.bloomD) +
          puffs([[70, 38, 24], [38, 68, 19], [100, 62, 18], [66, 80, 24]], p.bloomL) +
          petals.map(([x, y]) => `<g transform="translate(${x} ${y})">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="0" cy="-5" rx="3.400" ry="5" transform="rotate(${a})" fill="${p.main === '#3fae86' ? '#7fb4ea' : '#ffffff'}"/>`).join('')}<circle r="2.500" fill="#ffc93c"/></g>`).join(''))
        : `<path d="M48 126Q30 106 24 78M66 100Q56 70 62 34M78 100Q88 72 82 46M108 120Q122 102 122 76M36 104Q22 100 14 104M60 66Q46 58 42 46M116 98Q130 92 136 96" stroke-width="7"/>
           ${flat(`<path d="M24 78l-7-6l8-3zM82 46l7-8l2 10zM136 96l6-7l2 9z" fill="${p.bloom}"/>`)}`}
      <path d="M36 208H122L112 232H46Z" fill="${p.main}"/>${flat(`<path d="M102 210H119L110 230H98Z" fill="${p.dark}"/>`)}
      <rect x="30" y="200" width="98" height="13" rx="5" fill="${p.trim}"/>
      ${ok ? '' : `<path d="M66 214L74 222L68 231" stroke-width="3"/>${dust(56, 200)}`}`);
  };

  const META = { lanterns, stove, tea_table: teaTable, bridge, sakura };
  for (const [id, draw] of Object.entries(META))
    for (const [style, p] of Object.entries(PALETTES)) art[`${id}-${style}`] = draw(p, style !== 'broken');

  /* ---------- Чайный домик на облаке 390×560 ---------- */
  const roof = (y, w, h, fill, shade) => {                       // крыша с загнутыми краями
    const L = 195 - w / 2, R = 195 + w / 2;
    const tiles = Array.from({ length: Math.round(w / 24) - 3 }, (_, i, n = Math.round(w / 24) - 4) => {
      const t = (i + .5) / (n + 1), top = L + w * .2 + t * w * .6, bot = L + 18 + t * (w - 36);
      return `<path d="M${top} ${y + 5}Q${top + (bot - top) * .3} ${y + h * .6} ${bot} ${y + h - 6}"/>`;
    }).join('');
    return `<path d="M${L + w * .19} ${y}H${R - w * .19}Q${R - w * .12} ${y + h * .7} ${R + 6} ${y + h - 14}Q${R + 4} ${y + h + 4} ${R - 18} ${y + h}H${L + 18}Q${L - 4} ${y + h + 4} ${L - 6} ${y + h - 14}Q${L + w * .12} ${y + h * .7} ${L + w * .19} ${y}Z" fill="${fill}"/>
      <g stroke="${shade}" stroke-width="3">${tiles}</g>
      <path d="M${L + 10} ${y + h - 1}H${R - 10}" stroke-width="10"/><path d="M${L + 10} ${y + h - 1}H${R - 10}" stroke="#ffc93c" stroke-width="4"/>
      <path d="M${L + w * .17} ${y}H${R - w * .17}" stroke-width="13"/><path d="M${L + w * .17} ${y}H${R - w * .17}" stroke="${shade}" stroke-width="6"/>`;
  };
  const windowRound = x => `<circle cx="${x}" cy="272" r="25" fill="#ffe39a"/><path d="M${x - 25} 272H${x + 25}M${x} 247V297M${x - 18} 254Q${x} 272 ${x - 18} 290M${x + 18} 254Q${x} 272 ${x + 18} 290" stroke="#a92c28" stroke-width="3"/><circle cx="${x}" cy="272" r="25" stroke-width="7"/><circle cx="${x}" cy="272" r="25" stroke="#d8412f" stroke-width="3"/>`;
  art.island = svg(390, 560, `
    ${flat(puffs([[60, 466, 60], [140, 490, 66], [235, 490, 68], [325, 466, 60], [195, 450, 90]], '#a9d3ee'))}
    ${flat(puffs([[34, 426, 32], [90, 462, 48], [165, 482, 52], [245, 484, 52], [312, 456, 46], [360, 422, 28]], '#fff6e6'))}
    ${flat(puffs([[80, 450, 38], [160, 464, 42], [246, 466, 42], [310, 444, 36], [40, 418, 24], [352, 414, 22]], '#ffffff'))}
    <path d="M34 326H356L384 420Q195 462 6 420Z" fill="#edb77b"/>
    ${flat('<path d="M8.500 416Q195 458 381.500 416L383 419Q195 460 7 419Z" fill="#b97843"/>')}
    <path d="M28 348H362M20 372H370M13 397Q195 420 377 397" stroke="#cf9254" stroke-width="3"/>
    <path d="M6 420Q195 462 384 420V434Q195 478 6 434Z" fill="#c4824a"/>
    <rect x="138" y="84" width="114" height="52" fill="#fff1d6"/><path d="M150 100H240V126H150ZM180 100V126M210 100V126" fill="#ffe39a" stroke="#a92c28" stroke-width="3"/>
    ${roof(38, 190, 56, '#e0503c', '#a92c28')}
    <path d="M186 30A15 15 0 1 0 206 14A19 19 0 0 1 186 30Z" fill="#ffc93c" stroke-width="3"/>
    <rect x="74" y="190" width="242" height="140" fill="#fff1d6"/>
    ${flat('<path d="M76 192H314V216H76Z" fill="#e9c79f"/>')}
    ${windowRound(110)}${windowRound(280)}
    <path d="M148 330V236H242V330Z" fill="#ffcf78"/><path d="M148 330V236H172V330ZM218 330V236H242V330Z" fill="#fff8ea"/>
    <path d="M160 238V328M150 268H170M150 298H170M230 238V328M220 268H240M220 298H240" stroke="#a92c28" stroke-width="3"/>
    ${flat('<path d="M174 240H216V328H174Z" fill="#8f4a35"/><path d="M174 296H216V328H174Z" fill="#a85c40"/>')}
    <path d="M148 330V236H242V330"/>
    ${[74, 136, 246, 308].map(x => `<rect x="${x}" y="196" width="10" height="136" fill="#d8412f" stroke-width="3"/>`).join('')}
    ${roof(130, 322, 72, '#e0503c', '#a92c28')}
    <rect x="162" y="150" width="66" height="34" rx="6" fill="#8f2e2a"/><rect x="167" y="155" width="56" height="24" rx="4" stroke="#ffc93c" stroke-width="2.500"/>
    <path d="M184 172C184 163 191 161 195 158C199 161 206 163 206 172Q195 178 184 172Z" fill="#fff8ea" stroke-width="2.500"/>
    <path d="M62 332H328" stroke-width="9"/><path d="M62 332H328" stroke="#fff1d6" stroke-width="3"/>`);

  art.cloud = svg(240, 110, flat(
    puffs([[48, 76, 30], [92, 56, 42], [146, 50, 38], [192, 74, 30]], '#f7dfc8') + '<rect x="46" y="70" width="148" height="36" rx="18" fill="#f7dfc8"/>' +
    puffs([[50, 68, 26], [92, 48, 38], [146, 42, 34], [188, 66, 25]], '#fff8ec') + '<rect x="46" y="58" width="146" height="35" rx="17" fill="#fff8ec"/>'));

  /* ---------- Иконки интерфейса ---------- */
  const heart = fill => svg(100, 100, `<path d="M50 88C14 62 8 44 12 30C18 10 42 12 50 30C58 12 82 10 88 30C92 44 86 62 50 88Z" fill="${fill}" stroke-width="7"/>`);
  art['ui-heart'] = heart('#f0566a');
  art['ui-heart-empty'] = heart('#f3dcbb');
  art['ui-plate'] = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160" viewBox="0 0 100 40"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".6" stop-color="#fdf6ea"/><stop offset="1" stop-color="#dcc7ae"/></linearGradient><linearGradient id="b" x2="0" y2="1"><stop stop-color="#cfe0da"/><stop offset=".5" stop-color="#f1f8f5"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>
    <path d="M3 18.5C3 30 24 38 50 38s47-8 47-19.5Z" fill="#b98f78" stroke="#6a3a35" stroke-width="2"/><ellipse cx="50" cy="18.5" rx="47.500" ry="16" fill="url(#a)" stroke="#6a3a35" stroke-width="2"/>
    <ellipse cx="50" cy="18.5" rx="43" ry="13.6" fill="none" stroke="#e0a63c" stroke-width="1.1"/><ellipse cx="50" cy="19" rx="38" ry="11.2" fill="url(#b)" stroke="#6fb59f" stroke-width="1.6"/></svg>`;
  art['ui-book'] = svg(100, 100, '<path d="M50 24Q32 10 8 16V80Q32 74 50 88Q68 74 92 80V16Q68 10 50 24Z" fill="#fff8ea" stroke-width="7"/><path d="M50 24V86" stroke-width="5"/><path d="M71 60C58 50 57 44 59 39C62 33 69 35 71 41C73 35 80 33 83 39C85 44 84 50 71 60Z" fill="#f0566a" stroke-width="4"/><path d="M20 34H38M20 48H38M20 62H34" stroke-width="5"/>');
  art.guest = svg(100, 100, '<path d="M14 98Q14 60 50 60Q86 60 86 98Z" fill="#8fc6e8"/><circle cx="50" cy="38" r="26" fill="#fff1dc"/><path d="M40 37V41M60 37V41M42 50Q50 56 58 50" stroke-width="5"/>');
  art['ui-coin'] = svg(100, 100, `<circle cx="50" cy="50" r="40" fill="#ffc93c" stroke-width="7"/>${flat('<path d="M87 50A37 37 0 0 1 20 72A40 40 0 0 0 87 50Z" fill="#ee9f1f"/>')}
    <circle cx="50" cy="50" r="27" stroke="#d98a16" stroke-width="4"/><rect x="40" y="40" width="20" height="20" rx="2" fill="#a9672a" stroke="#d98a16"/>`);
  art['ui-gear'] = svg(100, 100, `${[0, 45, 90, 135].map(a => `<path d="M50 14V86" transform="rotate(${a} 50 50)" stroke-width="17"/>`).join('')}<circle cx="50" cy="50" r="19" stroke-width="18"/><circle cx="50" cy="50" r="11" fill="#fff6e6" stroke="none"/>`);
  art['ui-pause'] = svg(100, 100, '<path d="M34 24V76M66 24V76" stroke-width="17"/>');
  art['ui-check'] = svg(100, 100, '<circle cx="50" cy="50" r="42" fill="#3fae86" stroke-width="7"/><path d="M30 52L45 66L71 36" stroke="#fff" stroke-width="11"/>');
  art['ui-flame'] = svg(100, 100, `<path d="M52 6C58 26 84 38 84 64C84 82 70 94 50 94C30 94 16 82 16 63C16 48 26 42 30 28C38 32 41 38 42 44C50 34 54 22 52 6Z" fill="#f4602f" stroke-width="7"/>${flat('<path d="M52 42C54 54 69 60 69 73C69 83 61 88 50 88C39 88 32 82 32 72C32 64 38 61 40 54C44 57 46 60 46 63C50 57 53 50 52 42Z" fill="#ffc93c"/><path d="M51 66C53 72 59 74 59 80C59 85 55 87 50 87C45 87 42 84 42 80C42 74 49 73 51 66Z" fill="#fff3b8"/>')}`);
  art['ui-chest'] = svg(120, 100, `<path d="M12 46Q12 14 40 14H80Q108 14 108 46Z" fill="#d8412f" stroke-width="6"/><path d="M10 46H110V84Q110 92 102 92H18Q10 92 10 84Z" fill="#c23527" stroke-width="6"/>
    <path d="M30 16V92M90 16V92" stroke="#ffc93c" stroke-width="9"/><path d="M10 48H110" stroke="#ffc93c" stroke-width="9"/><path d="M48 38H72V58Q72 68 60 68Q48 68 48 58Z" fill="#ffe28a" stroke-width="5"/><circle cx="60" cy="51" r="4.5" fill="#5a2a22"/>`);

  return art;
})();
