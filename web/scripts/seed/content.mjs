// What the test coach has made and what the made-up clients say. Written to read like a real Irish coach's
// business: plain, warm and specific. Nothing here is a real person, review or result.

/* The coach's programmes, each started from one of Ember's own templates (traindata.js) and renamed. */
export const PROGRAMMES = {
  fb3: {
    tpl: 't-full3',
    n: 'Foundations: full body, 3 days',
    about:
      'Where most new clients start. Three full-body sessions a week, a top set then back-off sets, 50 to 60 minutes.',
    weeks: 8,
  },
  ul4: {
    tpl: 't-ul4',
    n: 'Build: upper and lower, 4 days',
    about: 'Two upper and two lower days for clients with two years of training behind them. Reps first, then load.',
    weeks: 8,
  },
  hyrox: {
    tpl: 't-hyrox',
    n: 'Hyrox race block',
    about: 'Strength, sleds and an engine day, built back from race day. Run volume comes from the running plan.',
    weeks: 10,
  },
  field: {
    tpl: 't-field2',
    n: 'In-season field sport, 2 days',
    about:
      'Two short sessions around matches and pitch training: stay strong, stay fresh, nothing heavy within 48 hours of a game.',
    weeks: 12,
  },
  home: {
    tpl: 't-home3',
    n: 'Strong at home, 3 days',
    about: 'Dumbbells and a bench. Built for busy weeks and for clients who will not go near a gym yet.',
    weeks: 8,
  },
  run: {
    tpl: 't-padel2',
    n: 'Runner strength, 2 days',
    about:
      'Two sessions a week alongside a marathon plan: single-leg strength, hips and trunk. Keep the easy runs easy.',
    weeks: 12,
  },
};

/* Meals, by slot. Each food is [what to search the food list for, grams, how it reads]. Grams are for a
   2,000 kcal day and are scaled to each client's target. */
export const MEALS = {
  b: [
    [
      ['porridge oats', 50, '50 g'],
      ['semi-skimmed milk', 250, '250 ml'],
      ['banana', 100, '1 banana'],
    ],
    [
      ['eggs boiled', 100, '2 eggs'],
      ['brown bread', 72, '2 slices'],
      ['avocado', 75, 'half an avocado'],
    ],
    [
      ['greek yoghurt', 170, '170 g'],
      ['blueberries', 80, '1 handful'],
      ['porridge oats', 30, '30 g'],
    ],
    [
      ['scrambled eggs', 120, '2 eggs, scrambled'],
      ['brown bread', 36, '1 slice'],
      ['spinach', 40, '40 g'],
    ],
    [
      ['skyr', 150, '150 g'],
      ['banana', 80, '1 small banana'],
      ['almonds', 20, '20 g'],
    ],
  ],
  l: [
    [
      ['chicken breast grilled', 130, '1 breast'],
      ['basmati rice boiled', 160, '160 g'],
      ['broccoli', 80, '1 portion'],
    ],
    [
      ['lentil soup', 300, '1 bowl'],
      ['brown bread', 72, '2 slices'],
      ['cheddar cheese', 20, '1 slice'],
    ],
    [
      ['wraps tortilla', 60, '1 wrap'],
      ['turkey breast', 90, '90 g'],
      ['hummus', 30, '2 tablespoons'],
      ['mixed salad', 35, '1 cup'],
    ],
    [
      ['tuna', 100, '1 tin'],
      ['pasta boiled', 180, '180 g'],
      ['sweetcorn canned', 60, '60 g'],
    ],
    [
      ['vegetable soup', 300, '1 bowl'],
      ['ham sandwich', 135, '1 sandwich'],
    ],
    [
      ['baked beans', 200, 'half a tin'],
      ['brown bread', 72, '2 slices'],
      ['eggs boiled', 50, '1 egg'],
    ],
  ],
  d: [
    [
      ['salmon baked', 130, '1 fillet'],
      ['new potatoes', 200, '4 potatoes'],
      ['broccoli', 80, '1 portion'],
    ],
    [['spaghetti bolognese', 350, '1 portion']],
    [
      ['chicken curry', 300, '1 portion'],
      ['basmati rice boiled', 150, '150 g'],
    ],
    [
      ['beef mince', 140, '1 portion'],
      ['sweet potato', 200, '1 sweet potato'],
      ['carrots', 80, '1 portion'],
    ],
    [
      ['cod baked', 150, '1 fillet'],
      ['chips', 150, '1 portion'],
      ['peas', 80, '1 portion'],
    ],
    [
      ['beef steak', 180, '1 steak'],
      ['new potatoes', 160, '160 g'],
      ['mixed salad', 70, '2 cups'],
    ],
    [
      ['stir fry vegetables', 200, '200 g'],
      ['chicken breast grilled', 130, '1 breast'],
      ['basmati rice boiled', 150, '150 g'],
    ],
  ],
  s: [
    [['apple', 130, '1 apple']],
    [['almonds', 30, '1 handful']],
    [['protein bar', 60, '1 bar']],
    [
      ['rice cakes', 20, '2 cakes'],
      ['peanut butter', 16, '1 tablespoon'],
    ],
    [['cottage cheese', 150, '1 small pot']],
    [['orange', 150, '1 orange']],
    [['dark chocolate', 20, '3 squares']],
  ],
  treat: [
    [['guinness', 1136, '2 pints']],
    [['lager', 1136, '2 pints']],
    [['pizza', 400, 'half a pizza']],
    [['crisps', 40, '1 large bag']],
    [['burrito', 280, '1 burrito']],
  ],
};

