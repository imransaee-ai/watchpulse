// One-press status check for a list: fresh TMDB status, seasons and
// next-season dates for every title, then (with a Gemini key) the ending
// and a verdict. Each title remembers when it was checked.
import * as T from './tmdb.js';
import * as Gemini from './gemini.js';
import { S, ui, live, inScope, applyDetails, changed, render, toast, LISTS, fillImdb, notify } from './app.js';
import { esc, now, sleep } from './util.js';
import { openSheet, redrawIfOpen, isOpen, closeSheet } from './sheet.js';
import { saveState, lsGet, lsSet } from './store.js';

const st = { list: 'later', mode: 'tv', onlyOld: true, useAi: true, running: false, stop: false, done: 0, total: 0, phase: '', msg: '', aiErr: '', res: null };
const WEEK = 7 * 864e5;

export function openCheck(list) {
  if (!st.running) {
    Object.assign(st, { list: list || ui.tab, mode: ui.mode, msg: '', aiErr: '', res: null, useAi: Gemini.hasKey() });
    // Show the last saved result for this list until a new check runs.
    try { const last = JSON.parse(lsGet('wp.lastCheck', '{}') || '{}')[`${ui.mode}:${st.list}`]; if (last) Object.assign(st, { res: last.res, msg: last.msg, lastAt: last.at, lastAi: last.ai }); } catch { /* none */ }
  }
  openSheet(view);
}

// With "skip recent" on, a title is skipped only when both checks are fresh,
// so a re-run picks up titles Gemini failed on or never reached.
const fresh = (t) => t && now() - t <= WEEK;
const needsAi = (i) => st.useAi && Gemini.hasKey() && !fresh(i.ai?.at);
function targets() {
  return live(st.mode).filter((i) => i.list === st.list && inScope(i) && (i.tmdb || i.imdb)).filter((i) => !st.onlyOld || !fresh(i.checkedAt) || needsAi(i));
}

const sig = (it) => JSON.stringify([it.status, it.nextEp, it.seasonsN, (it.seasons || []).length, it.ending, it.ai?.verdict, it.ai?.next, it.imdbRating]);

async function run() {
  const items = targets();
  if (!items.length) { st.msg = 'Every title here was checked in the last 7 days. Untick the box above to check them again.'; redrawIfOpen('check'); return; }
  const res = { total: items.length, tmdbOk: 0, tmdbSkip: 0, tmdbFail: 0, aiOk: 0, aiFail: 0, aiSkip: 0, changed: 0, fails: [], aiStop: '' };
  Object.assign(st, { running: true, stop: false, done: 0, total: items.length, phase: 'Checking status and seasons on TMDB', msg: '', aiErr: '', res: null });
  redrawIfOpen('check');
  const before = new Map(items.map((it) => [it, sig(it)]));
  const queue = [...items];
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length && !st.stop) {
      const it = queue.shift();
      if (!it.tmdb) res.tmdbSkip++;
      else {
        try { applyDetails(it, await T.details(it.type, it.tmdb, true)); res.tmdbOk++; }
        catch (e) { res.tmdbFail++; res.fails.push([it.title, 'TMDB: ' + (e.message || 'could not load')]); }
      }
      try { await fillImdb(it); } catch { /* optional */ }
      it.checkedAt = now(); it.updatedAt = now();
      st.done++;
      if (st.done % 3 === 0) redrawIfOpen('check');
    }
  }));
  changed(true); await saveState(S);
  if (st.useAi && Gemini.hasKey() && !st.stop) {
    Object.assign(st, { done: 0, phase: 'Checking endings with Gemini' });
    redrawIfOpen('check');
    let netFails = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (st.stop) { res.aiSkip += items.length - i; break; }
      try {
        const r = await Gemini.check(it);
        it.ai = r;
        if (r.ending && (!it.ending || it.endingSrc === 'ai')) { it.ending = r.ending; it.endingSrc = 'ai'; }
        it.updatedAt = now(); res.aiOk++; netFails = 0;
        changed(true);
      } catch (e) {
        res.aiFail++; res.fails.push([it.title, 'Gemini: ' + (e.message || 'failed')]);
        netFails = e.code === 'net' ? netFails + 1 : 0;
        if (e.code === 'key' || e.code === 'limit' || netFails >= 3) { res.aiStop = e.message; res.aiSkip += items.length - i - 1; break; }
      }
      st.done++;
      redrawIfOpen('check');
      if (i < items.length - 1) await sleep(7000); // about 8 a minute, inside the free per-minute limit
    }
    await saveState(S);
  } else if (st.useAi && Gemini.hasKey()) res.aiSkip = items.length;
  for (const it of items) if (before.get(it) !== sig(it)) res.changed++;
  st.running = false; st.res = res;
  const aiPart = st.useAi && Gemini.hasKey() ? `, Gemini answered ${res.aiOk}${res.aiFail ? `, ${res.aiFail} failed` : ''}` : '';
  st.msg = `Checked ${res.total}: TMDB refreshed ${res.tmdbOk}${aiPart}. ${res.changed} with something new.`;
  st.lastAt = now(); st.lastAi = st.useAi && Gemini.hasKey();
  try { const all = JSON.parse(lsGet('wp.lastCheck', '{}') || '{}'); all[`${st.mode}:${st.list}`] = { res, msg: st.msg, at: st.lastAt, ai: st.lastAi }; lsSet('wp.lastCheck', JSON.stringify(all)); } catch { /* storage full */ }
  notify(`Check ${LISTS[st.list]?.label || 'list'}: ${st.msg}${res.aiStop ? ' Gemini stopped: ' + res.aiStop : ''}`, '', 'check');
  ui.table = true;
  render();
  if (!isOpen('check')) toast(st.msg + (res.fails.length ? ' Open Check all to see what failed.' : ''));
  else redrawIfOpen('check');
}

