// Turns a QA run into one page: report.html beside the pictures, ready to publish as an Artifact.
// Reads, from the run's folder: agent.json (the findings the agent reviewed, written by the agent after looking
// at the pictures), walk.json, buttons.json, flows.json and e2e.json (whichever exist). A Hawkeye run on a module
// (hawkeye.mjs) adds module.json, wiring.json, depth.json, sql.json and live-<module>.json, and the agent adds a
// verdict for every feature of the plan (agent.features) and one for the module (agent.module).
//   node test/qa/report.mjs --out qa-out [--gallery 390,1440]
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
const read = f => (fs.existsSync(path.join(out, f)) ? JSON.parse(fs.readFileSync(path.join(out, f), 'utf8')) : null);
const agent = read('agent.json') || { findings: [] };
const walk = read('walk.json');
const buttons = read('buttons.json');
const flows = read('flows.json');
const accts = read('accounts.json');
const e2e = read('e2e.json');
const mod = read('module.json');
const wiring = read('wiring.json');
const depth = read('depth.json');
const sql = read('sql.json');
const live = mod ? read(`live-${mod.id}.json`) : null;
const gallery = arg('gallery', '390,1440').split(',').map(Number);
const esc = s =>
  String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SEV = { P0: 'Broken', P1: 'Fix soon', P2: 'Inconsistent', P3: 'Polish' };
const order = s => ['P0', 'P1', 'P2', 'P3'].indexOf(s);
const img = p => (p && fs.existsSync(path.join(out, p)) ? p : '');

/* the script's own findings, one line per kind of problem in one place, with where it was seen */
const measured = {};
for (const r of (walk && walk.results) || [])
  for (const f of r.findings || []) {
    const k = f.rule + '|' + f.sel.split(' > ').slice(-2).join(' > ');
    const m = (measured[k] = measured[k] || {
      rule: f.rule,
      sev: f.sev,
      msg: f.msg,
      sel: f.sel,
      text: f.text,
      seen: new Set(),
      shot: '',
      n: 0,
    });
    m.n++;
    m.seen.add(`${r.id} ${r.w} ${r.theme}`);
    if (order(f.sev) < order(m.sev)) m.sev = f.sev;
    if (!m.shot && r.marks) m.shot = r.marks;
  }
const mList = Object.values(measured).sort((a, b) => order(a.sev) - order(b.sev) || b.n - a.n);
const notOpened = ((walk && walk.results) || []).filter(r => r.error || r.opened === false);

const af = [...(agent.findings || [])].sort((a, b) => order(a.sev) - order(b.sev));
const count = s => af.filter(f => f.sev === s).length;
const flowFails = ((flows && flows.results) || []).filter(r => !r.ok);
const e2eFails = ((e2e && e2e.results) || []).filter(r => !r.ok);
const btnBad = ((buttons && buttons.results) || []).filter(r => r.status === 'error' || r.status === 'dialog');
const btnQuiet = ((buttons && buttons.results) || []).filter(r => r.status === 'no-change');

const pill = s => `<span class="sev ${s}">${s} ${SEV[s] || ''}</span>`;
const card = f => `<article class="f" id="${esc(f.id || '')}">
  <div class="fh">${pill(f.sev)}<span class="area">${esc(f.area)}</span>${f.where ? `<span class="where">${esc(f.where)}</span>` : ''}</div>
  <h3>${esc(f.title)}</h3>
  ${f.detail ? `<p>${esc(f.detail)}</p>` : ''}
  ${f.steps ? `<p class="small"><b>To see it:</b> ${esc(f.steps)}</p>` : ''}
  ${f.fix ? `<p class="small"><b>Suggested fix:</b> ${esc(f.fix)}</p>` : ''}
  ${f.file ? `<p class="small mono">${esc(f.file)}</p>` : ''}
  ${[]
    .concat(f.shot || [])
    .filter(img)
    .map(s => `<a href="${esc(s)}" target="_blank"><img loading="lazy" src="${esc(s)}" alt="${esc(f.title)}"></a>`)
    .join('')}
</article>`;