/* Cillian's own forms: his consultation and his weekly check-in. */
export const FORMS = {
  consult: {
    id: 'f-consult',
    kind: 'consult',
    title: 'Getting started with Cillian',
    qs: [
      { t: 'What do you want to achieve in the next 12 weeks?', k: 'long', r: 1 },
      { t: 'Why does that matter to you now?', k: 'long' },
      { t: 'What has got in the way when you tried before?', k: 'long' },
      { t: 'How many days a week can you train?', k: 'one', o: ['2', '3', '4', '5 or more'], r: 1 },
      { t: 'Where will you train?', k: 'many', o: ['A gym', 'At home with weights', 'At home, no kit', 'Outdoors'] },
      { t: 'Injuries, pain or conditions I should know about', k: 'long' },
      { t: 'A normal day of eating, roughly', k: 'long' },
      { t: 'How many hours do you sleep on a typical night?', k: 'num', u: 'hours' },
      { t: 'Stress at the moment', k: 'scale' },
      { t: 'Anything else?', k: 'long' },
    ],
  },
  checkin: {
    id: 'f-weekly',
    kind: 'checkin',
    title: 'Weekly check-in',
    qs: [
      { t: 'How did the week go, out of 10?', k: 'scale', r: 1 },
      { t: 'Your biggest win this week', k: 'long', r: 1 },
      { t: 'What got in the way?', k: 'long' },
      { t: 'Energy', k: 'scale5' },
      { t: 'Sleep', k: 'scale5' },
      { t: 'Hunger', k: 'scale5' },
      { t: 'Waist at the belly button', k: 'meas' },
      { t: 'One thing to focus on next week', k: 'long' },
    ],
  },
};

/* Habits the coach set, by client. A habit worded like "Hit your protein target" or "8,000 steps" ticks
   itself from the diary; the others the client ticks. `p` is how often the client keeps a manual one. */
