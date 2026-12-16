/* ---------- a coach's calendar link (plan 8 of the 7 December 2026 walkthrough, round 1) ----------
   One private address the coach adds to Google Calendar, Apple Calendar or Outlook. Their calls, the check-ins
   due and what they put off with Later show there and keep themselves up to date, with no Google sign-in.

   The address carries a key of its own (cal_feed_make, only its hash is kept), as the widgets' does. While it
   is on, this app lists what is coming up (calfItems) and hands the list to the server (cal_feed_put) when it
   changes; the `calendar` server function adds the calls booked from the coach's open times live and serves
   the file. What may be listed is in calfeed.js, shared with the server, which cleans every item again: a
   client's first name and initial, the kind of thing and its day. Never a figure, a message, an answer, a
   note, or anything about health or a cycle. Sample clients are never listed. A new address stops the old one
   at once; turning it off deletes the list. The key is kept on this computer only (ember:calKey), so another
   computer sees that the link is on and can make a new address, which replaces this one. */
const CALF = { st: undefined, busy: false, ask: '', sent: '', timer: 0 };
const calfKeyAt = () => 'ember:calKey:' + Store.uid;
const calfCan = () => !!(Store.durable && Store.uid && FEATURES.coach && amCoach());

/** What is coming up, as the calendar link lists it: the next eight weeks of the coach's agenda, without the
    booked calls (the server reads those live) and without sample clients, and each row put aside with Later on
    the day it comes back. */
function calfItems() {
  const out = [],
    tk = today(),
    real = id => {
      const c = id && clientList().find(k => k.id === id);
      return !c || c.kind !== 'sample';
    };
  for (const x of coAgenda(FEED_AHEAD)) {
    if (!x.k || x.k === 'slot' || !real(x.id)) continue;
    if (x.k === 'call' && x.tm) {
      const at = new Date(x.d + 'T' + x.tm + ':00').getTime();
      if (Number.isFinite(at)) {
        out.push({ k: 'call', n: feedName(x.n), at, mins: x.mins || 30, ...(x.sl ? { l: 'Sales call' } : {}) });
        continue;
      }
    }
    out.push({ k: x.k, n: feedName(x.n), d: x.d });
  }
  const qs = CO.qs || {},
    seen = new Set();
  for (const q of coQueue({ all: true })) {
    const back = qs[q.id];
    if (!back || back <= tk || !q.c || q.c.kind === 'sample') continue;
    const key = q.c.id + back + queueKind(q.id);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ k: 'later', n: feedName(q.c.name), d: back, w: queueKind(q.id) });
  }
  return feedClean(out, Date.now());
}

/* Called with every redraw: a few seconds after things settle, the list goes to the server if it changed. */
function calfSync() {
  if (!CO || !CO.feed || !calfCan()) return;
  clearTimeout(CALF.timer);
  CALF.timer = setTimeout(async () => {
    if (CALF.busy || !CO.feed || !calfCan()) return;
    let items, text;
    try {
      items = calfItems();
      text = JSON.stringify(items);
    } catch (e) {
      return;
    }
    if (text === CALF.sent) return;
    CALF.busy = true;
    try {
      const { data, error } = await (await supabaseClient()).rpc('cal_feed_put', { p_items: items });
      if (error) throw error;
      CALF.sent = text;
      if (CALF.st && data !== false) {
        CALF.st.items_at = new Date().toISOString();
        calfDraw();
      }
      // the server has no address for this coach (turned off on another computer): stop listing
      if (data === false) {
        delete CO.feed;
        saveCO();
      }
    } catch (e) {
    } finally {
      CALF.busy = false;
    }
  }, 4000);
}

async function calfState() {
  try {
    const { data, error } = await (await supabaseClient()).rpc('cal_feed_state');
    if (error) throw error;
    CALF.st = data || null;
    if (!!CALF.st !== !!CO.feed) {
      if (CALF.st) CO.feed = 1;
      else delete CO.feed;
      saveCO();
    }
    if (!CALF.st) LS.del(calfKeyAt());
  } catch (e) {
    CALF.st = CALF.st === undefined ? null : CALF.st;
  }
  calfDraw();
}
const calfDraw = () => {
  const b = $('#calfBody');
  if (b) b.innerHTML = calfHtml();
};

