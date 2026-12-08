/* ================= how Ember is used, and feedback =================
   For the coach pilot's measures (activation, weekly use, support issues, retention) and for deciding what to
   build. The rules and the list of what can be counted are in usage.js; the tables and the owner's views are in
   supabase/migrations/…_usage_and_feedback.sql.

   Counting is off until the person switches on "Share how you use Ember": asked once, on the first visit after the
   first run, with "No thanks" beside it, and changeable under You, Your data. Switching it off deletes what was
   counted. Only counts are sent, never what was logged. Feedback is something a person writes and sends
   themselves, from You (anyone) or the coach's Library, so it does not wait on that switch. Both need an account:
   the browser tests' device-only mode shows neither. */
const usageOn = () => Store.durable && authConfigured() && !DEMO && !!CONSENT && CONSENT.use === true && guided();
const usageRole = () => (isCoach() ? 'coach' : FEATURES.coach && hasCoach() ? 'client' : 'self');
const usageCalls = async () => usageApi(await supabaseClient());
let USE = null;
const useCounter = () =>
  USE ||
  (USE = usageCounter({
    send: async b => (await usageCalls()).add(b),
    on: usageOn,
    role: usageRole,
    platform: nativePlatform(),
    version: __APP_VERSION__,
    day: today,
    // what has not been sent yet waits on the device (counts only), so closing the app does not lose it
    keep: {
      load: () => LS.get('ember:usage:held'),
      save: v => (v ? LS.set('ember:usage:held', v) : LS.del('ember:usage:held')),
    },
  }));
function usageCount(name) {
  if (usageOn()) useCounter().count(name);
}
function usageTap(act) {
  if (usageOn()) useCounter().act(act);
}
/* once a day per device, at start and when the app comes back on a new day */
function usageOpen() {
  if (!usageOn()) return;
  if (LS.get('ember:usage:held')) useCounter().flush(); // left from a page that closed before sending
  const k = 'ember:usage:open';
  if (LS.get(k) === today()) return;
  LS.set(k, today());
  usageCount('app_open');
}
document.addEventListener('visibilitychange', () => {
  if (!USE) return;
  if (document.hidden) USE.flush();
  else usageOpen();
});
window.addEventListener('pagehide', () => USE && USE.flush());

/* ---------- the switch, under You, Your data ---------- */
const USAGE_WHAT = 'Counts of what you use, such as how many foods you log. Never what you log';
A.useToggle = async () => {
  const on = !(CONSENT && CONSENT.use === true);
  saveConsent({ use: on, useAt: nowIso(), useAsked: 1 });
  consentRedraw();
  if (on) {
    usageOpen();
    return toast('Thank you. Only counts are shared, never what you log.');
  }
  if (USE) USE.clear();
  LS.del('ember:usage:held');
  try {
    await (await usageCalls()).forget();
    toast('Off. What was counted has been deleted.');
  } catch (e) {
    toast('Off. Nothing more is counted. Deleting what was counted did not go through; it will be tried again.');
    LS.set('ember:usage:forget', 1);
  }
};
/* a deletion that failed (no connection) is tried again at the next start */
async function usageForgetPending() {
  if (!LS.get('ember:usage:forget') || !Store.durable || (CONSENT && CONSENT.use === true)) return;
  try {
    await (await usageCalls()).forget();
    LS.del('ember:usage:forget');
  } catch (e) {
    /* next time */
  }
}