export const HABITS = {
  saoirse: [['Hit your protein target'], ['8,000 steps'], ['10 minutes of mobility before bed', 0.7]],
  ruairi: [['Hit your protein target'], ['Drink 3 litres of water'], ['In bed by 11pm', 0.75]],
  declan: [['Hit your protein target'], ['7,000 steps'], ['Back routine: McGill big 3', 0.85]],
  orla: [
    ['Drink 2.5 litres of water'],
    ['Log breakfast, lunch and dinner'],
    ['Ten minutes of breathing before bed', 0.6],
  ],
  fionn: [['Hit your protein target'], ['Drink 3 litres of water'], ['Foam roll after pitch sessions', 0.5]],
  grainne: [['Hit your protein target'], ['8,000 steps'], ['Phone out of the bedroom', 0.8]],
  tom: [['Hit your protein target'], ['Log breakfast, lunch and dinner'], ['Calf and hip routine', 0.65]],
  aisling: [
    ['Log breakfast, lunch and dinner'],
    ['7,000 steps'],
    ['Plan Friday and Saturday dinners on Thursday', 0.35],
  ],
  ciaran: [['Hit your protein target'], ['8,000 steps'], ['No phone at dinner', 0.6]],
  niamh: [['Hit your protein target'], ['8,000 steps'], ['Dead hangs, 3 sets', 0.8]],
};

