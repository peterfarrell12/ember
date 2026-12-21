// @ts-check
// The pages a lead opens with no Ember account (lead.html). Which one is said by the link:
//   ?b=<the coach's page address>&t=<a kind of call>   book a call
//   ?e=<the coach's page address>                      ask about coaching
//   ?c=<the key of their own call>                     see, move or cancel that call
//   ?f=<the key of a form sent to them>                answer that form, once
// &from=<a word> on the first two says where the person came from (the coach adds it to a link).
// Nobody is signed in. Everything goes through the sales_pub_* functions of the database, which refuse while
// Ember's switch (ember_settings 'sales_public') is off, and for the first two while the coach's own is off.
// The rules: details are asked before times; nothing is sent until the box is ticked, and nothing is
// pre-ticked; the page loads nothing from any other site (no tracker, no captcha, no picture by link); it
// asks about goals and never about health; it names no price.
import { SUPABASE_URL, SUPABASE_KEY } from './app/config.js';
import {
  zoneParts,
  dayWords,
  callWhen,
  tzWords,
  slTzOk,
  plusDay,
  callLink,
  answersMissing,
  LEAD_CONSENT,
  LEAD_WHY,
} from './app/salescalls.js';
import { callShowJoin } from './app/callroom.js';

const q = new URLSearchParams(location.search);
const root = /** @type {HTMLElement} */ (document.getElementById('lead'));
const base = location.origin + location.pathname.replace(/[^/]*$/, '');
const myTz = (() => {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return slTzOk(z) ? z : 'Europe/Dublin';
  } catch (e) {
    return 'Europe/Dublin';
  }
})();

/** The browser test answers for the database with window.__leadStand (name, arguments). */
async function rpc(name, args) {
  const stand = /** @type {any} */ (window).__leadStand;
  if (stand) return stand(name, args);
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    cache: 'no-store',
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error('unreachable');
  return res.json();
}

