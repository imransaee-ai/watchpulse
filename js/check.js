// One-press status check for a list: fresh TMDB status, seasons and
// next-season dates for every title, then (with a Gemini key) the ending
// and a verdict. Each title remembers when it was checked.
import * as T from './tmdb.js';
import * as Gemini from './gemini.js';
import { S, ui, live, inScope, applyDetails, changed, render, toast, LISTS, fillImdb } from './app.js';
import { esc, now, sleep } from './util.js';
import { openSheet, redrawIfOpen, isOpen, closeSheet } from './sheet.js';
import { saveState } from './store.js';

const st = { list: 'later', mode: 'tv', onlyOld: true, useAi: true, running: false, stop: false, done: 0, total: 0, phase: '', msg: '', aiErr: '' };
const WEEK = 7 * 864e5;

export function openCheck() {
  Object.assign(st, { list: ui.tab, mode: ui.mode, msg: '', aiErr: '', useAi: Gemini.hasKey() });
  openSheet(view);
}

function targets() {
  return live(st.mode).filter((i) => i.list === st.list && inScope(i) && (i.tmdb || i.imdb)).filter((i) => !st.onlyOld || !i.checkedAt || now() - i.checkedAt > WEEK);
}

async function run() {
  const items = targets();
  if (!items.length) { st.msg = 'Every title here was checked in the last 7 days.'; redrawIfOpen('check'); return; }
  Object.assign(st, { running: true, stop: false, done: 0, total: items.length, phase: 'Checking status and seasons', msg: '', aiErr: '' });
  redrawIfOpen('check');
  const queue = [...items];
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length && !st.stop) {
      const it = queue.shift();
      try { if (it.tmdb) applyDetails(it, await T.details(it.type, it.tmdb, true)); await fillImdb(it); } catch { /* skip */ }
      it.checkedAt = now(); it.updatedAt = now();
      st.done++;
      if (st.done % 3 === 0) redrawIfOpen('check');
    }
  }));
  changed(true); await saveState(S);
  let aiDone = 0;
  if (st.useAi && Gemini.hasKey() && !st.stop) {
    Object.assign(st, { done: 0, phase: 'Checking endings with Gemini' });
    redrawIfOpen('check');
    for (const it of items) {
      if (st.stop) break;
      try {
        const r = await Gemini.check(it);
        if (r) {
          it.ai = r;
          if (r.ending && (!it.ending || it.endingSrc === 'ai')) { it.ending = r.ending; it.endingSrc = 'ai'; }
          it.updatedAt = now(); aiDone++;
          changed(true);
        }
      } catch (e) {
        st.aiErr = e.message;
        if (e.code === 'key' || e.code === 'limit') break;
      }
      st.done++;
      redrawIfOpen('check');
      await sleep(4500); // stays inside the free plan's per-minute limit
    }
    await saveState(S);
  }
  st.running = false;
  st.msg = `Checked ${items.length} ${items.length === 1 ? 'title' : 'titles'}${aiDone ? `, ${aiDone} with an ending check` : ''}.`;
  ui.table = true;
  if (isOpen('check')) closeSheet();
  render();
  toast(st.msg);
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
        <p><b>From Gemini${Gemini.hasKey() ? '' : ', needs your free key'}:</b> how it ends (satisfying, open, cliffhanger or rushed), renewal news, a verdict and one spoiler-free line. ${Gemini.hasKey() ? 'This takes about 5 seconds a title.' : '<button class="linkbtn" data-x="toSettings">Add a Gemini key in Settings</button>'}</p>
      </div>
      <label class="toggle"><input type="checkbox" id="ckOld"${st.onlyOld ? ' checked' : ''}${st.running ? ' disabled' : ''}> Skip titles checked in the last 7 days</label>
      ${Gemini.hasKey() ? `<label class="toggle"><input type="checkbox" id="ckAi"${st.useAi ? ' checked' : ''}${st.running ? ' disabled' : ''}> Also check endings with Gemini</label>` : ''}
      <div class="row">${st.running ? '<button class="btn" data-x="ckStop">Stop</button>' : `<button class="btn primary" data-x="ckGo"${n ? '' : ' disabled'}>Check ${n} of ${all} ${n === 1 ? 'title' : 'titles'}</button>`}</div>
      ${st.running ? `<div class="progress"><i style="width:${pct}%"></i></div><p class="hint">${esc(st.phase)}: ${st.done} of ${st.total}. You can close this and keep browsing.</p>` : ''}
      ${st.aiErr ? `<p class="status err">${esc(st.aiErr)}</p>` : ''}
      ${st.msg ? `<p class="status ok">${esc(st.msg)}</p>` : ''}
    </div>`;
  },
  onClick(e, x) {
    if (!x) return;
    if (x.dataset.x === 'ckGo') run();
    else if (x.dataset.x === 'ckStop') { st.stop = true; st.phase = 'Stopping'; redrawIfOpen('check'); }
    else if (x.dataset.x === 'toSettings') import('./settings.js').then((m) => m.openSettings('gemini'));
  },
  onChange(e) {
    if (e.target.id === 'ckOld') { st.onlyOld = e.target.checked; redrawIfOpen('check'); }
    else if (e.target.id === 'ckAi') st.useAi = e.target.checked;
  },
};