/* The Library: guides written in Ember, links, checklists, recipes, a book, a meal plan and a package. */
export const LIBRARY = {
  guides: [
    {
      title: 'How I set your calories',
      folder: 'Start here',
      text: 'Your target is an estimate of what holds your weight steady, minus a deficit we can live with. I check it against your weekly average weight, never one weigh-in.\n\nIf your average has not moved in two weeks and you logged at least five days each week, we change one thing. Usually that is 100 to 150 kcal, taken from carbohydrate or fat, never protein.\n\nBad days happen. Log them anyway. A logged 3,000 kcal Saturday is useful; a missing one is a guess.',
    },
    {
      title: 'Weighing in: how and why',
      folder: 'Start here',
      text: 'Weigh yourself first thing, after the toilet, before food or water, in the same clothes or none.\n\nDo it at least four mornings a week. Day to day it will jump by a kilo or more with salt, carbohydrate, sleep and your cycle. That is water, not fat.\n\nI only ever look at the weekly average and the trend over three weeks.',
    },
    {
      title: 'Eating out without undoing the week',
      folder: 'Nutrition',
      text: 'Look at the menu before you go and pick then, not when you are starving.\n\nStart with a protein and build round it. Ask for sauces on the side.\n\nTwo drinks, not five. A pint of Guinness is about 210 kcal, a pint of lager closer to 250.\n\nLog it the next morning as best you can. A rough log beats no log.',
    },
    {
      title: 'Sleep: the cheapest performance upgrade',
      folder: 'Recovery',
      text: 'Same wake-up time seven days a week, even Sundays.\n\nNo caffeine after 2pm.\n\nPhone out of the bedroom. A cheap alarm clock is the best €10 you will spend this year.\n\nIf you are under seven hours most nights, that is our first job before we add training volume.',
    },
  ],
  links: [
    {
      title: 'NHS: physical activity guidelines for adults',
      folder: 'Training',
      url: 'https://www.nhs.uk/live-well/exercise/',
      note: 'The baseline everyone should hit, whatever their goal.',
    },
    {
      title: 'Safefood: healthy eating on the island of Ireland',
      folder: 'Nutrition',
      url: 'https://www.safefood.net/',
      note: 'Five minutes, worth it.',
    },
    {
      title: 'Hyrox: the race and its eight stations',
      folder: 'Training',
      url: 'https://hyrox.com/',
      note: 'For anyone with a race booked.',
    },
  ],
  lists: [
    {
      title: 'Before your first week',
      folder: 'Start here',
      items: [
        'Fill in the getting started form',
        'Weigh in three mornings this week',
        'Log every day, even the messy ones',
        'Book your first call with me',
        'Read "How I set your calories"',
      ],
    },
    {
      title: 'Sunday reset',
      folder: 'Habits',
      items: [
        'Send your check-in',
        'Plan three dinners',
        'Shop for the week',
        'Prep two lunches',
        'Lay out training gear for Monday',
      ],
    },
  ],
  recipes: [
    {
      title: 'Overnight protein oats',
      sv: 1,
      mins: 5,
      tags: ['Breakfast', 'High protein'],
      items: [
        ['porridge oats', 50],
        ['skyr', 150],
        ['semi-skimmed milk', 120],
        ['blueberries', 80],
      ],
      steps: [
        'Mix the oats, skyr and milk in a jar.',
        'Top with the blueberries.',
        'Lid on, fridge overnight. Eat cold or give it 90 seconds in the microwave.',
      ],
    },
    {
      title: 'Chicken and rice bowls, four lunches',
      sv: 4,
      mins: 35,
      tags: ['Lunch', 'Meal prep'],
      items: [
        ['chicken breast grilled', 600],
        ['basmati rice boiled', 640],
        ['broccoli', 320],
        ['stir fry vegetables', 200],
      ],
      steps: [
        'Season the chicken with paprika, garlic, salt and pepper.',
        'Bake at 200°C for 22 minutes.',
        'Cook the rice and steam the broccoli while it bakes.',
        'Slice, divide into four boxes, fridge for up to three days.',
      ],
    },
    {
      title: 'Turkey chilli, big batch',
      sv: 6,
      mins: 50,
      tags: ['Dinner', 'Freezes well'],
      items: [
        ['turkey mince', 1000],
        ['red kidney beans canned', 480],
        ['chopped tomatoes', 800],
        ['onion', 150],
        ['peppers', 240],
      ],
      steps: [
        'Brown the turkey in a large pot.',
        'Add the onion and peppers, cook 5 minutes.',
        'Add the tomatoes, beans, chilli, cumin and smoked paprika.',
        'Simmer 30 minutes. Portions freeze for a month.',
      ],
    },
    {
      title: 'Salmon traybake',
      sv: 2,
      mins: 30,
      tags: ['Dinner'],
      items: [
        ['salmon baked', 260],
        ['new potatoes', 400],
        ['broccoli', 160],
        ['olive oil', 10],
      ],
      steps: [
        'Halve the potatoes, toss in the oil, roast at 200°C for 15 minutes.',
        'Add the salmon and broccoli to the tray.',
        'Roast another 12 to 15 minutes. Lemon over the top.',
      ],
    },
    {
      title: 'Greek yoghurt bark',
      sv: 6,
      mins: 10,
      tags: ['Snack', 'Sweet'],
      items: [
        ['greek yoghurt', 500],
        ['blueberries', 150],
        ['dark chocolate', 40],
        ['honey', 20],
      ],
      steps: [
        'Line a tray with baking paper.',
        'Mix the yoghurt and honey, spread 1 cm thick.',
        'Scatter the berries and chopped chocolate.',
        'Freeze 3 hours, break into six.',
      ],
    },
    {
      title: 'Egg and spinach wrap',
      sv: 1,
      mins: 8,
      tags: ['Breakfast', 'Quick'],
      items: [
        ['scrambled eggs', 120],
        ['wraps tortilla', 60],
        ['spinach', 40],
        ['cheddar cheese', 20],
      ],
      steps: [
        'Wilt the spinach in a pan.',
        'Scramble the eggs in with it.',
        'Into the wrap with the cheese, fold and toast both sides.',
      ],
    },
  ],
  book: {
    title: 'Cillian’s weekday staples',
    about: 'Six recipes I give every new client. Batch two of them on a Sunday and the week looks after itself.',
  },
  plan: {
    title: 'Fat loss week, 1,800 kcal',
    about:
      'A week built round the staples. Follow it if it suits you, swap a meal for another one on the same day if it does not. Log what you actually eat.',
    tg: { k: 1800, p: 130 },
  },
  pkg: {
    title: 'Reset: your first four weeks',
    about:
      'The first month with me. A lesson every few days, one habit at a time, and a check on how it is going at the end of each week.',
    promise: 'Four weeks to build the habits that make the rest easy.',
  },
};