function calfHtml() {
  if (CALF.st === undefined)
    return `<div class="busy"><div class="spinner"></div>Looking for your calendar address</div>`;
  const shows = `<div class="card stack" style="gap:6px"><b>What it shows</b><p class="small" style="margin:0">Calls with clients, the days check-ins are due, phases ending, leads to get back to, and the people you put off with Later on the day they come back.</p><p class="small muted" style="margin:0">Each one by a client's first name and initial and what it is, such as "Check-in due: Aoife B." Never a figure, a message, an answer or anything about their health. Sample clients are left out.</p></div>`;
  if (!CALF.st)
    return `<p>See your Ember diary beside everything else in Google Calendar, Apple Calendar or Outlook. You add one private address once, and it keeps itself up to date. No Google sign-in is needed.</p>${shows}<p class="small muted">Anyone who has the address can see what it shows, and so can the company whose calendar you add it to. You can make a new address or turn it off at any time.</p><button class="btn" data-act="calfMake" ${CALF.busy ? 'disabled' : ''}>Make my calendar address</button>`;
  const key = LS.get(calfKeyAt()),
    url = key ? calFeedUrl(key) : '',
    web = url.replace(/^https?:/, 'webcal:'),
    when = CALF.st.items_at
      ? 'Last listed from Ember ' + relWhen(CALF.st.items_at) + '.'
      : 'It lists what is coming up the next time Ember is open.';
  const ask =
    CALF.ask === 'new'
      ? `<div class="card stack" style="gap:8px" id="calfAsk"><b>Make a new address?</b><p class="small muted" style="margin:0">The one you have now stops working at once. Add the new one to your calendar again, and remove the old one there.</p><div class="row" style="gap:8px"><button class="btn sm" data-act="calfNew">Make a new address</button><button class="btn sm ghost" data-act="calfAskNo">Keep this one</button></div></div>`
      : CALF.ask === 'off'
        ? `<div class="card stack" style="gap:8px" id="calfAsk"><b>Turn the calendar link off?</b><p class="small muted" style="margin:0">The address stops working and what it listed is deleted. Your calendar keeps the events it already has until it next checks, then empties. Remove it there too.</p><div class="row" style="gap:8px"><button class="btn sm danger" data-act="calfOff">Turn it off</button><button class="btn sm ghost" data-act="calfAskNo">Keep it on</button></div></div>`
        : '';
  return `${
    key
      ? `<label class="f">Your calendar address<input class="inp" id="calfUrl" readonly value="${esc(url)}" data-act="calfSelect"></label><button class="btn" data-act="calfCopy">Copy the address</button><div class="grid2"><a class="btn sm ghost" style="text-decoration:none" href="https://calendar.google.com/calendar/render?cid=${encodeURIComponent(web)}" target="_blank" rel="noopener">Add to Google Calendar</a><a class="btn sm ghost" style="text-decoration:none" href="${esc(web)}">Apple or Outlook</a></div><p class="small muted">Or in Google Calendar on a computer: Other calendars, then the plus, then From URL, and paste the address. It shows on your phone too once it is added.</p>`
      : `<div class="card stack" style="gap:8px"><b>Your calendar link is on</b><p class="small muted" style="margin:0">The address was made on another computer, so it is not shown here. To use it here, make a new address: the old one stops working, so add the new one to your calendar instead.</p></div>`
  }<p class="small muted">Google checks the address on its own timetable, usually every few hours, so something booked a moment ago can take a while to appear. ${when}</p>${shows}${
    ask ||
    `<div class="row wrap" style="gap:8px"><button class="btn sm ghost" data-act="calfAskNew">Make a new address</button><button class="btn sm ghost" data-act="calfAskOff">Turn it off</button></div>`
  }`;
}
/* "a few minutes ago", "today at 14:05", or the date */
function relWhen(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const mins = Math.round((Date.now() - t) / 6e4);
  if (mins < 2) return 'just now';
  if (mins < 60) return mins + ' minutes ago';
  const d = new Date(t),
    k = dkey(d),
    tm = pad(d.getHours()) + ':' + pad(d.getMinutes());
  return k === today() ? 'today at ' + tm : shortDate(k) + ' at ' + tm;
}

A.calFeed = () => {
  if (!calfCan()) return toast('The calendar link works for a coach, signed in.');
  CALF.ask = '';
  openSheet(`${sh('Your calendar in Google')}<div class="sheet-b" id="calfBody">${calfHtml()}</div>`, true);
  calfState();
};
async function calfMakeKey() {
  CALF.busy = true;
  calfDraw();
  try {
    const { data, error } = await (await supabaseClient()).rpc('cal_feed_make');
    if (error || !data) throw error || new Error('no key');
    LS.set(calfKeyAt(), data);
    CO.feed = 1;
    saveCO();
    CALF.sent = '';
    CALF.ask = '';
    CALF.busy = false;
    await calfState();
    calfSync();
    return true;
  } catch (e) {
    CALF.busy = false;
    calfDraw();
    toast('That did not work. Check your connection and try again.');
    return false;
  }
}
A.calfMake = async () => {
  if (await calfMakeKey()) toast('Your address is ready. Add it to your calendar.', 'good');
};
A.calfAskNew = () => {
  CALF.ask = 'new';
  calfDraw();
};
A.calfAskOff = () => {
  CALF.ask = 'off';
  calfDraw();
};
A.calfAskNo = () => {
  CALF.ask = '';
  calfDraw();
};
A.calfNew = async () => {
  if (await calfMakeKey()) toast('A new address. The old one has stopped working.', 'good');
};
A.calfOff = async () => {
  try {
    const { error } = await (await supabaseClient()).rpc('cal_feed_drop');
    if (error) throw error;
  } catch (e) {
    return toast('That did not work. Check your connection and try again.');
  }
  LS.del(calfKeyAt());
  delete CO.feed;
  saveCO();
  CALF.st = null;
  CALF.ask = '';
  CALF.sent = '';
  calfDraw();
  render();
  toast('The calendar link is off. Remove it from your calendar too.');
};
A.calfCopy = () => {
  const key = LS.get(calfKeyAt());
  if (key) copyText(calFeedUrl(key), 'Address copied. Paste it into your calendar.');
};
A.calfSelect = () => {
  const i = $('#calfUrl');
  if (i) i.select();
};