/**
 * An element, made without ever reading markup from what someone typed.
 * @param {string} tag
 * @param {Record<string, any> | null} [props]
 * @param {...(Node | string | null | undefined | false)} kids
 * @returns {any}
 */
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, /** @type {any} */ (fn));
    else if (k in e && k !== 'list' && k !== 'form') /** @type {any} */ (e)[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
const why = code => LEAD_WHY[code] || 'That did not go through. Check your connection and try again.';
const mins = m => (m >= 60 && m % 60 === 0 ? m / 60 + (m === 60 ? ' hour' : ' hours') : m + ' minutes');
const initials = n =>
  String(n || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('') || 'E';
/** The coach's picture is kept as text with their page; anything else is not drawn. */
const photoOk = p => typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p);
const who = (name, photo, line) =>
  h(
    'div',
    { class: 'ld-who' },
    photoOk(photo)
      ? h('img', { class: 'ld-av', src: photo, alt: '' })
      : h('div', { class: 'ld-av', 'aria-hidden': 'true' }, initials(name)),
    h('div', null, h('h1', null, name || 'Your coach'), line ? h('p', null, line) : null),
  );
const card = (...kids) => h('div', { class: 'ld-card' }, ...kids);
const CAN_FOCUS = 'button, input, textarea, select, a[href]';
let shown = '';
/**
 * Draws the page. A new screen starts at its top; the same screen drawn again (a day picked, a box left
 * unticked) stays where the reader was, keeps the keyboard's place and the strip of days where it stood,
 * and brings a refusal into view if it would be off the screen.
 */
const show = (...kids) => {
  const y = window.scrollY,
    strip = document.getElementById('ldDays'),
    x = strip ? strip.scrollLeft : 0,
    at = [...root.querySelectorAll(CAN_FOCUS)].indexOf(document.activeElement);
  root.textContent = '';
  root.append(...kids.filter(Boolean));
  const sig = [...root.querySelectorAll('h1, h2')].map(e => e.textContent).join('|');
  if (sig !== shown) {
    shown = sig;
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  window.scrollTo({ top: y, behavior: 'instant' });
  const days = document.getElementById('ldDays');
  if (days) days.scrollLeft = x;
  const el = at >= 0 ? root.querySelectorAll(CAN_FOCUS)[at] : null;
  if (el && !el.disabled) el.focus({ preventScroll: true });
  const err = document.getElementById('ldErr');
  if (err) {
    const r = err.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) err.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
};
const plain = (title, line) => show(card(h('h2', null, title), line ? h('p', null, line) : null));
const field = (label, input, optional) =>
  h(
    'label',
    { class: 'ld-f' },
    h('span', null, label, optional ? h('span', { class: 'opt' }, ' (optional)') : null),
    input,
  );
const input = (id, more = {}) => h('input', { class: 'ld-in', id, ...more });

/** The details every page asks first. */
function detailFields(d) {
  const set = k => ({ input: e => (d[k] = e.target.value) });
  return [
    h(
      'div',
      { class: 'ld-two' },
      field(
        'First name',
        input('ldFirst', { value: d.first || '', maxLength: 60, autocomplete: 'given-name', on: set('first') }),
      ),
      field(
        'Last name',
        input('ldLast', { value: d.last || '', maxLength: 60, autocomplete: 'family-name', on: set('last') }),
      ),
    ),
    field(
      'Email',
      input('ldEmail', {
        type: 'email',
        value: d.email || '',
        maxLength: 120,
        autocomplete: 'email',
        inputMode: 'email',
        on: set('email'),
      }),
    ),
    h(
      'div',
      { class: 'ld-two' },
      field(
        'Phone',
        input('ldPhone', { type: 'tel', value: d.phone || '', maxLength: 30, autocomplete: 'tel', on: set('phone') }),
        true,
      ),
      field(
        'Instagram',
        input('ldIg', { value: d.ig || '', maxLength: 40, autocapitalize: 'none', on: set('ig') }),
        true,
      ),
    ),
    // people never see this field; a machine that fills every field fills it, and is quietly ignored
    h(
      'div',
      { class: 'ld-hp', 'aria-hidden': 'true' },
      h('label', null, 'Website', h('input', { id: 'ldSite', tabIndex: -1, autocomplete: 'off', on: set('site') })),
    ),
  ];
}
/** One question as a field; the answer is kept in `a` under the question's id. */
function qField(qn, a) {
  const id = 'ldQ-' + qn.id,
    put = e => {
      const v = e.target.value;
      if (v === '') delete a[qn.id];
      else a[qn.id] = v;
    };
  let el;
  if (qn.k === 'pick')
    el = h(
      'select',
      { class: 'ld-in', id, on: { change: put } },
      h('option', { value: '' }, 'Choose'),
      ...(qn.o || []).map(o => h('option', { value: o, selected: a[qn.id] === o }, o)),
    );
  else if (qn.k === 'yn')
    el = h(
      'select',
      { class: 'ld-in', id, on: { change: put } },
      h('option', { value: '' }, 'Choose'),
      h('option', { value: 'yes', selected: a[qn.id] === 'yes' }, 'Yes'),
      h('option', { value: 'no', selected: a[qn.id] === 'no' }, 'No'),
    );
  else if (qn.k === 'long')
    el = h('textarea', { class: 'ld-in', id, maxLength: 1200, value: a[qn.id] || '', on: { input: put } });
  else
    el = input(id, {
      value: a[qn.id] || '',
      maxLength: 300,
      inputMode: qn.k === 'num' ? 'decimal' : null,
      on: { input: put },
    });
  return field(qn.q, el, !qn.r);
}
function agreeBox(words, st) {
  return h(
    'label',
    { class: 'ld-agree' },
    h('input', {
      type: 'checkbox',
      id: 'ldAgree',
      checked: !!st.agree,
      on: { change: e => (st.agree = e.target.checked) },
    }),
    h('span', null, words, ' ', h('span', { class: 'ld-small' }, LEAD_CONSENT.foot)),
  );
}
const errLine = msg => (msg ? h('p', { class: 'ld-err', id: 'ldErr', role: 'alert' }, msg) : null);
const detailsWrong = d =>
  !String(d.first || '').trim()
    ? 'no_name'
    : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(d.email || '').trim())
      ? 'no_email'
      : '';
const detailsOut = d => ({
  first: String(d.first || '').trim(),
  last: String(d.last || '').trim(),
  email: String(d.email || '').trim(),
  phone: String(d.phone || '').trim(),
  ig: String(d.ig || '').trim(),
  site: d.site || '',
});

/** The days and times to choose from, in the reader's own time. */
function timePicker(times, st, redraw) {
  const days = [...new Set(times.map(t => zoneParts(t, myTz).date))];
  if (!days.includes(st.day)) st.day = days[0] || '';
  const mine = times.filter(t => zoneParts(t, myTz).date === st.day);
  return [
    h(
      'div',
      { class: 'ld-days', id: 'ldDays', role: 'tablist', 'aria-label': 'Day' },
      ...days.map(d =>
        h(
          'button',
          {
            class: 'ld-day',
            type: 'button',
            role: 'tab',
            'aria-selected': String(d === st.day),
            'data-d': d,
            on: {
              click: () => {
                st.day = d;
                st.at = '';
                redraw();
              },
            },
          },
          h('span', null, dayWords(d).split(' ')[0]),
          dayWords(d).split(' ').slice(1).join(' '),
        ),
      ),
    ),
    h(
      'div',
      { class: 'ld-times', id: 'ldTimes' },
      ...mine.map(t =>
        h(
          'button',
          {
            class: 'ld-time',
            type: 'button',
            'aria-pressed': String(t === st.at),
            'data-at': t,
            on: {
              click: () => {
                st.at = t;
                redraw();
              },
            },
          },
          zoneParts(t, myTz).tm,
        ),
      ),
    ),
    h('p', { class: 'ld-small' }, `Times are shown in ${tzWords(myTz)}, from this device.`),
  ];
}
const span = ahead => {
  const from = zoneParts(Date.now(), 'UTC').date;
  return { from, to: plusDay(from, Math.min(31, Math.max(1, ahead || 21))) };
};

/* ---------- book a call ---------- */
async function bookPage(slug) {
  const pg = await rpc('sales_pub_page', { p_slug: slug });
  if (!pg || pg.error === 'not_found')
    return plain('This page does not exist', 'Check the link, or ask for a new one.');
  if (pg.error)
    return plain(
      (pg.name || 'This coach') + ' is not taking bookings here just now',
      'Ask them for another way to arrange a call.',
    );
  document.title = `Book a call with ${pg.name} · Ember`;
  if (!pg.types.length)
    return show(who(pg.name, pg.photo, ''), card(h('p', null, 'There is nothing to book here just now.')));
  const st = {
    step: 1,
    type: (pg.types.find(t => t.id === q.get('t')) || pg.types[0]).id,
    d: {},
    a: {},
    times: /** @type {string[] | null} */ (null),
    day: '',
    at: '',
    want: q.get('at') || '',
    agree: false,
    err: '',
    busy: false,
  };
  const type = () => pg.types.find(t => t.id === st.type) || pg.types[0];
  const load = async () => {
    st.times = null;
    draw();
    const s = span(type().ahead);
    st.down = false;
    try {
      st.times = (await rpc('sales_pub_times', { p_slug: slug, p_type: st.type, p_from: s.from, p_to: s.to })) || [];
    } catch (e) {
      st.times = [];
      st.down = true;
      st.err = why('');
    }
    // a time picked on the coach's page comes with the link (&at=): kept while it is still open
    const want = st.want ? new Date(st.want).getTime() : NaN;
    st.want = '';
    const hit = isNaN(want) ? '' : st.times.find(t => new Date(t).getTime() === want) || '';
    if (hit) {
      st.at = hit;
      st.day = zoneParts(hit, myTz).date;
    }
    if (st.at && !st.times.includes(st.at)) st.at = '';
    draw();
  };
  const next = () => {
    const bad = detailsWrong(st.d) || (answersMissing(type().qs, st.a).length ? 'answers' : '');
    st.err = bad ? why(bad) : '';
    if (bad) return draw();
    st.step = 2;
    load();
  };
  const send = async () => {
    if (!st.at) st.err = why('no_time');
    else if (!st.agree) st.err = why('no_consent');
    else st.err = '';
    if (st.err || st.busy) return draw();
    st.busy = true;
    draw();
    let r;
    try {
      r = await rpc('sales_pub_book', {
        p_slug: slug,
        p: {
          ...detailsOut(st.d),
          type: st.type,
          at: st.at,
          tz: myTz,
          answers: st.a,
          agree: true,
          cv: LEAD_CONSENT.v,
          tag: q.get('from') || '',
        },
      });
    } catch (e) {
      r = { error: '' };
    }
    st.busy = false;
    if (r && r.ok) return booked(pg, type(), r);
    st.err = why(r && r.error);
    if (r && r.error === 'taken') return load();
    if (r && ['no_name', 'no_email', 'details', 'answers'].includes(r.error)) st.step = 1;
    draw();
  };
  function draw() {
    const t = type();
    const head = who(pg.name, pg.photo, pg.intro || 'Book a call');
    if (st.step === 1)
      return show(
        head,
        card(
          h('p', { class: 'ld-step' }, 'Step 1 of 2 · About you'),
          pg.types.length > 1
            ? h(
                'div',
                { class: 'ld-types', id: 'ldTypes' },
                ...pg.types.map(x =>
                  h(
                    'button',
                    {
                      class: 'ld-type',
                      type: 'button',
                      'aria-pressed': String(x.id === st.type),
                      on: {
                        click: () => {
                          st.type = x.id;
                          draw();
                        },
                      },
                    },
                    h('b', null, x.n),
                    h('span', null, mins(x.mins) + (x.where ? ' · ' + x.where : '')),
                  ),
                ),
              )
            : h('p', null, h('b', null, t.n), ` · ${mins(t.mins)}${t.where ? ' · ' + t.where : ''}`),
          ...detailFields(st.d),
          ...(t.qs || []).map(x => qField(x, st.a)),
          errLine(st.err),
          h('button', { class: 'ld-btn', id: 'ldNext', type: 'button', on: { click: next } }, 'Choose a time'),
        ),
      );
    show(
      head,
      card(
        h('p', { class: 'ld-step' }, 'Step 2 of 2 · Choose a time'),
        h('p', null, h('b', null, t.n), ` · ${mins(t.mins)}${t.where ? ' · ' + t.where : ''}`),
        ...(st.times === null
          ? [h('p', { class: 'ld-small' }, 'Finding the open times.')]
          : st.times.length
            ? timePicker(st.times, st, draw)
            : [
                h(
                  'p',
                  { id: 'ldNone' },
                  st.down
                    ? 'The open times could not be read just now.'
                    : `Nothing is open in the next few weeks. Ask ${pg.name} for another way to arrange it.`,
                ),
              ]),
        st.times && st.times.length ? agreeBox(LEAD_CONSENT.book(pg.name), st) : null,
        errLine(st.err),
        h(
          'div',
          { class: 'ld-row' },
          h(
            'button',
            {
              class: 'ld-btn quiet',
              type: 'button',
              id: 'ldBack',
              on: {
                click: () => {
                  st.step = 1;
                  st.err = '';
                  draw();
                },
              },
            },
            'Back',
          ),
          st.times && st.times.length
            ? h(
                'button',
                { class: 'ld-btn', id: 'ldBook', type: 'button', disabled: st.busy || !st.at, on: { click: send } },
                st.busy ? 'Booking' : 'Book this time',
              )
            : null,
        ),
      ),
    );
  }
  draw();
}
/**
 * What the coach wants read before the call: their own line as text, and one link of their own as a link.
 * Nothing is loaded from the other site, and nothing plays until the person opens it.
 * @param {any} a @param {string} name
 */
function afterBox(a, name) {
  const line = String((a && a.line) || '').trim(),
    link = /^https:\/\/[^\s<>"']{4,250}$/.test((a && a.link) || '') ? a.link : '';
  if (!line && !link) return null;
  return h(
    'div',
    { class: 'ld-after', id: 'ldAfter' },
    h('h3', null, 'Before the call'),
    line ? h('p', null, line) : null,
    link
      ? h(
          'a',
          { class: 'ld-btn quiet', id: 'ldAfterLink', href: link, rel: 'noopener noreferrer', target: '_blank' },
          `Open what ${name} shared`,
        )
      : null,
    link ? h('p', { class: 'ld-small' }, 'It opens on another site, which is not Ember’s.') : null,
  );
}
function booked(pg, t, r) {
  const link = callLink(base, r.key);
  show(
    who(pg.name, pg.photo, ''),
    card(
      h('h2', { id: 'ldBooked' }, 'Your call is booked'),
      h('p', { class: 'ld-when' }, callWhen(r.at, myTz)),
      h('p', null, `${r.n || t.n} with ${pg.name} · ${mins(r.mins || t.mins)}${t.where ? ' · ' + t.where : ''}`),
      h(
        'p',
        { class: 'ld-small' },
        `In ${tzWords(myTz)}. Keep this link: it is how you move or cancel the call. Anyone who has it can do the same, so keep it to yourself.`,
      ),
      h('p', { class: 'ld-keep', id: 'ldKeep' }, link),
      h(
        'div',
        { class: 'ld-row' },
        h(
          'button',
          {
            class: 'ld-btn quiet',
            type: 'button',
            on: {
              click: async e => {
                try {
                  await navigator.clipboard.writeText(link);
                  e.target.textContent = 'Copied';
                } catch (err) {
                  e.target.textContent = 'Select the link above to copy it';
                }
              },
            },
          },
          'Copy the link',
        ),
        h(
          'a',
          {
            class: 'ld-btn quiet',
            href: icsHref(r.at, r.mins || t.mins, `${r.n || t.n} with ${pg.name}`, link),
            download: 'call.ics',
          },
          'Add to my calendar',
        ),
      ),
      afterBox(pg.after, pg.name),
    ),
  );
}
/** A calendar file made here in the browser, holding only the time, the title and the person's own link. */
function icsHref(at, m, title, link) {
  const z = d => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, ''),
    safe = s =>
      String(s)
        .replace(/[\\;,]/g, ' ')
        .replace(/\s+/g, ' ');
  const text = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ember//Lead call//EN',
    'BEGIN:VEVENT',
    'UID:' + z(at) + '-' + Math.random().toString(36).slice(2) + '@embertrain',
    'DTSTAMP:' + z(Date.now()),
    'DTSTART:' + z(at),
    'DTEND:' + z(new Date(at).getTime() + m * 6e4),
    'SUMMARY:' + safe(title),
    'DESCRIPTION:' + safe('To move or cancel: ' + link),
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(text);
}

/* ---------- their own call: see it, move it, cancel it ---------- */
async function callPage(key) {
  const st = {
    mode: '',
    times: /** @type {string[] | null} */ (null),
    day: '',
    at: '',
    err: '',
    busy: false,
    said: '',
  };
  let c = await rpc('sales_pub_call', { p_key: key });
  if (!c || c.error)
    return plain(
      c && c.error === 'off' ? 'This page is not open at the moment' : 'This link does not open a call',
      'Check it, or ask your coach for a new one.',
    );
  // a coach with no page of their own has no name to give here
  const coachName = c.coach || '';
  c.coach = coachName || 'your coach';
  document.title = `Your call with ${c.coach} · Ember`;
  const again = async () => {
    const r = await rpc('sales_pub_call', { p_key: key }).catch(() => null);
    if (r && !r.error) c = r;
  };
  const moveOpen = async () => {
    st.mode = 'move';
    st.times = null;
    st.err = '';
    draw();
    const s = span(31);
    st.down = false;
    st.times =
      (await rpc('sales_pub_call_times', { p_key: key, p_from: s.from, p_to: s.to }).catch(() => {
        st.down = true;
        return [];
      })) || [];
    draw();
  };
  const act = async (name, args, said) => {
    if (st.busy) return;
    st.busy = true;
    draw();
    const r = await rpc(name, args).catch(() => ({ error: '' }));
    st.busy = false;
    if (r && r.ok) {
      await again();
      st.mode = '';
      st.at = '';
      st.err = '';
      st.said = said;
    } else {
      st.err =
        r && r.error === 'closed' ? 'This call can no longer be changed here. Message your coach.' : why(r && r.error);
      if (r && r.error === 'taken') return moveOpen();
    }
    draw();
  };
  function draw() {
    const open = !c.cancelled && !c.done;
    show(
      who(coachName, c.photo, ''),
      card(
        h(
          'h2',
          { id: 'ldCall' },
          c.cancelled
            ? 'This call was cancelled'
            : c.done
              ? 'This call has taken place'
              : (c.first ? c.first + ', your' : 'Your') + ' call is booked',
        ),
        h('p', { class: 'ld-when', id: 'ldWhen' }, callWhen(c.at, myTz)),
        h('p', null, `${c.n} with ${c.coach} · ${mins(c.mins)}${c.where ? ' · ' + c.where : ''}`),
        h('p', { class: 'ld-small' }, `In ${tzWords(myTz)}, from this device.`),
        st.said ? h('p', { id: 'ldSaid', role: 'status' }, h('b', null, st.said)) : null,
        open ? afterBox(c.after, c.coach) : null,
        open && /^https:\/\//.test(c.link || '')
          ? h('a', { class: 'ld-btn', href: c.link, rel: 'noopener noreferrer', target: '_blank' }, 'Join the call')
          : open && !c.link && callShowJoin(c.at, c.mins)
            ? h(
                'a',
                { class: 'ld-btn', id: 'ldJoin', href: './call.html?k=' + encodeURIComponent(key) },
                'Join the call',
              )
            : null,
        open && !st.mode
          ? h(
              'div',
              { class: 'ld-row' },
              h('button', { class: 'ld-btn quiet', id: 'ldMove', type: 'button', on: { click: moveOpen } }, 'Move it'),
              h(
                'button',
                {
                  class: 'ld-btn quiet',
                  id: 'ldCancel',
                  type: 'button',
                  on: {
                    click: () => {
                      st.mode = 'cancel';
                      st.err = '';
                      draw();
                    },
                  },
                },
                'Cancel it',
              ),
            )
          : null,
        !open && !st.mode ? h('p', { class: 'ld-small' }, `To arrange another, message ${c.coach}.`) : null,
      ),
      st.mode === 'move'
        ? card(
            h('h2', null, 'Choose a new time'),
            ...(st.times === null
              ? [h('p', { class: 'ld-small' }, 'Finding the open times.')]
              : st.times.length
                ? timePicker(st.times, st, draw)
                : [
                    h(
                      'p',
                      null,
                      st.down
                        ? 'The open times could not be read just now. Check your connection and try again.'
                        : `Nothing else is open just now. Message ${c.coach} to arrange it.`,
                    ),
                  ]),
            errLine(st.err),
            h(
              'div',
              { class: 'ld-row' },
              h(
                'button',
                {
                  class: 'ld-btn quiet',
                  type: 'button',
                  on: {
                    click: () => {
                      st.mode = '';
                      draw();
                    },
                  },
                },
                'Keep it as it is',
              ),
              h(
                'button',
                {
                  class: 'ld-btn',
                  id: 'ldMoveGo',
                  type: 'button',
                  disabled: !st.at || st.busy,
                  on: {
                    click: () =>
                      act('sales_pub_move', { p_key: key, p_at: st.at }, 'Moved. This link still opens your call.'),
                  },
                },
                'Move to this time',
              ),
            ),
          )
        : null,
      st.mode === 'cancel'
        ? card(
            h('h2', null, 'Cancel this call?'),
            h('p', null, `${coachName || 'Your coach'} is told it was cancelled. The time opens up for someone else.`),
            errLine(st.err),
            h(
              'div',
              { class: 'ld-row' },
              h(
                'button',
                {
                  class: 'ld-btn quiet',
                  type: 'button',
                  on: {
                    click: () => {
                      st.mode = '';
                      draw();
                    },
                  },
                },
                'Keep the call',
              ),
              h(
                'button',
                {
                  class: 'ld-btn',
                  id: 'ldCancelGo',
                  type: 'button',
                  disabled: st.busy,
                  on: { click: () => act('sales_pub_cancel', { p_key: key }, '') },
                },
                'Cancel the call',
              ),
            ),
          )
        : null,
    );
  }
  draw();
}

/* ---------- ask about coaching ---------- */
async function enquirePage(slug) {
  const pg = await rpc('sales_pub_page', { p_slug: slug });
  if (!pg || pg.error === 'not_found')
    return plain('This page does not exist', 'Check the link, or ask for a new one.');
  if (pg.error || !pg.enquiry)
    return plain(
      (pg.name || 'This coach') + ' is not taking enquiries here just now',
      'Ask them for another way to get in touch.',
    );
  document.title = `Ask ${pg.name} about coaching · Ember`;
  const st = { d: {}, a: {}, note: '', agree: false, err: '', busy: false };
  const send = async () => {
    const bad =
      detailsWrong(st.d) || (answersMissing(pg.enquiry.qs, st.a).length ? 'answers' : !st.agree ? 'no_consent' : '');
    st.err = bad ? why(bad) : '';
    if (bad || st.busy) return draw();
    st.busy = true;
    draw();
    const r = await rpc('sales_pub_enquire', {
      p_slug: slug,
      p: {
        ...detailsOut(st.d),
        note: st.note,
        answers: st.a,
        agree: true,
        cv: LEAD_CONSENT.v,
        tag: q.get('from') || '',
      },
    }).catch(() => ({ error: '' }));
    st.busy = false;
    if (r && r.ok)
      return show(
        who(pg.name, pg.photo, ''),
        card(h('h2', { id: 'ldSent' }, 'Sent'), h('p', null, `${pg.name} has your message and will be in touch.`)),
      );
    st.err = why(r && r.error);
    draw();
  };
  function draw() {
    show(
      who(pg.name, pg.photo, pg.intro || 'Ask about coaching'),
      card(
        ...detailFields(st.d),
        ...(pg.enquiry.qs || []).map(x => qField(x, st.a)),
        field(
          'Anything you want to say',
          h('textarea', {
            class: 'ld-in',
            id: 'ldNote',
            maxLength: 800,
            value: st.note,
            on: { input: e => (st.note = e.target.value) },
          }),
          true,
        ),
        agreeBox(LEAD_CONSENT.enquire(pg.name), st),
        errLine(st.err),
        h(
          'button',
          { class: 'ld-btn', id: 'ldSend', type: 'button', disabled: st.busy, on: { click: send } },
          st.busy ? 'Sending' : 'Send',
        ),
      ),
    );
  }
  draw();
}

/* ---------- a form sent to them ---------- */
async function formPage(key) {
  const f = await rpc('sales_pub_form', { p_key: key });
  if (!f || f.error)
    return plain(
      f && f.error === 'off' ? 'This page is not open at the moment' : 'This link does not open a form',
      'Check it, or ask your coach for a new one.',
    );
  const name = f.coach || 'your coach';
  document.title = `${f.form.title} · Ember`;
  if (f.done)
    return show(
      who(name, f.photo, ''),
      card(h('h2', null, 'Already answered'), h('p', null, `${name} has your answers. Thank you.`)),
    );
  const st = { a: {}, agree: false, err: '', busy: false },
    qs = f.form.secs.flatMap(s => s.qs);
  const send = async () => {
    const bad = answersMissing(qs, st.a).length ? 'answers' : !st.agree ? 'no_consent' : '';
    st.err = bad ? why(bad) : '';
    if (bad || st.busy) return draw();
    st.busy = true;
    draw();
    const r = await rpc('sales_pub_form_answer', {
      p_key: key,
      p: { answers: st.a, agree: true, cv: LEAD_CONSENT.v },
    }).catch(() => ({ error: '' }));
    st.busy = false;
    if (r && r.ok)
      return show(
        who(name, f.photo, ''),
        card(h('h2', { id: 'ldSent' }, 'Sent'), h('p', null, `${name} has your answers. Thank you.`)),
      );
    st.err = r && r.error === 'closed' ? 'These were already sent.' : why(r && r.error);
    draw();
  };
  function draw() {
    show(
      who(name, f.photo, ''),
      card(
        h('h2', null, f.form.title),
        f.form.intro ? h('p', null, f.form.intro) : null,
        ...f.form.secs.flatMap(s => [s.t ? h('p', { class: 'ld-sec' }, s.t) : null, ...s.qs.map(x => qField(x, st.a))]),
        agreeBox(LEAD_CONSENT.form(name), st),
        errLine(st.err),
        h(
          'button',
          { class: 'ld-btn', id: 'ldSend', type: 'button', disabled: st.busy, on: { click: send } },
          st.busy ? 'Sending' : 'Send my answers',
        ),
      ),
    );
  }
  draw();
}

/* ---------- a package, as a lead reads it (Sales round 4, decision 6: web only) ---------- */
const moneyOut = (n, cur) => {
  try {
    return new Intl.NumberFormat('en-IE', {
      style: 'currency',
      currency: cur,
      maximumFractionDigits: Number(n) % 1 ? 2 : 0,
    }).format(Number(n));
  } catch (e) {
    return String(n);
  }
};
async function offerPage(slug, id) {
  const pg = await rpc('sales_pub_offer', { p_slug: slug, p_offer: id || '' });
  if (!pg || pg.error === 'not_found')
    return plain('This page does not exist', 'Check the link, or ask for a new one.');
  if (pg.error === 'no_offer')
    return plain('This package is not here just now', `Ask ${pg.name || 'the coach'} about it, or for a new link.`);
  if (pg.error) return plain((pg.name || 'This coach') + ' is not showing this here just now', 'Ask them about it.');
  const o = pg.offer,
    tag = q.get('from') || '';
  document.title = `${o.n} with ${pg.name} · Ember`;
  const go = (k, extra) =>
    base + 'lead.html?' + new URLSearchParams({ [k]: slug, ...extra, ...(tag ? { from: tag } : {}) });
  const facts = [
    o.months ? `${o.months} ${o.months === 1 ? 'month' : 'months'}` : '',
    o.price != null ? moneyOut(o.price, o.cur) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  show(
    who(pg.name, pg.photo, 'A coaching package'),
    card(
      h('h2', { id: 'ldOffer' }, o.n),
      facts ? h('p', { class: 'ld-price', id: 'ldFacts' }, facts) : null,
      o.about ? h('p', null, o.about) : null,
      o.points && o.points.length
        ? h('ul', { class: 'ld-points', id: 'ldPoints' }, ...o.points.map(t => h('li', null, t)))
        : null,
      pg.book || pg.enquiry
        ? h(
            'div',
            { class: 'ld-row' },
            pg.book
              ? h('a', { class: 'ld-btn', id: 'ldBook', href: go('b', { t: pg.book }) }, 'Book a call about it')
              : null,
            pg.enquiry
              ? h(
                  'a',
                  { class: 'ld-btn' + (pg.book ? ' quiet' : ''), id: 'ldAsk', href: go('e', {}) },
                  'Ask a question',
                )
              : null,
          )
        : h('p', { class: 'ld-small' }, `Ask ${pg.name} about it the way you got this link.`),
      h(
        'p',
        { class: 'ld-small' },
        `Written by ${pg.name}. Nothing is paid or agreed on this page: you talk it through with them first.`,
      ),
    ),
  );
}

(async () => {
  try {
    if (q.get('c')) await callPage(q.get('c'));
    else if (q.get('f')) await formPage(q.get('f'));
    else if (q.get('e')) await enquirePage(q.get('e'));
    else if (q.get('b')) await bookPage(q.get('b'));
    else if (q.get('o')) await offerPage(q.get('o'), q.get('p'));
    else plain('This link does not open anything', 'Check it, or ask for a new one.');
  } catch (e) {
    plain('This page could not be opened', 'Check your connection and try again.');
  }
})();