/* What a check-in says, by how the week went. Each story has its own lines; {n} is a number. */
export const CHECKIN_WORDS = {
  win: {
    steady: [
      'Logged every day, even Saturday',
      'Hit protein six days out of seven',
      'Weight average down again',
      'Got all three sessions in',
      'Didn’t snack after dinner once',
      'Meal prep on Sunday saved me',
    ],
    gain: [
      'Bench went up 2.5 kg',
      'Ate the full target five days',
      'New best on rows',
      'Sleeping better since the phone went out of the room',
    ],
    back: [
      'No back pain in the deadlifts',
      'Did the McGill routine every morning',
      'Walked every lunchtime',
      'Down another kilo',
    ],
    perform: [
      'Sled push felt strong',
      'Long run at the right pace',
      'Hit every session',
      'Felt fresh going into the weekend',
    ],
    sport: ['Two good games', 'Kept the gym sessions short like you said', 'Recovered well after Sunday'],
    plateau: ['Logged more days than last week', 'Two sessions in', 'Had a good Monday to Thursday'],
    quiet: ['Got to padel three times', 'Steps were good', 'Kept protein up'],
  },
  block: {
    steady: [
      'Work was busy on Wednesday',
      'A birthday dinner on Saturday',
      'Nothing much, good week',
      'Tired on Thursday',
    ],
    gain: ['Hard to eat enough on training days', 'College deadlines'],
    back: ['Long drives for work', 'Back was stiff after Tuesday', 'Missed one session'],
    perform: ['Legs heavy after the long run', 'Travel for work midweek'],
    sport: ['Away match, long bus home', 'Exams'],
    plateau: [
      'Weekends again',
      'Drinks on Friday turned into takeaway',
      'Stress at work, comfort eating in the evenings',
      'Skipped the gym twice',
    ],
    quiet: ['Work trip to London', 'Kids were sick', 'Just hard to keep it going this week'],
  },
  next: {
    steady: ['Same again', 'Prep lunches on Sunday', 'Get to bed earlier', 'Add the third walk'],
    gain: ['Eat breakfast every day', 'Push the last set harder'],
    back: ['Keep walking every day', 'Stay on the routine'],
    perform: ['Keep the easy runs easy', 'Get the sleep in'],
    sport: ['Hydrate before games', 'Foam roll'],
    plateau: ['Plan the weekend', 'Log Saturday even if it is bad', 'Two drinks max'],
    quiet: ['Get back to logging', 'Book a call'],
  },
};