/* ---- a module run: verdicts by feature, the ledger, what was saved and read back, and the wiring ---- */
// The verdicts a person would give. Only the agent gives one, after trying the feature; the paper check beside it
// says what the code and the tests show, and is never passed off as a verdict.
const VERDICTS = ['Works', 'Works with gaps', 'Thin', 'Broken', 'Missing', 'Off on purpose', 'Not tested'];
const vClass = v =>
  ({
    Works: 'ok',
    'Works with gaps': 'P1',
    Thin: 'P1',
    Broken: 'bad',
    Missing: 'bad',
    'Off on purpose': 'muted',
    'Not tested': 'muted',
  })[v] || 'muted';
const PAPER = {
  held: 'In the code, held by a test',
  untested: 'In the code, no test names it',
  part: 'Partly in the code',
  'no-code': 'Not in the code',
  later: 'Planned for later',
  unlisted: 'No evidence listed',
};
const judged = {};
for (const f of agent.features || []) judged[f.name] = f;
const feats = ((depth && depth.features) || []).map(f => {
  const j = judged[f.name] || {};
  // with no verdict from the agent: only what can be said without trying it
  const v = VERDICTS.includes(j.verdict)
    ? j.verdict
    : f.later
      ? 'Planned for later'
      : f.off
        ? 'Off on purpose'
        : f.paper === 'no-code'
          ? 'Missing'
          : 'Not tested';
  return { ...f, verdict: v, why: j.note || (f.off && !j.verdict ? f.off : '') || '', finding: j.finding || '' };
});
const vCount = v => feats.filter(f => f.verdict === v).length;
const groups = [...new Set(feats.map(f => f.group || ''))];
const featHtml = !feats.length
  ? ''
  : `<h2>Every feature in the plan</h2>
<p class="small muted">${feats.length} features from the approved plan${depth.plan ? ` (<a href="${esc(depth.plan)}">the plan</a>)` : ''}. The verdict is given after trying the feature; "On paper" is only what the code and the tests show. ${VERDICTS.concat(
      'Planned for later',
    )
      .filter(vCount)
      .map(v => `${vCount(v)} ${v.toLowerCase()}`)
      .join(', ')}.</p>
<table><tr><th>Feature</th><th>Verdict</th><th>Why</th><th>On paper</th></tr>${groups
      .map(
        g =>
          `<tr><th colspan="4">${esc(g)}</th></tr>` +
          feats
            .filter(f => (f.group || '') === g)
            .map(
              f =>
                `<tr><td>${esc(f.name)}</td><td class="${vClass(f.verdict)}">${esc(f.verdict)}</td><td>${esc(f.why)}${f.finding ? ` <a href="#${esc(f.finding)}">${esc(f.finding)}</a>` : ''}</td><td class="small muted">${esc(PAPER[f.paper] || f.paper)}${f.absent && f.absent.length && f.paper === 'part' ? `<div class="mono">absent: ${esc(f.absent.join('  '))}</div>` : ''}</td></tr>`,
            )
            .join(''),
      )
      .join('')}</table>`;

const show = v => (Array.isArray(v) ? `${v[0]} of ${v[1]}` : v == null ? 'not shown' : String(v));
const led = (live && live.ledger) || [];
const ledBad = led.filter(l => l.state === 'disagree'),
  ledGap = led.filter(l => l.state === 'not-shown');
