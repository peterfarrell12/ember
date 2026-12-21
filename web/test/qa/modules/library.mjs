// What Hawkeye needs to know about the coach's Library to test it in depth: where it lives, which other areas it
// reads from, and every feature, with the evidence that would show it exists.
// The features follow "Library with Ember AI: the plan" (6 December 2026) and its last pieces (21 December 2026:
// phases and forms by talking, several things assigned together, every kind on the one row).
// When something is added to the Library, add its line here in the same pull request: a feature with no line is not checked.
const f = (group, name, evidence, more = {}) => ({ group, name, evidence, ...more });

export default {
  id: 'library',
  name: 'Library',
  plan: 'https://claude.ai/artifact/GnQVWE3mwbimAa9gZXyqhR',
  scope: 'https://claude.ai/artifact/2mqVfucshxNXpVTipKGzMF',
  sql: ['coach_item'],
  tables: ['coach_items', 'coach_item_sends'],
  files: [
    'app/08vs-',
    'app/08vt-progtalk',
    'app/08vu-libask',
    'app/08vu-phasetalk',
    'app/08vu-formtalk',
    'app/several',
    'app/phasetalk',
    'app/formtalk',
    'app/libask',
    'library.css',
  ],
  seams: [
    {
      name: 'Several things go by the flow each kind always had',
      source: ['assignItem', 'pkgStartChain', 'mpStartWith', 'ktSpread', 'hbSendTo', 'skPut'],
      readers: ['08vs-several.js'],
    },
    {
      name: 'The server and the app hold a phase drafted by Ember AI to the same check',
      source: ['phaseTalkCheck'],
      readers: ['ai-tasks.js', 'phasetalk.js'],
    },
    {
      name: 'The server and the app hold a form drafted by Ember AI to the same check',
      source: ['formDraftCheck'],
      readers: ['ai-tasks.js', '08vu-formtalk.js'],
    },
  ],
  e2e: ['library', 'libask', 'forms', 'progtalk'],
  sqlTests: [],
  screens: ['lib', 'forms'],
  features: [
    f('Frame', 'One page of shelves, one row for every kind, recipes and phases included', [
      'src:function lbRowsHtml',
      'src:function lbRowItem',
      'test:the Library and every shelf fit the page',
    ]),
    f('By talking', 'A phase is drafted from the coach’s words, changed by asking, marked and undone', [
      'fn:phase_talk',
      'src:function phTalkHtml',
      'test:a change by talking is made on the board',
    ]),
    f('By talking', 'A lesson, workout, form or meal plan Ember AI names that the coach does not have is left out', [
      'fn:phaseTalkCheck',
    ]),
    f('By talking', 'A form is drafted and changed by talking, daily check-ins too', [
      'fn:form_draft',
      'src:function feTalkHtml',
      'test:a form asked for in the Library opens drafted',
    ]),
    f('By talking', 'A health screening is never drafted', ['test:a health screening is never drafted']),
    f('Assign', 'Several things of any kind are chosen across shelves and assigned to several clients', [
      'src:A.lbmGo',
      'src:export const severalClash',
      'test:Cancel puts the ticks away',
    ]),
  ],
};