/* Conversations between the coach and each client: [days ago, who ('c' coach, 'u' client), words]. */
export const MESSAGES = {
  saoirse: [
    [
      55,
      'c',
      'Welcome aboard Saoirse. Your getting started form is great, thanks for the detail. Programme and targets are in the app now, have a look and say if anything looks off.',
    ],
    [55, 'u', 'Thanks Cillian! Looks good. Is 125 g of protein realistic? I usually eat about half that'],
    [
      55,
      'c',
      'Build up to it. Get a protein at every meal first, then we close the gap. Skyr and eggs at breakfast gets you most of the way.',
    ],
    [41, 'u', 'Down 1.2 kg on the average! Is that too fast?'],
    [
      41,
      'c',
      'Bit of it is water in the first couple of weeks. Expect it to settle around half a kilo a week from here. You are doing everything right.',
    ],
    [20, 'u', 'Wedding dress fitting went well Thank you'],
    [20, 'c', 'Brilliant news. Seven weeks of work, that is all you.'],
    [2, 'c', 'Great check-in. Keep the targets as they are, we will review again after next week.'],
    [1, 'u', 'Will do. Can we move Wednesday session to Thursday this week? Work thing'],
  ],
  ruairi: [
    [
      54,
      'c',
      'Welcome Ruairi. We start at 3,000 kcal and see what the scale does over two weeks. If it does not move, we add 200.',
    ],
    [40, 'u', 'Weight hasn’t really moved. Should I eat more?'],
    [40, 'c', 'Yes. Up to 3,200 on training days. A glass of milk with each meal is the easiest way.'],
    [16, 'u', 'Hit 100 kg on bench for 3 today!!'],
    [16, 'c', 'Massive. That was 90 for 3 when you started. Video it next week so I can check the bar path.'],
    [3, 'c', 'Weight trend is perfect, about 0.25 kg a week. Keep it there.'],
  ],
  declan: [
    [
      56,
      'c',
      'Welcome Declan. With the back, we start lighter than you think and build. If anything is sharp, stop and tell me. Dull and achy is fine.',
    ],
    [49, 'u', 'Deadlifts felt OK. Bit tight the next morning'],
    [49, 'c', 'That is normal. Do the McGill routine every morning, it helps more than people think.'],
    [21, 'u', 'Back flared up after cutting the hedge on Saturday. Skipped Monday'],
    [
      21,
      'c',
      'Good call to skip. Walk every day this week, and swap the deadlifts for hip thrusts until it settles. I have changed the session in the app.',
    ],
    [18, 'u', 'Much better today'],
    [4, 'u', '99.something this morning. Under 100 for the first time in about 6 years'],
    [4, 'c', 'Declan that is huge. Well done. Next stop 97.'],
  ],
  orla: [
    [
      53,
      'c',
      'Welcome Orla. 14 weeks to Dublin. We build strength and sled work first, then sharpen in the last six weeks.',
    ],
    [33, 'u', 'Wall balls are destroying me'],
    [33, 'c', 'Sets of 10 with 20 seconds rest, 5 rounds, twice a week. They will come.'],
    [12, 'u', 'Did a full sim at the gym. 1:34!'],
    [12, 'c', 'Four minutes off already. Run compromised was where you lost most of it. We work on that next.'],
    [1, 'c', 'Recovery has been low three days in a row. Take Thursday as an easy day.'],
  ],
  fionn: [
    [
      50,
      'c',
      'Welcome Fionn. Two short sessions a week in season, never heavy within 48 hours of a game. Send me your fixture list when you have it.',
    ],
    [50, 'u', 'Will do. Championship starts in 3 weeks'],
    [30, 'u', 'Hamstring was a bit tight after Sunday'],
    [30, 'c', 'Leave out the sprints Tuesday and do the Nordics slowly, 3 sets of 4. Tell me how it is Thursday.'],
    [6, 'c', 'Food logging has dropped off a bit, only four days last week. Just log what you can, even dinner.'],
  ],
  grainne: [
    [
      55,
      'c',
      'Welcome Gráinne. Strength is the priority. The scale will follow, but strength is what helps most through menopause.',
    ],
    [34, 'u', 'Sleep has been awful this week, hot flushes'],
    [
      34,
      'c',
      'That is really common, and it is hard. Keep the bedroom cool, and we keep training the same. Worth a chat with your GP too if it carries on.',
    ],
    [14, 'u', 'Lifted the 12 kg dumbbells for goblet squats today. Never thought I would'],
    [14, 'c', 'You started on 6. That is twice as strong in two months.'],
  ],
  tom: [
    [
      54,
      'c',
      'Welcome Tom. Running comes first with Manchester booked. Two strength days, Monday and Thursday, never the day before the long run.',
    ],
    [36, 'u', 'Calves really sore after the 28k'],
    [
      36,
      'c',
      'Calf raises are in for a reason, keep them. And bump carbs the day before long runs, you have been running low.',
    ],
    [9, 'u', '32k at 5:05 pace, felt strong'],
    [9, 'c', 'That is right on target pace. Good stuff.'],
  ],
  aisling: [
    [52, 'c', 'Welcome Aisling. The plan is simple: get Monday to Thursday right first, then we work on weekends.'],
    [38, 'u', 'Weekend was a write-off again sorry'],
    [38, 'c', 'No apologies. Did you log it? That is the only thing I need. We can work with a logged bad day.'],
    [24, 'u', 'Scale hasn’t moved in 3 weeks, kind of losing motivation'],
    [
      24,
      'c',
      'I hear you. Your weekdays average 1,750 and weekends 2,900, so the week averages out close to maintenance. That is very fixable. Call on Thursday?',
    ],
    [24, 'u', 'Yes please'],
    [3, 'c', 'Check-in is a few days late, no stress. Send it when you can, even if it is short.'],
  ],
  ciaran: [
    [51, 'c', 'Welcome Ciarán. Four days, upper and lower. Padel counts as your cardio.'],
    [30, 'u', 'Hit 90 on the scale!'],
    [30, 'c', 'Brilliant. Steady as she goes.'],
    [8, 'c', 'Haven’t seen much in the app this week Ciarán, everything OK?'],
    [5, 'c', 'Checking in again. No pressure, even a thumbs up is fine.'],
  ],
  niamh: [
    [56, 'c', 'Welcome Niamh. Pull-up and 100 kg deadlift by March. Both are very doable.'],
    [43, 'u', 'Got 2 negatives of 5 seconds today'],
    [43, 'c', 'That is how it starts. Keep the dead hangs going daily.'],
    [10, 'u', 'FIRST PULL UP!!!'],
    [10, 'c', 'Get in! Video it next time, I want to see it.'],
    [2, 'u', 'Deadlift 92.5 for 3, felt like I had more'],
  ],
};