const trips = (live && live.trips) || [];
const st = t => t.steps || {};
const liveHtml = !live
  ? ''
  : live.notRun
    ? `<h2>One number, everywhere it is shown</h2><p class="bad">Not run. ${esc(live.notRun)}</p>`
    : `<h2>One number, everywhere it is shown</h2>
<p class="small muted">A known set of records was made through the module's own functions on a local Supabase, with figures that cannot agree by accident. Each figure was then read in every place that shows it. ${led.length - ledBad.length - ledGap.length} of ${led.length} agree everywhere; ${ledBad.length} disagree; ${ledGap.length} are missing from a place that should show them.</p>
<table><tr><th>Figure</th><th>Seeded</th><th>Where it was read</th><th>Result</th></tr>${led
        .map(
          l =>
            `<tr><td>${esc(l.name)}${l.note ? `<div class="small muted">${esc(l.note)}</div>` : ''}</td><td>${esc(show(l.want))}</td><td>${l.seen
              .map(
                x =>
                  `${esc(x.where)}: <b class="${JSON.stringify(x.got) === JSON.stringify(l.want) ? '' : 'bad'}">${esc(show(x.got))}</b>`,
              )
              .join(
                '<br>',
              )}</td><td class="${l.state === 'agree' ? 'ok' : 'bad'}">${l.state === 'agree' ? 'Agrees' : l.state === 'disagree' ? 'Disagrees' : 'Not shown somewhere'}</td></tr>`,
        )
        .join('')}</table>
<h2>Saved, and still there after a reload</h2>
${
  trips.length
    ? `<table><tr><th>What was changed</th><th>Typed</th><th>Said Saved</th><th>In the database</th><th>On the screen after a reload</th><th>Result</th></tr>${trips
        .map(
          t =>
            `<tr><td>${esc(t.name)}</td><td>${esc(t.want)}</td><td>${st(t).said == null ? '' : st(t).said ? 'Yes' : 'No'}</td><td>${esc(st(t).stored == null ? '' : st(t).stored)}</td><td>${esc(st(t).shown == null ? '' : st(t).shown)}</td><td class="${t.ok ? 'ok' : 'bad'}">${t.ok ? 'Kept' : esc(t.why || 'Lost')}</td></tr>`,
        )
        .join('')}</table>`
    : '<p class="muted">Nothing was tried.</p>'
}
${(live.notes || []).length ? `<ul>${live.notes.map(n => `<li>${pill(n.sev)} ${esc(n.title)}: ${esc(n.detail)}</li>`).join('')}</ul>` : ''}`;

