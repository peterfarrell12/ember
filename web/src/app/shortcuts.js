/* The shortcuts on the Add sheet: Alcohol, Hot drinks, Takeaway, Snacks, and one that follows the time of year.

   A shortcut is a short list of foods a tap can log at their usual measure. Every entry names a core food
   (web/data/core-foods.txt), so every figure is a row of the UK food tables or USDA and none is written here:
   "Lager" is the food as it opens, "Lager/Premium" one of its forms. A name the core list does not have is
   left out by the screen and fails the unit test, so a food the tables have no row for cannot be listed.

   The seasons are a calendar written by hand. To add a food to a season, or a season to the year, add a line. */

/** A list of groups, each a heading and the core foods under it. @typedef {[string, string[]][]} Groups */

/** @type {Groups} */
export const ALCOHOL = [
  ['Beer and cider', ['Stout', 'Lager', 'Lager/Premium', 'Ale', 'Cider', 'Cider/Sweet', 'Shandy']],
  ['Wine', ['Red wine', 'White wine', 'Rosé wine', 'Sparkling wine', 'Port', 'Sherry']],
  [
    'Spirits',
    ['Spirits', 'Cream liqueur', 'Liqueur', 'Pre-mixed spirit drink', 'Tonic water', 'Cola', 'Cola/Diet', 'Lemonade'],
  ],
  ['Alcohol-free', ['Lager/Alcohol-free', 'Lager/Low alcohol', 'Cider/Low alcohol']],
];
/** @type {Groups} */
export const HOT_DRINKS = [
  ['Hot drinks', ['Tea', 'Tea/Black', 'Coffee', 'Coffee/Black', 'Latte or cappuccino', 'Hot chocolate']],
];
/** @type {Groups} */
export const TAKEAWAY = [
  ['Chipper', ['Chipper chips', 'Battered cod', 'Battered chicken', 'Saveloy', 'Coated chicken pieces']],
  [
    'Burgers and kebabs',
    [
      'Hamburger',
      'Cheeseburger',
      'Quarter pounder with cheese',
      'Chicken burger',
      'Fast food fries',
      'Doner kebab',
      'Shish kebab',
      'Thick milkshake',
    ],
  ],
  ['Pizza', ['Pizza, cheese and tomato', 'Pizza, meat topped', 'Pizza, vegetarian', 'Pizza, ham and pineapple']],
  [
    'Curry',
    [
      'Chicken curry, takeaway',
      'Chicken tikka masala',
      'Chicken korma',
      'Prawn curry, takeaway',
      'Thai green chicken curry',
      'Chicken biryani',
      'Naan bread',
      'Poppadom',
      'Vegetable pakora',
      'Samosa',
    ],
  ],
  [
    'Chinese',
    [
      'Fried rice, takeaway',
      'Chicken chow mein',
      'Sweet and sour chicken',
      'Sweet and sour pork',
      'Beef in black bean sauce',
      'Szechuan prawns',
      'Chicken satay',
      'Spring roll',
      'Prawn crackers',
      'Prawn toast',
    ],
  ],
  [
    'Deli',
    [
      'Sandwich, chicken salad',
      'Sandwich, ham salad',
      'Sandwich, egg mayonnaise',
      'Sandwich, tuna mayonnaise',
      'Sandwich, cheese and pickle',
      'Sandwich, BLT',
      'Sausage roll',
      'Sushi',
      'Coleslaw',
    ],
  ],
];
/** @type {Groups} */
export const SNACKS = [
  ['Fruit and nuts', ['Banana', 'Apple', 'Easy peeler', 'Grapes', 'Blueberries', 'Mixed nuts', 'Salted peanuts']],
  ['Crisps', ['Crisps', 'Tortilla chips', 'Corn snacks', 'Popcorn']],
  [
    'Chocolate and sweets',
    [
      'Milk chocolate',
      'Dark chocolate',
      'White chocolate',
      'Chocolate caramel nougat bar',
      'Chocolate wafer biscuit',
      'Caramel biscuit fingers',
      'Jelly sweets',
      'Ice cream',
    ],
  ],
  [
    'Biscuits and bakes',
    [
      'Digestive biscuit',
      'Chocolate chip cookie',
      'Ginger nut biscuit',
      'Shortbread',
      'Cereal bar',
      'Flapjack',
      'Scone',
      'Muffin',
      'Doughnut',
      'Chocolate brownie',
    ],
  ],
];