/* The group: clients who joined chose a name the others see. [days ago, who: 'coach' or a client key, words] */
export const GROUP_CHAT = {
  name: 'January Reset crew',
  about: 'A place for questions, wins and the bad days too. Be kind, keep it about training and food, no selling.',
  members: {
    saoirse: 'Saoirse G',
    declan: 'Declan',
    grainne: 'Gráinne B',
    niamh: 'Niamh F',
    aisling: 'Aisling',
    tom: 'Tom H',
  },
  posts: [
    [
      27,
      'coach',
      'Welcome all! This is the group for everyone starting together. Questions, wins, struggles, all welcome. Say hello and what you are working towards.',
    ],
    [27, 'saoirse', 'Hi all! Saoirse, Galway. Getting in shape for my sister’s wedding in April'],
    [27, 'declan', 'Declan here from Roscommon. Trying to get under 95 and keep the back happy'],
    [26, 'grainne', 'Hello everyone, Gráinne. Lifting weights for the first time at 53!'],
    [26, 'niamh', 'Niamh, Dublin. Chasing my first pull-up'],
    [26, 'tom', 'Tom, Manchester. Marathon in April, here to stop my legs falling off'],
    [25, 'aisling', 'Hi! Aisling. My weekends are my nemesis'],
    [20, 'coach', 'Tip for the week: plan your weekend dinners on Thursday. Decide before you are hungry.'],
    [19, 'aisling', 'This is so me. Trying it this week'],
    [13, 'grainne', 'Goblet squat with 12 kg today. Started on 6!'],
    [13, 'saoirse', 'Amazing Gráinne!!'],
    [13, 'declan', 'Fair play'],
    [10, 'niamh', 'FIRST PULL UP!!! Took me 7 weeks'],
    [10, 'coach', 'Niamh hit her first pull-up today. Seven weeks of dead hangs and negatives. Consistency wins.'],
    [10, 'tom', 'Class'],
    [6, 'aisling', 'Anyone got a good high protein lunch that isn’t chicken and rice? So bored'],
    [6, 'saoirse', 'The egg and spinach wrap in the recipes is my go-to'],
    [6, 'grainne', 'Lentil soup with a bit of cheese on brown bread, very Irish but it works'],
    [4, 'declan', 'Under 100 kg for the first time in 6 years this morning'],
    [4, 'niamh', 'Massive Declan!'],
    [4, 'coach', 'Five kilos in seven weeks, with a dodgy back. Brilliant work Declan.'],
    [1, 'coach', 'Reminder: check-ins Sunday evening. Short is fine, missing is not!'],
  ],
  pinned: 0, // the coach's welcome stays at the top
};