function resultHtml(r) {
  const ai = st.lastAi ?? (st.useAi && Gemini.hasKey());
  const rows = [
    ['Titles checked', r.total],
    ['Refreshed from TMDB', r.tmdbOk + (r.tmdbSkip ? ` (${r.tmdbSkip} not linked to TMDB yet)` : '')],
    ...(r.tmdbFail ? [['TMDB failed', r.tmdbFail]] : []),
    ...(ai ? [['Gemini answered', r.aiOk], ['Gemini failed', r.aiFail], ...(r.aiSkip ? [['Gemini not tried', r.aiSkip]] : [])] : [['Gemini', Gemini.hasKey() ? 'Turned off for this check' : 'No key added']]),
    ['Titles with something new', r.changed],
  ];
  const fails = r.fails.slice(0, 12).map(([t, m]) => `<li><b>${esc(t)}</b>: ${esc(m)}</li>`).join('');
  return `<div class="box"><p class="hint" style="margin-top:0"><b>Last check${st.lastAt ? ': ' + esc(new Date(st.lastAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : ''}</b></p><table class="kv">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(String(v))}</b></td></tr>`).join('')}</table>
    ${r.aiStop ? `<p class="status err">Gemini stopped: ${esc(r.aiStop)}</p>` : ''}
    ${fails ? `<p class="hint">What failed${r.fails.length > 12 ? ` (first 12 of ${r.fails.length})` : ''}:</p><ul class="fails">${fails}</ul>` : ''}
    <p class="hint">Where to see it: the table on this list shows Status, Next, Ending, Verdict and Checked for every title. On the cards, look for the red or green "End:" tag, the blue next-season tag and the "Verdict:" tag. Open a title to read Gemini's one-line summary.</p>
    <div class="row"><button class="btn primary" data-x="ckTable">Show the table</button></div></div>`;
}

const view = {
  id: 'check',
  title: () => `Check ${LISTS[st.list]?.label || 'list'}`,
  html() {
    const n = targets().length;
    const all = live(st.mode).filter((i) => i.list === st.list && inScope(i)).length;
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    return `<div class="set">
      <p>Refreshes every ${st.mode === 'tv' ? 'series' : 'movie'} in ${esc(LISTS[st.list]?.label || '')}${ui.me ? ' (your Me list)' : ''} in one go, then shows the results as a table.</p>
      <div class="box">
        <p><b>From TMDB, free:</b> completed, cancelled or ongoing, number of seasons, and the date of the next season or episode. IMDb ratings refresh too if your OMDb key is set.</p>
        <p><b>From Gemini${Gemini.hasKey() ? '' : ', needs your free key'}:</b> how it ends (satisfying, open, cliffhanger or rushed), renewal news, a verdict and one spoiler-free line. ${Gemini.hasKey() ? 'Free with your key; about 7 seconds a title.' : '<button class="linkbtn" data-x="toSettings">Add a Gemini key in Settings</button>'}</p>
      </div>
      <label class="toggle"><input type="checkbox" id="ckOld"${st.onlyOld ? ' checked' : ''}${st.running ? ' disabled' : ''}> Skip titles already checked in the last 7 days (titles Gemini missed are still checked)</label>
      ${Gemini.hasKey() ? `<label class="toggle"><input type="checkbox" id="ckAi"${st.useAi ? ' checked' : ''}${st.running ? ' disabled' : ''}> Also check endings with Gemini</label>` : ''}
      <div class="row">${st.running ? '<button class="btn" data-x="ckStop">Stop</button>' : `<button class="btn primary" data-x="ckGo"${n ? '' : ' disabled'}>Check ${n} of ${all} ${n === 1 ? 'title' : 'titles'}</button>`}</div>
      ${st.running ? `<div class="progress"><i style="width:${pct}%"></i></div><p class="hint">${esc(st.phase)}: ${st.done} of ${st.total}. You can close this and keep browsing.</p>` : ''}
      ${st.msg ? `<p class="status ${st.res && (st.res.aiFail || st.res.tmdbFail) ? 'err' : 'ok'}">${esc(st.msg)}</p>` : ''}
      ${st.res && !st.running ? resultHtml(st.res) : ''}
    </div>`;
  },
  onClick(e, x) {
    if (!x) return;
    if (x.dataset.x === 'ckGo') { st.res = null; st.msg = ''; run(); }
    else if (x.dataset.x === 'ckTable') { ui.table = true; closeSheet(); render(); }
    else if (x.dataset.x === 'ckStop') { st.stop = true; st.phase = 'Stopping'; redrawIfOpen('check'); }
    else if (x.dataset.x === 'toSettings') import('./settings.js').then((m) => m.openSettings('gemini'));
  },
  onChange(e) {
    if (e.target.id === 'ckOld') { st.onlyOld = e.target.checked; redrawIfOpen('check'); }
    else if (e.target.id === 'ckAi') { st.useAi = e.target.checked; redrawIfOpen('check'); }
  },
};