/* ---------- the time of year ---------- */

/* What is in season in Ireland each month, January first, from Stop Food Waste's seasonal food calendar
   (stopfoodwaste.ie), under the names the core list uses: scallions are Spring onion, new season potatoes are
   Baby potatoes, squash and pumpkins are Pumpkin and Butternut squash. */
export const IN_SEASON = [
  [
    'Carrot',
    'Parsnip',
    'Leek',
    'Kale',
    'Cabbage',
    'Brussels sprouts',
    'Turnip',
    'Celeriac',
    'Beetroot',
    'Cauliflower',
    'Apple',
  ],
  [
    'Carrot',
    'Parsnip',
    'Leek',
    'Kale',
    'Cabbage',
    'Brussels sprouts',
    'Turnip',
    'Celeriac',
    'Cauliflower',
    'Spinach',
    'Apple',
  ],
  ['Leek', 'Kale', 'Cabbage', 'Cauliflower', 'Carrot', 'Parsnip', 'Celeriac', 'Spinach', 'Mushrooms', 'Lettuce'],
  ['Rhubarb', 'Asparagus', 'Lettuce', 'Kale', 'Cabbage', 'Cauliflower', 'Leek', 'Mushrooms'],
  [
    'Asparagus',
    'Rhubarb',
    'Strawberries',
    'Lettuce',
    'Spinach',
    'Spring onion',
    'Radish',
    'Pak choi',
    'Celery',
    'Cabbage',
  ],
  [
    'Strawberries',
    'Baby potatoes',
    'Peas',
    'Lettuce',
    'Tomato',
    'Cucumber',
    'Broccoli',
    'Asparagus',
    'Green beans',
    'Rhubarb',
    'Spring onion',
  ],
  [
    'Strawberries',
    'Raspberries',
    'Blackberries',
    'Tomato',
    'Cucumber',
    'Courgette',
    'Peas',
    'Baby potatoes',
    'Carrot',
    'Broccoli',
    'Beetroot',
    'Green beans',
  ],
  [
    'Blueberries',
    'Raspberries',
    'Blackberries',
    'Strawberries',
    'Sweetcorn/Boiled on the cob',
    'Tomato',
    'Courgette',
    'Aubergine',
    'Red pepper',
    'Carrot',
    'Broccoli',
    'Green beans',
  ],
  [
    'Apple',
    'Blackberries',
    'Blueberries',
    'Sweetcorn/Boiled on the cob',
    'Tomato',
    'Courgette',
    'Carrot',
    'Broccoli',
    'Kale',
    'Potatoes',
    'Beetroot',
    'Brussels sprouts',
  ],
  [
    'Apple',
    'Pumpkin',
    'Butternut squash',
    'Blackberries',
    'Carrot',
    'Parsnip',
    'Leek',
    'Kale',
    'Cabbage',
    'Beetroot',
    'Celeriac',
    'Turnip',
  ],
  [
    'Apple',
    'Carrot',
    'Parsnip',
    'Leek',
    'Kale',
    'Cabbage',
    'Brussels sprouts',
    'Turnip',
    'Celeriac',
    'Beetroot',
    'Cauliflower',
  ],
  [
    'Brussels sprouts',
    'Parsnip',
    'Carrot',
    'Leek',
    'Kale',
    'Cabbage',
    'Turnip',
    'Celeriac',
    'Beetroot',
    'Cauliflower',
    'Apple',
  ],
];
const SOUPS = [
  'Vegetable soup',
  'Tomato soup',
  'Chicken soup',
  'Lentil soup',
  'Potato and leek soup',
  'Mushroom soup',
  'Carrot and coriander soup',
  'Minestrone',
  'Irish stew',
  'Beef stew',
];
const SALADS = [
  'Lettuce',
  'Rocket',
  'Tomato',
  'Cherry tomatoes',
  'Cucumber',
  'Avocado',
  'Feta',
  'Coleslaw',
  'Baby potatoes',
];