const wBad = ((wiring && wiring.functions) || []).filter(f => f.state !== 'used');
const W_STATE = {
  orphan: 'Nothing calls it',
  'tests-only': 'Only a test calls it',
  'never-called': 'The app has a way to call it that no screen uses',
};
const wiringHtml = !wiring
  ? ''
  : `<h2>Is it joined up</h2>
<p class="small muted">Read from the code without running it. Each line is a lead the agent confirmed or set aside in the findings above.</p>
<table><tr><th>Where two areas meet</th><th>Result</th></tr>${(wiring.seams || [])
      .map(
        x =>
          `<tr><td>${esc(x.name)}<div class="mono">${esc(x.source.join(', '))} in ${esc(x.readers.join(', '))}</div></td><td class="${x.ok ? 'ok' : 'bad'}">${x.ok ? 'Joined' : 'Not joined: no reader mentions the source'}</td></tr>`,
      )
      .join('')}</table>
<p class="small">${wiring.functions.length} database functions: ${wBad.length} not reached by the app or the server. ${wiring.missing.length} calls from the app with no function behind them. ${wiring.deadButtons.length} buttons with no action. ${wiring.twinIds.length} ids written in more than one place.</p>
${wBad.length ? `<table><tr><th>Function</th><th>State</th><th>Where</th></tr>${wBad.map(f => `<tr><td class="mono">${esc(f.name)}</td><td>${esc(W_STATE[f.state] || f.state)}</td><td class="mono">${esc(f.file)}:${f.line}</td></tr>`).join('')}</table>` : ''}
${wiring.missing.length ? `<table><tr><th>Call with no function</th><th>Where</th></tr>${wiring.missing.map(f => `<tr><td class="mono">${esc(f.fn)}</td><td class="mono">${esc(f.file)}:${f.line}</td></tr>`).join('')}</table>` : ''}
${wiring.deadButtons.length ? `<table><tr><th>Button with no action</th><th>Where</th></tr>${wiring.deadButtons.map(f => `<tr><td class="mono">${esc(f.act)}</td><td class="mono">${esc(f.file)}:${f.line}</td></tr>`).join('')}</table>` : ''}
${wiring.twinIds.length ? `<details><summary>Ids written in more than one place (${wiring.twinIds.length}): fine when only one is ever drawn, a bug when both are</summary><table><tr><th>Id</th><th>Where</th></tr>${wiring.twinIds.map(t => `<tr><td class="mono">${esc(t.id)}</td><td class="mono">${esc((t.at || []).map(a => a.file.split('/').pop() + ':' + a.line).join(', '))}</td></tr>`).join('')}</table></details>` : ''}`;

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(agent.title || (mod ? `Hawkeye on ${mod.name}` : 'Ember QA report'))}</title>
<style>
:root{--ink:#14201b;--muted:#5d6b64;--bg:#f6f5f1;--surface:#fff;--line:#e3e1da;--green:#0f3d2e;--ember:#c2410c;--gold:#8a6100;--blue:#1d4f91}
@media (prefers-color-scheme:dark){:root{--ink:#eef1ee;--muted:#a3ada8;--bg:#101614;--surface:#18201d;--line:#2a3430;--green:#7fc8a9;--ember:#ff8a5c;--gold:#e0b25a;--blue:#8fb6ec}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1080px;margin:0 auto;padding:32px 20px 80px}h1{font-size:28px;margin:0 0 4px;letter-spacing:-.01em}h2{font-size:20px;margin:40px 0 12px}h3{font-size:16px;margin:6px 0}
.muted{color:var(--muted)}.small{font-size:13px}.mono{font-family:ui-monospace,Menlo,monospace;font-size:12px;color:var(--muted)}
.lead{font-size:17px;margin:16px 0}.sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:20px 0}
.box{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:14px 16px}.box b{display:block;font-size:24px}
.f{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px;margin:0 0 12px}.f p{margin:6px 0}
.f img{display:block;max-width:100%;max-height:520px;margin-top:10px;border:1px solid var(--line);border-radius:8px}
.fh{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.area,.where{font-size:12px;color:var(--muted)}
.sev{font-size:12px;font-weight:600;padding:2px 8px;border-radius:99px;border:1px solid currentColor}.P0{color:var(--ember)}.P1{color:var(--gold)}.P2{color:var(--blue)}.P3{color:var(--muted)}
table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--line);border-radius:12px;overflow:hidden;font-size:13px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{font-weight:600;color:var(--muted)}
.ok{color:var(--green);font-weight:600}.bad{color:var(--ember);font-weight:600}
.gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}.gal a{display:block;color:inherit;text-decoration:none;font-size:12px}
.gal img{width:100%;height:220px;object-fit:cover;object-position:top;border:1px solid var(--line);border-radius:8px;background:var(--surface)}
details{margin:8px 0}summary{cursor:pointer;color:var(--muted)}
</style></head><body><main>
<h1>${esc(agent.title || (mod ? `Hawkeye on ${mod.name}` : 'Ember QA report'))}</h1>
<div class="muted small">${esc(agent.scope || '')}${walk ? ' · run ' + esc(walk.at.slice(0, 16).replace('T', ' ')) + ' UTC' : ''}${agent.commit ? ' · ' + esc(agent.commit) : ''}</div>
${agent.verdict ? `<p class="lead">${esc(agent.verdict)}</p>` : ''}
<div class="sum">
  <div class="box"><b class="P0">${count('P0')}</b>Broken</div><div class="box"><b class="P1">${count('P1')}</b>Fix soon</div>
  <div class="box"><b class="P2">${count('P2')}</b>Inconsistent</div><div class="box"><b class="P3">${count('P3')}</b>Polish</div>
  ${flows || e2e ? `<div class="box"><b>${((flows && flows.results.length) || 0) + ((e2e && e2e.results.length) || 0) - flowFails.length - e2eFails.length} / ${((flows && flows.results.length) || 0) + ((e2e && e2e.results.length) || 0)}</b>Workflow checks passed</div>` : ''}
  ${walk ? `<div class="box"><b>${walk.results.length}</b>Screen views checked</div>` : ''}
</div>
${agent.tours ? `<p><b>Product tours:</b> ${esc(agent.tours)}</p>` : ''}

${agent.module ? `<p class="lead"><b>${esc((mod && mod.name) || 'Module')}: ${esc(agent.module.verdict || '')}.</b> ${esc(agent.module.why || '')}</p>` : ''}
${featHtml}

<h2>Findings</h2>
${af.length ? af.map(card).join('') : '<p class="muted">No reviewed findings.</p>'}
${
  agent.fixed && agent.fixed.length
    ? `<h2>Fixed since the last run</h2><p class="small muted">Each was tried again on this head, not taken on the builder's word.</p><table><tr><th>Finding</th><th>How it was checked again</th></tr>${agent.fixed.map(x => `<tr><td><b>${esc(x.id)}</b> ${esc(x.title)}</td><td>${esc(x.how)}</td></tr>`).join('')}</table>`
    : ''
}

${liveHtml}

${wiringHtml}

<h2>Workflows</h2>
<table><tr><th>Check</th><th>Width</th><th>Result</th></tr>
${((e2e && e2e.results) || []).map(r => `<tr><td>Browser test <span class="mono">test:${esc(r.test)}</span> (${r.passed} steps)</td><td>all</td><td class="${r.ok ? 'ok' : 'bad'}">${r.ok ? 'Passed' : 'Failed: ' + esc(r.fails.join(' ').slice(0, 300))}</td></tr>`).join('')}
${((sql && sql.results) || []).map(r => `<tr><td>Database test <span class="mono">${esc(r.test)}</span></td><td>local</td><td class="${r.state === 'passed' ? 'ok' : 'bad'}">${r.state === 'passed' ? 'Passed' : r.state === 'failed' ? 'Failed: ' + esc(r.note) : 'Not run: ' + esc(r.note)}</td></tr>`).join('')}
${((flows && flows.results) || []).map(r => `<tr><td>${esc(r.name)}</td><td>${r.w}</td><td class="${r.ok ? 'ok' : 'bad'}">${r.ok ? 'Passed' : esc(r.why)}</td></tr>`).join('')}
${((accts && accts.steps) || []).map(r => `<tr><td>Two accounts: ${esc(r.name)}</td><td>local</td><td class="${r.ok ? 'ok' : 'bad'}">${r.ok ? 'Passed' : esc(r.error)}</td></tr>`).join('')}
</table>

${
  buttons
    ? `<h2>Every button pressed</h2><p class="small muted">${buttons.results.length} presses on ${new Set(buttons.results.map(r => r.screen)).size} screens. ${btnBad.length} raised an error or a browser dialog; ${btnQuiet.length} changed nothing on the screen (often fine: a tab already open, a copy to the clipboard).</p>
${btnBad.length ? `<table><tr><th>Screen</th><th>Button</th><th>Width</th><th>What happened</th></tr>${btnBad.map(r => `<tr><td>${esc(r.screen)}</td><td>${esc(r.label || r.act)} <span class="mono">${esc(r.act)}</span></td><td>${r.w}</td><td>${esc(r.status)}: ${esc(r.note || '')}</td></tr>`).join('')}</table>` : ''}
<details><summary>Buttons that changed nothing (${btnQuiet.length})</summary><table><tr><th>Screen</th><th>Button</th><th>Width</th></tr>${btnQuiet.map(r => `<tr><td>${esc(r.screen)}</td><td>${esc(r.label || '')} <span class="mono">${esc(r.act)}</span></td><td>${r.w}</td></tr>`).join('')}</table></details>`
    : ''
}

${
  walk
    ? `<h2>Measured layout issues</h2><p class="small muted">Found by the layout checks on every screen, width and theme, one line per kind of problem in one place. The reviewed findings above say which matter.</p>
<details><summary>${mList.length} lines</summary><table><tr><th></th><th>Problem</th><th>Where</th><th>Seen</th></tr>${mList
        .map(
          m =>
            `<tr><td>${pill(m.sev)}</td><td>${esc(m.msg)}${m.text ? `<div class="muted">"${esc(m.text)}"</div>` : ''}</td><td class="mono">${esc(m.sel)}</td><td>${m.n} times${m.shot ? ` · <a href="${esc(m.shot)}" target="_blank">picture</a>` : ''}<div class="muted">${esc([...m.seen].slice(0, 3).join('; '))}${m.seen.size > 3 ? ' and more' : ''}</div></td></tr>`,
        )
        .join('')}</table></details>
${notOpened.length ? `<p class="small">Screens that did not open on sample clients (most need a real account): ${esc([...new Set(notOpened.map(r => r.id))].join(', '))}.</p>` : ''}`
    : ''
}

${agent.notTested && agent.notTested.length ? `<h2>Not tested</h2><ul>${agent.notTested.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}

${
  walk
    ? `<h2>Every screen</h2>${gallery
        .map(
          w =>
            `<h3>${w} px, light</h3><div class="gal">${walk.results
              .filter(r => r.w === w && r.theme === 'light' && img(r.shot))
              .map(
                r =>
                  `<a href="${esc(r.shot)}" target="_blank"><img loading="lazy" src="${esc(r.shot)}" alt="${esc(r.name)}">${esc(r.name)}</a>`,
              )
              .join('')}</div>`,
        )
        .join('')}`
    : ''
}
</main></body></html>`;
fs.writeFileSync(path.join(out, 'report.html'), html);
console.log('Report: ' + path.join(out, 'report.html'));
