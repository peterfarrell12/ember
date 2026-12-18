/* ================= the coach's eight areas (build thread 35, December 2026) =================
   The side bar (coSidebar in 08p-codesk.js) and the phone's More (cmMore in 08vq-command.js) are laid out as
   Coach Command, then four folding groups (Clients, Library, Community, Business; sbGroup in 08p-codesk.js),
   then Ember AI and Settings. This file holds the
   pages that are new as entries: Marketing (tab `mkt`, Your page for now), Money (tab `money`, web only) and
   Community (tab `community`, which shows group chats and challenges as one page with a row of chips).
   Sales keeps the tab `biz`, so every older way into Business lands on it. Each area's own thread fills its
   page; an entry with nothing behind it is not drawn (areaOn). */

/* the count on Sales: the Sales area's own once it lands (slWaiting), else the Business page's */
/* eslint-disable no-undef */
const salesWaiting = () =>
  typeof slWaiting === 'function' && (typeof slOn !== 'function' || slOn()) ? slWaiting() : bzWaiting();
/* eslint-enable no-undef */

/** the tabs this file draws @param {string} t */
const areaTab = t => ['mkt', 'money', 'community'].includes(t) || (t === 'ai' && areaOn('ai'));

/** whether an area's entry is drawn @param {string} a */
function areaOn(a) {
  if (a === 'community') return coachingOn() || grSample();
  if (a === 'mkt') return true;
  // Money is never drawn inside the phone apps, where nothing may be sold or priced
  if (a === 'money') return !isNative();
  // Ember AI gains its entry once its page exists (the Ember AI thread defines viewEmberAi)
  // eslint-disable-next-line no-undef
  if (a === 'ai') return typeof viewEmberAi === 'function';
  return false;
}

/** the page for a tab of this file @param {string} t */
function areaView(t) {
  if (t === 'mkt') return mkPage();
  if (t === 'money') return areaOn('money') ? viewMoney() : bzPage();
  if (t === 'community') return cmyPage('groups');
  // eslint-disable-next-line no-undef
  if (t === 'ai') return viewEmberAi();
  return '';
}

const areaHead = (title, sub, right = '') =>
  coDesk()
    ? cdHead(title, sub, right)
    : `<div class="between"><h2 class="sec-h" style="font-size:22px">${title}</h2>${right}</div>`;

/* ---------- Marketing: Your page, until the Marketing thread adds its other pages as chips ---------- */
function mkPage() {
  bzPrep();
  /* Email (contacts and campaigns, 08vn-campaigns.js) sits beside Your page behind a row of chips, with an account */
  const mail = typeof mkMailOn === 'function' && mkMailOn(),
    v = mail ? mkView() : 'page',
    open = mail && v === 'mail' && (MK.ed || MK.rep);
  /* with an account Marketing has four tabs (08vz-mkpage.js): Home, Your page, Capture and Grow (Content, Email) */
  const body =
    v === 'mail'
      ? mkMail()
      : v === 'home'
        ? mkpHome()
        : v === 'capture'
          ? mkpCapture()
          : v === 'content'
            ? mkContent()
            : mail
              ? mkpPage()
              : bzPageCard();
  return `<div class="bz ${coDesk() ? 'bz-desk' : ''} ${v === 'mail' ? 'mk' : mail ? 'mh' : ''}" id="mkPage" data-v="${v}">${open ? '' : areaHead('Marketing', mail ? 'Your page, every way people find you, and what brings them' : 'Your page, and how people find you', `<span class="row ah-bar">${ahButtons('marketing')}</span>`) + ahWelcome('marketing')}${mail && !open ? mkpChips(v) : ''}${body}</div>`;
}

/* ---------- Money: today's money card on a page of its own; the Money thread fills it ---------- */
function viewMoney() {
  bzPrep();
  return `<div class="bz ${coDesk() ? 'bz-desk' : ''}" id="mnPage">${areaHead('Money', 'Who is paying, what came in, and what needs a look', `<span class="row ah-bar">${ahButtons('money')}${mnHeadRight()}</span>`)}${ahWelcome('money')}${mnPageBody()}${bzMoney().replace('<h2>Money</h2>', '<h2>Payments from clients</h2>')}</div>`;
}
A.mnOpen = () => A.tab({ tab: 'money' });

/* ---------- Community: group chats and challenges as one entry ---------- */
/** @param {'groups'|'journeys'} at */
function cmyChips(at) {
  const chip = (tab, label) =>
    `<button data-act="cmyGo" data-to="${tab}" aria-pressed="${at === tab}">${label}</button>`;
  return `<div class="seg cmy-seg" role="group" aria-label="Community">${chip('groups', 'Group chats')}${chip('journeys', 'Challenges')}</div>`;
}
/** @param {'groups'|'journeys'} at */
function cmyPage(at) {
  const page = (at === 'journeys' ? jrPage() : grPage())
    // the page is reached from Community, not the Library, and the journeys page is Challenges here
    .replace(/^<button class="link lb-back"[^>]*>[\s\S]*?<\/button>/, '')
    .replace(/<(h1|h2 class="sec-h")>Journeys</, '<$1>Challenges<');
  // the switch sits under the page's title (and its buttons), else at the top
  const head =
    page.match(/^<div class="pg-h">[\s\S]*?<div class="pg-a">[\s\S]*?<\/div><\/div>/) ||
    page.match(/^<div class="lb-ph">[\s\S]*?<\/div>(?:<div class="row lb-acts">[\s\S]*?<\/div>)?/);
  const at0 = head ? head[0].length : 0;
  return `<div class="cmy">${page.slice(0, at0)}${cmyChips(at)}${page.slice(at0)}</div>`;
}
/* a chip goes to the page as the side bar's entry used to (A.tab sets which chat or journey is open) */
A.cmyGo = d => A.tab({ tab: d.to });