/** The seasons: what the button reads, its icon, when it ends in words, and its foods. */
export const SEASONS = {
  xmas: {
    name: 'Christmas',
    icon: 'snow',
    until: 'Until 6 January',
    groups: [
      [
        'The dinner',
        [
          'Roast turkey',
          'Gammon/Boiled',
          'Stuffing',
          'Potatoes/Roasted',
          'Brussels sprouts',
          'Parsnip/Roasted',
          'Carrot',
          'Red cabbage/Boiled',
          'Gravy',
          'Bread sauce',
          'Roast goose',
          'Smoked salmon',
        ],
      ],
      [
        'Sweet things',
        [
          'Mince pie',
          'Christmas pudding',
          'Christmas cake',
          'Trifle',
          'Custard',
          'Filled chocolates',
          'Milk chocolate',
          'Shortbread',
          'Easy peeler',
        ],
      ],
      ['Drinks', ['Mulled wine', 'Cream liqueur', 'Port', 'Sherry', 'Sparkling wine', 'Red wine', 'Stout']],
    ],
  },
  pancake: {
    name: 'Pancake Tuesday',
    icon: 'flame',
    until: 'This week',
    groups: [
      ['Pancakes', ['Pancake', 'Pancake/Savoury', 'Pancake/Scotch pancake']],
      [
        'Toppings',
        [
          'Lemon juice',
          'Sugar',
          'Maple syrup',
          'Golden syrup',
          'Honey',
          'Chocolate spread',
          'Banana',
          'Strawberries',
          'Whipping cream',
        ],
      ],
    ],
  },
  paddy: {
    name: "St Patrick's Day",
    icon: 'leaf',
    until: 'Until 17 March',
    groups: [
      [
        'The day',
        [
          'Irish stew',
          'Gammon/Boiled',
          'Cabbage',
          'Potatoes',
          'Soda bread',
          'Black pudding',
          'Smoked salmon',
          'Beef stew',
          'Stout',
        ],
      ],
    ],
  },
  easter: {
    name: 'Easter',
    icon: 'egg',
    until: 'Until Easter Monday',
    groups: [
      ['The dinner', ['Roast lamb', 'Mint sauce', 'Potatoes/Roasted', 'Carrot', 'Peas', 'Gravy']],
      ['Sweet things', ['Hot cross bun', 'Milk chocolate', 'Filled chocolates']],
    ],
  },
  summer: {
    name: 'Summer',
    icon: 'sun',
    until: 'June to August',
    groups: [
      [
        'Barbecue',
        [
          'Beef burger',
          'Pork sausages',
          'Chicken drumstick',
          'White roll',
          'Coleslaw',
          'Sweetcorn/Boiled on the cob',
          'Baby potatoes',
          'Lettuce',
          'Tomato',
        ],
      ],
      ['Sweet things', ['Strawberries', 'Raspberries', 'Ice cream', 'Watermelon', 'Pavlova', 'Single cream']],
      ['Drinks', ['Cider', 'Lager', 'Rosé wine', 'Lemonade']],
    ],
  },
  halloween: {
    name: 'Halloween',
    icon: 'moon',
    until: 'Until 31 October',
    groups: [
      ['Treats', ['Jelly sweets', 'Toffees', 'Milk chocolate', 'Filled chocolates', 'Peanuts', 'Popcorn', 'Apple']],
      ['The dinner', ['Pumpkin', 'Cabbage', 'Potatoes/Mashed with butter', 'Pork sausages']],
    ],
  },
  season: { name: 'In season', icon: 'leaf', until: '', groups: [] },
};

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
/* A date some days from another, both as 2026-12-05: worked in UTC so a clock change never moves it. */
const shift = (date, days) => {
  const [y, m, d] = date.split('-').map(Number),
    t = new Date(Date.UTC(y, m - 1, d + days));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};
/** Easter Sunday of a year, as 2027-03-28 (the Gregorian reckoning). */
export function easter(y) {
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100,
    d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31),
    day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}
/** Which season a date falls in: a key of SEASONS. A date is 2026-12-05. */
export function seasonKey(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y || !m || !d) return 'season';
  if (m === 12 || (m === 1 && d <= 6)) return 'xmas';
  const e = easter(y),
    shrove = shift(e, -47);
  // the week that ends on Pancake Tuesday; then the week of St Patrick's Day; then the week up to Easter Monday
  if (date >= shift(shrove, -6) && date <= shrove) return 'pancake';
  if (m === 3 && d >= 10 && d <= 17) return 'paddy';
  if (date >= shift(e, -6) && date <= shift(e, 1)) return 'easter';
  if (m >= 6 && m <= 8) return 'summer';
  if (m === 10 && d >= 24) return 'halloween';
  return 'season';
}
/** The seasonal shortcut on a date: its key, name, icon, a few words on when, and its groups of foods. Every
    season ends with what is in season that month; between seasons that leads, with soups and stews in the cold
    months and salads in the warm ones.
    @returns {{ k: string, name: string, icon: string, until: string, groups: Groups }} */
