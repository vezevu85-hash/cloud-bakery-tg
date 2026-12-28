'use strict';
/* ============================================================================
 * ASSETS: единый реестр всех картинок игры.
 *
 * art('tiles/bao', 'tile-bao') — картинка assets/tiles/bao.webp,
 *   а если файл не загрузился, на её место встаёт SVG-заглушка из placeholders.js.
 * Строка 'svg:имя' — векторный значок интерфейса, 'tex:имя' — текстура, нарисованная на холсте.
 *
 * Чтобы заменить картинку, положите новый .webp под тем же именем
 * или поменяйте путь здесь. Остальной код трогать не нужно.
 * ==========================================================================*/
const art = (path, placeholder) => ({ src: `assets/${path}.webp`, fallback: `svg:${placeholder}` });

const ASSETS = {
  // Обычные фишки, 256×256
  tiles: {
    bao:      art('tiles/bao',      'tile-bao'),
    tea:      art('tiles/tea',      'tile-tea'),
    mandarin: art('tiles/mandarin', 'tile-mandarin'),
    lantern:  art('tiles/lantern',  'tile-lantern'),
    lotus:    art('tiles/lotus',    'tile-lotus'),
  },
  // Особые фишки, 256×256. Стрелка нарисована горизонтально, вертикальную поворачивает CSS
  specials: {
    wind_arrow:    art('tiles/wind_arrow',    'wind_arrow'),
    steamer_bomb:  art('tiles/steamer_bomb',  'steamer_bomb'),
    rainbow_lotus: art('tiles/rainbow_lotus', 'rainbow_lotus'),
  },
  // Бустеры, 256×256
  boosters: {
    chopsticks:  art('boosters/chopsticks',  'chopsticks'),
    rolling_pin: art('boosters/rolling_pin', 'rolling_pin'),
    firework:    art('boosters/firework',    'firework'),
  },
  // Препятствия, 256×256. Мука лежит под фишкой, глазурь поверх неё, пароварка занимает клетку
  blockers: {
    flour1: 'tex:flour1',                        // мука нарисована на холсте (Tex.flour в js/fx/engine.js)
    flour2: 'tex:flour2',
    glaze:          art('blockers/glaze', 'glaze-1'),
    steamer:        art('blockers/steamer', 'steamer-1'),                 // целая: выдержит два удара
    steamerCracked: art('blockers/steamer_cracked', 'steamer-cracked'),   // треснувшая: ещё один удар
  },
  // Предметы, которые нужно спустить к нижнему ряду (level.drop.item)
  items: {
    kai_letter:    art('items/scroll', 'kai_letter'),
    recipe_scroll: art('items/scroll', 'recipe_scroll'),
  },
  // «Приятные мелочи» из Книги гостей (shop.js)
  shop: {
    bow:   'svg:shop_bow',
    frame: 'svg:shop_frame',
    night: 'svg:shop_night',
  },
  // Персонажи, 512×512: по одной картинке на эмоцию
  characters: {
    bao: {
      happy:     art('characters/bao_happy',     'bao-happy'),
      excited:   art('characters/bao_excited',   'bao-happy'),
      sad:       art('characters/bao_sad',       'bao-sad'),
      surprised: art('characters/bao_surprised', 'bao-normal'),
    },
    yue: {
      grumpy:  art('characters/yue_grumpy',  'yue-normal'),
      smug:    art('characters/yue_smug',    'yue-happy'),
      happy:   art('characters/yue_happy',   'yue-happy'),
      shocked: art('characters/yue_shocked', 'yue-sad'),
    },
  },
  // Гости, 480×480, низ портрета прижат к нижнему краю: calm — обычный, happy — с угощением, shocked — удивлён
  guests: Object.fromEntries(['kai', 'din', 'aya'].map(id =>
    [id, Object.fromEntries(['calm', 'happy', 'shocked'].map(mood => [mood, art(`guests/${id}_${mood}`, 'guest')]))])),
  // Убранство террасы
  meta: {
    lanterns:  art('meta/lanterns',  'lanterns-red'),
    stove:     art('meta/stove',     'stove-red'),
    tea_table: art('meta/tea_table', 'tea_table-red'),
    bridge:    art('meta/bridge',    'bridge-red'),
    sakura:    art('meta/sakura',    'sakura-red'),
  },
  scene: {
    sky:    art('bg/sky', 'sky'),              // 1080×1500: небо и дальние острова
    pagoda: art('bg/pagoda', 'island'),        // 1080×1920: пагода, терраса и облака, фон прозрачный
    match:  art('bg/match', 'sky'),            // вся пекарня, размытая заранее: фон экрана «3 в ряд»
    cloud:  art('bg/cloud', 'cloud'),          // плывущее облако, вырезано из фона
    perch:  'tex:puff',                        // облачко, из которого выглядывают герои
  },
  ui: {
    heart: 'svg:ui-heart',
    heartEmpty: 'svg:ui-heart-empty',
    plate: 'svg:ui-plate',
    coin:  'svg:ui-coin',
    gear:  'svg:ui-gear',
    pause: 'svg:ui-pause',
    check: 'svg:ui-check',
    flour: 'tex:flour2',
    exit:  'svg:exit-arrow',
    book:  'svg:ui-book',
    flame: 'svg:ui-flame',
    chest: 'svg:ui-chest',
  },
};