/* ---------- asked once, on a visit after the first run ---------- */
let USE_BOX = null;
/* the answer closes the question's own sheet, never one that opened above it */
function useClose() {
  const i = sheets.indexOf(USE_BOX);
  USE_BOX = null;
  if (i < 0) return;
  if (i === sheets.length - 1) return closeSheet();
  sheets.splice(i, 1)[0].remove();
}
function usageAsk() {
  if (!guided() || !Store.durable || !authConfigured() || DEMO || !CONSENT || !P.onboarded) return;
  // asked once per account, and once per device in case the answer has not reached the account yet; the other
  // browser tests set ember:usage:asked so the question does not sit over the screens they are checking
  if (CONSENT.use !== undefined || CONSENT.useAsked || LS.get('ember:usage:asked')) return;
  // a coach is not asked in the middle of setting up: not during the first run, nor on the day of it, when the
  // next thing they do is invite someone (the question used to land on the invitation and close it)
  const rec = (typeof OB !== 'undefined' && OB.rec) || {};
  if (P.mode === 'coach' && (!P.coachSetup || (rec.coachAt && Date.now() - Date.parse(rec.coachAt) < 864e5))) return;
  setTimeout(() => {
    if (sheets.length || celeOpen || !S.ready || CONSENT.useAsked || $('#csRun')) return; // never on top of something else
    saveConsent({ useAsked: 1 });
    LS.set('ember:usage:asked', 1);
    openSheet(
      `${sh('Help shape Ember')}<div class="sheet-b stack">
      <p>Ember is new, and we would like to see which parts of it people use. May we count how often you use each one? For example, that you logged food three times today or opened your weekly review.</p>
      <p class="small muted">Only counts, never what you log: no foods, weights, messages or photos. The counts stay in Ember's own database in the EU and go to nobody else. You can switch this off at any time under ${setAt('data')}, which deletes them.</p>
      <p class="tiny muted"><a class="link" href="./privacy.html" target="_blank" rel="noopener">Privacy notice</a></p></div>
      <div class="sheet-f stack"><button class="btn" data-act="useYes">Share counts</button><button class="btn ghost" data-act="useNo">No thanks</button></div>`,
    );
    USE_BOX = sheets[sheets.length - 1];
  }, 1500);
}
A.useYes = () => {
  saveConsent({ use: true, useAt: nowIso() });
  useClose();
  usageOpen();
  toast('Thank you.');
};
A.useNo = () => {
  saveConsent({ use: false, useAt: nowIso() });
  useClose();
};

/* ---------- feedback ---------- */
const feedbackOn = () => Store.durable && authConfigured() && !DEMO;
const FB = { kind: 'problem', contact: false, busy: false };
A.feedback = () => {
  if (!feedbackOn()) return toast('Sign in to send feedback.');
  FB.kind = 'problem';
  FB.contact = false;
  const who = isCoach()
    ? 'Not shown to your clients.'
    : hasCoach()
      ? 'Not shown to your coach.'
      : 'Not shown to anyone else.';
  openSheet(
    `${sh('Send feedback')}<div class="sheet-b stack">
    <p class="small muted">Read by the people who build Ember. ${who}</p>
    <div class="f">What is it about?${segHtml('fbKind', FEEDBACK_KINDS, FB.kind)}</div>
    <label class="f">Tell us<textarea class="inp" id="fbBody" rows="5" maxlength="1000" autocapitalize="sentences" placeholder="What happened, or what would make Ember better for you?"></textarea></label>
    <button class="chk" data-act="fbContact" aria-pressed="false"><span class="tb"></span><span>You can email me about this</span></button>
    <p class="tiny muted">Please leave out health details. We also see which screen you sent it from, which app and which version.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="feedbackGo" id="fbGo">${ic('send')} Send</button></div>`,
    true,
  );
};
SEG.fbKind = v => (FB.kind = v);
A.fbContact = (_, el) => {
  FB.contact = !FB.contact;
  el.setAttribute('aria-pressed', String(FB.contact));
};
A.feedbackGo = async () => {
  const el = $('#fbBody'),
    body = el ? el.value.trim() : '';
  if (body.length < 3) return toast('Write a few words first.');
  if (FB.busy) return;
  FB.busy = true;
  try {
    await (
      await usageCalls()
    ).feedback({
      kind: FB.kind,
      body,
      role: usageRole(),
      screen: String(S.tab || ''),
      platform: nativePlatform(),
      version: __APP_VERSION__,
      contact: FB.contact,
    });
    usageCount('feedback_sent');
    closeSheet();
    toast('Sent. Thank you.', 'good');
  } catch (e) {
    toast(
      e && e.code === 'too_much_feedback'
        ? 'Five notes a day is the limit. Send more tomorrow.'
        : 'That did not send. Check your connection and try again.',
    );
  }
  FB.busy = false;
};