export function seasonAt(date) {
  const k = seasonKey(date),
    s = SEASONS[k],
    m = Number(String(date).split('-')[1]) || 1,
    fresh = /** @type {[string, string[]]} */ (['In season', IN_SEASON[m - 1]]);
  if (k !== 'season') return { k, name: s.name, icon: s.icon, until: s.until, groups: [...s.groups, fresh] };
  const cold = m >= 10 || m <= 3;
  return {
    k,
    name: s.name,
    icon: s.icon,
    until: 'In Ireland in ' + MONTHS[m - 1],
    groups: [fresh, cold ? ['Soups and stews', SOUPS] : ['Salads', SALADS]],
  };
}
/** The shortcuts other than the seasonal one: key, label, icon, groups. */
export const SHORTCUTS = [
  { k: 'alc', name: 'Alcohol', icon: 'pint', groups: ALCOHOL },
  { k: 'hot', name: 'Hot drinks', icon: 'cup', groups: HOT_DRINKS },
  { k: 'out', name: 'Takeaway', icon: 'bag', groups: TAKEAWAY },
  { k: 'snack', name: 'Snacks', icon: 'bite', groups: SNACKS },
];
/** "Lager/Premium" as the food's name and the form asked for, if any. */
export const shortcutRef = s => {
  const i = String(s).indexOf('/');
  return i < 0 ? { name: String(s), form: '' } : { name: s.slice(0, i), form: s.slice(i + 1) };
};
/** Every list a shortcut can show, for checking each name against the core list. */
/* What people in Ireland and the UK often have at each meal: offered in the Add sheet's first list until someone has
   foods of their own there, so the first days are a tap and not a search. "#" names one of the food's own portions,
   where the one it opens on is not what a person has at a meal. */
/** @type {Record<'b' | 'l' | 'd' | 's', string[]>} */
export const COMMON = {
  b: [
    'Porridge',
    'Egg/Boiled',
    'Egg/Fried, no fat',
    'Scrambled egg, with milk',
    'Brown bread/Toasted',
    'White bread/Toasted',
    'Wheat biscuits#2 biscuits',
    'Greek yoghurt, 0% fat#1 small pot',
    'Banana',
    'Back rashers/Grilled',
    'Tea',
    'Coffee',
  ],
  l: [
    'Sandwich, chicken salad',
    'Sandwich, ham salad',
    'Sandwich, tuna mayonnaise',
    'Wrap',
    'Vegetable soup',
    'Brown bread/Fresh',
    'Potatoes/Baked, with skin',
    'Tinned tuna in brine',
    'Chicken breast, no skin/Grilled',
    'Cheddar',
    'Apple',
    'Tea',
  ],
  d: [
    'Chicken breast, no skin/Grilled',
    'Beef mince, 5% fat/Browned in the pan',
    'Salmon fillet/Baked',
    'Potatoes/Boiled',
    'Potatoes/Mashed with butter',
    'Oven chips',
    'Basmati rice/Boiled',
    'Pasta/Boiled',
    'Broccoli/Boiled',
    'Carrot/Boiled',
    'Spaghetti bolognese/Homemade',
    'Chicken curry, takeaway',
  ],
  s: [
    'Banana',
    'Apple',
    'Greek yoghurt, 0% fat#1 small pot',
    'Mixed nuts',
    'Cereal bar',
    'Digestive biscuit',
    'Milk chocolate',
    'Crisps',
    'Popcorn',
    'Oatcake',
    'Tea',
    'Coffee',
  ],
};
export const allShortcutGroups = () => [
  .../** @type {[string, string[]][]} */ (
    Object.entries(COMMON).map(([m, list]) => [m, list.map(x => x.split('#')[0])])
  ),
  ...SHORTCUTS.flatMap(s => s.groups),
  ...Object.values(SEASONS).flatMap(s => s.groups),
  ...IN_SEASON.map((list, i) => /** @type {[string, string[]]} */ ([MONTHS[i], list])),
  ['Soups and stews', SOUPS],
  ['Salads', SALADS],
];