/* Automations, in the coach's own words. */
export const RULES = [
  {
    kind: 'joined',
    n: 0,
    act: 'msg',
    ask: false,
    body: 'Welcome to coaching! Fill in your getting started form today and we will have your plan ready within 48 hours.',
  },
  {
    kind: 'late',
    n: 1,
    act: 'msg',
    ask: false,
    body: 'Hey, your check-in hasn’t come in yet. Send it when you can, even a short one helps.',
  },
  {
    kind: 'quiet',
    n: 4,
    act: 'msg',
    ask: true,
    body: 'Haven’t seen much in the app for a few days. All OK? Even a quick thumbs up is fine.',
  },
  {
    kind: 'streak',
    n: 14,
    act: 'msg',
    ask: false,
    body: 'Two weeks of logging every day. That is how results happen. Well done.',
  },
  {
    kind: 'noweigh',
    n: 7,
    act: 'remind',
    ask: false,
    body: 'Quick one: no weigh-in this week. Three mornings is all I need for a good average.',
  },
  {
    kind: 'nophoto',
    n: 28,
    act: 'photos',
    ask: true,
    body: 'Time for progress photos. Front, side and back, same light as last time. Only share the ones you want to.',
  },
];

/* The coach's replies to check-ins, by how the week went. */
export const REPLIES = {
  good: [
    'Brilliant week {name}. Everything is moving the right way, so we change nothing. Same again.',
    'Really solid. The average is exactly where I want it. Keep doing what you are doing.',
    'Great to see. Consistency like this is what gets results, nothing fancy. Same plan next week.',
    'Strong week. I have nudged the weights up on your first two lifts, you will see it in the app.',
  ],
  ok: [
    'Decent week {name}. Not perfect, doesn’t need to be. One thing for next week: {focus}.',
    'Good effort with a busy week. Let’s keep it simple: {focus}, and the rest will follow.',
    'Thanks for being honest. A middling week still moves you forward. Focus on {focus}.',
  ],
  hard: [
    'Thanks for sending this, {name}, even on a tough week. That matters more than you think. Let’s talk Thursday and make the weekend plan together.',
    'No judgement here. Two things only this week: log everything, and {focus}. We go again.',
    'Hard weeks happen. I would rather you send this than skip it. Let’s get a call in this week.',
  ],
  consult:
    'Thanks {name}, this is really helpful. I have set your targets and programme in the app based on this. Have a look and say if anything doesn’t fit your week.',
};
/* What the coach keeps about each client: tags, and a private note or two. */
export const COACH_NOTES = {
  saoirse: {
    tags: ['Fat loss', 'Wedding April'],
    notes: [
      [40, 'Responds well to clear targets. Keep check-in replies short.'],
      [12, 'Wants to maintain after the wedding: plan a reverse diet from mid April.'],
    ],
  },
  ruairi: {
    tags: ['Muscle gain'],
    notes: [[38, 'Upped to 3,200 on training days. Struggles to eat enough at breakfast.']],
  },
  declan: {
    tags: ['Fat loss', 'Lower back'],
    notes: [
      [
        21,
        'Back flare after gardening. Deadlifts swapped for hip thrusts for two weeks. Not a diagnosis: his physio is in the loop.',
      ],
    ],
  },
  orla: {
    tags: ['Hyrox', 'Performance'],
    notes: [[12, 'Sim 1:34. Run compromised is the gap. Add one compromised run a week from block 2.']],
  },
  fionn: { tags: ['In season', 'GAA'], notes: [[30, 'Hamstring history. No max sprints within 48 h of a game.']] },
  grainne: {
    tags: ['Fat loss', 'Strength'],
    notes: [[34, 'Sleep is the limiter with hot flushes. Encouraged her to see her GP.']],
  },
  tom: { tags: ['Running', 'Performance'], notes: [[36, 'Underfuelling before long runs. Carbs up on Saturdays.']] },
  aisling: {
    tags: ['Fat loss', 'Needs support'],
    notes: [
      [24, 'Weekday 1,750 vs weekend 2,900. Call booked to plan weekends.'],
      [3, 'Check-in late. Gentle nudge, no pressure.'],
    ],
  },
  ciaran: { tags: ['Fat loss', 'Check on'], notes: [[8, 'Gone quiet since the work trip. Call rather than message.']] },
  niamh: { tags: ['Strength'], notes: [[10, 'First pull-up done. Next goal: 100 kg deadlift by March.']] },
};
