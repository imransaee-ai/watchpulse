// Settings: TMDB key, services, sync, imports, playlist, backups.
import * as T from './tmdb.js';
import * as Sync from './sync.js';
import * as Omdb from './omdb.js';
import * as Gemini from './gemini.js';
import { S, live, render, changed, savePrefs, toast, rekey, fromTmdb, ensureServices, syncNow, syncState, loadIptv, LISTS, VERSION } from './app.js';
import { lsGet, lsSet, kvSet, compactState, mergeInto, listSnapshots, getSnapshot, saveState } from './store.js';
import { esc, now, localDate } from './util.js';
import { parseImdbCSV, parseBulkList, parseIptv, parseNetflix } from './importers.js';
import { openSheet, redrawIfOpen } from './sheet.js';

const st = { geminiMsg: '', omdbMsg: '', bkMsg: '', tmdb: '', tmdbMsg: '', gh: '', ghMsg: '', imp: '', impKind: 'auto', impPrev: null, impMsg: '', bulk: '', bulkTarget: 'headings', bulkType: 'auto', rows: null, bulkMsg: '', iptv: '', iptvMsg: '', restore: '', restoreMsg: '', prog: null, provs: null, snaps: [], confirm: '' };
const REGIONS = [['SA', 'Saudi Arabia'], ['AE', 'United Arab Emirates'], ['KW', 'Kuwait'], ['QA', 'Qatar'], ['BH', 'Bahrain'], ['EG', 'Egypt'], ['IN', 'India'], ['GB', 'United Kingdom'], ['US', 'United States']];
const NAV = [['tmdb', 'TMDB key'], ['omdb', 'IMDb ratings'], ['gemini', 'Ending check'], ['explore', 'Services'], ['sync', 'Sync'], ['import', 'IMDb import'], ['netflix', 'Netflix history'], ['bulk', 'Paste a list'], ['iptv', 'IPTV'], ['backup', 'Backup']];

export async function openSettings(sec) {
  openSheet(view);
  if (sec) setTimeout(() => document.getElementById('set-' + sec)?.scrollIntoView({ block: 'start' }), 50);
  st.snaps = await listSnapshots();
  if (T.hasKey() && !st.provs) loadProviders(); else redraw();
}
const redraw = () => redrawIfOpen('settings');

async function loadProviders() {
  try {
    const [a, b] = await Promise.all([T.providerList('tv', S.prefs.region), T.providerList('movie', S.prefs.region)]);
    const m = new Map();
    for (const p of [...(a.results || []), ...(b.results || [])]) if (!m.has(p.provider_id)) m.set(p.provider_id, { id: p.provider_id, name: p.provider_name, logo: p.logo_path, pr: p.display_priorities?.[S.prefs.region] ?? p.display_priority ?? 99 });
    st.provs = [...m.values()].sort((x, y) => x.pr - y.pr).slice(0, 40);
  } catch (e) { st.provs = []; }
  redraw();
}

const ago = (t) => { if (!t) return 'never'; const m = Math.round((now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString('en-GB'); };
const msg = (m) => (m ? `<p class="status ${m.startsWith('!') ? 'err' : 'ok'}">${esc(m.replace(/^!/, ''))}</p>` : '');
const prog = () => (st.prog ? `<div class="progress" aria-label="Progress"><i style="width:${Math.round((st.prog.done / Math.max(1, st.prog.total)) * 100)}%"></i></div><p class="hint">${esc(st.prog.label)} ${st.prog.done} of ${st.prog.total}</p>` : '');

const view = {
  id: 'settings',
  title: () => 'Settings and imports',
  html() {
    const sy = syncState();
    const p = S.prefs;
    const counts = live().filter((i) => i.list !== 'explore');
    const unresolved = live().filter((i) => i.imdb && !i.tmdb).length;
    return `<div class="set">
      <div class="secnav chips scroll">${NAV.map(([id, l]) => `<button class="chip" data-x="jump" data-to="${id}">${l}</button>`).join('')}</div>

      <h2 id="set-tmdb">TMDB key</h2>
      <p>Explore, posters, search, seasons and streaming availability come from TMDB. The key is kept only on this device and sent only to TMDB.</p>
      <ol><li>Sign in at <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">themoviedb.org, Settings, API</a>.</li><li>Copy the API Read Access Token (the long one) or the API Key.</li><li>Paste it here and press Save.</li></ol>
      <div class="row"><input class="field" style="flex:1 1 220px" id="tmdbKey" type="password" autocomplete="off" placeholder="${T.hasKey() ? 'Key saved on this device' : 'Paste your TMDB key'}" aria-label="TMDB key"><button class="btn primary" data-x="tmdbSave">Save</button>${T.hasKey() ? '<button class="btn" data-x="tmdbRemove">Remove</button>' : ''}</div>
      ${msg(st.tmdbMsg)}

      <h2 id="set-omdb">IMDb ratings</h2>
      <p>TMDB has its own ratings, so titles that did not come from your IMDb export show a TMDB score. With a free OMDb key, every card shows the real IMDb rating instead. The key stays on this device and is sent only to OMDb. The free key allows 1,000 lookups a day, and each rating is kept for two weeks.</p>
      <ol><li>Open <a href="https://www.omdbapi.com/apikey.aspx" target="_blank" rel="noopener">omdbapi.com, API Key</a>, choose FREE, and enter your email.</li><li>Open the activation link in the email OMDb sends you. The key is in the same email.</li><li>Paste the key here and press Save.</li></ol>
      <div class="row"><input class="field" style="flex:1 1 220px" id="omdbKey" type="password" autocomplete="off" placeholder="${lsGet('wp.omdbKey') ? 'Key saved on this device' : 'Paste your OMDb key'}" aria-label="OMDb key"><button class="btn primary" data-x="omdbSave">Save</button>${lsGet('wp.omdbKey') ? '<button class="btn" data-x="omdbRemove">Remove</button>' : ''}</div>
      ${msg(st.omdbMsg)}

      <h2 id="set-gemini">Ending check with Gemini</h2>
      <p>Check all, on any list, can also ask Google's Gemini how each title ends (satisfying, open, cliffhanger or rushed), what's known about the next season, and for a verdict. It needs your own free Gemini key, which stays on this device and is sent only to Google.</p>
      <ol><li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio, API keys</a> and sign in with your Google account.</li><li>Press Create API key and copy it.</li><li>Paste it here and press Save.</li></ol>
      <div class="row"><input class="field" style="flex:1 1 220px" id="geminiKey" type="password" autocomplete="off" placeholder="${lsGet('wp.geminiKey') ? 'Key saved on this device' : 'Paste your Gemini key'}" aria-label="Gemini key"><button class="btn primary" data-x="geminiSave">Save</button>${lsGet('wp.geminiKey') ? '<button class="btn" data-x="geminiRemove">Remove</button>' : ''}</div>
      <p class="hint">This uses Google's free tier at no cost. The app picks the Flash-Lite model, which has Google's largest free daily allowance. Gemini answers from what it knows, and TMDB still supplies the latest season dates.</p>
      <label class="toggle"><input type="checkbox" id="geminiSearch"${lsGet('wp.geminiSearch') === '1' ? ' checked' : ''}> Also search Google for fresher news (not free: needs billing turned on in Google AI Studio)</label>
      <label class="lbl" for="geminiModel">Model (leave empty; the app picks a free one)</label>
      <input class="field" id="geminiModel" value="${esc(lsGet('wp.geminiModel', '') || '')}" placeholder="Automatic (${Gemini.DEFAULT_MODEL})" autocomplete="off">
      ${msg(st.geminiMsg)}
      ${lsGet('wp.geminiKey') ? `<div class="row"><button class="btn" data-x="geminiDiag"${st.diagRunning ? ' disabled' : ''}>${st.diagRunning ? 'Testing…' : 'Test Gemini step by step'}</button></div>` : ''}
      ${st.diag?.length ? `<div class="box diag">${st.diag.map((l) => `<p class="${l.startsWith('Failed') ? 'err' : ''}">${esc(l)}</p>`).join('')}</div>` : ''}

      <h2 id="set-explore">Services and Explore</h2>
      <label class="lbl" for="region">Country for streaming availability</label>
      <select class="field" id="region">${REGIONS.map(([c, n]) => `<option value="${c}"${p.region === c ? ' selected' : ''}>${n}</option>`).join('')}</select>
      <label class="lbl">Your streaming services</label>
      ${!T.hasKey() ? '<p>Add your TMDB key to choose services.</p>' : !st.provs ? '<p>Loading services…</p>' : `<div class="svcs">${st.provs.map((s) => `<button class="svc" data-x="svc" data-id="${s.id}" aria-pressed="${p.services.includes(s.id)}"><img src="${esc(T.poster(s.logo, 'w92'))}" alt="" loading="lazy">${esc(s.name)}</button>`).join('')}</div>`}
      <label class="toggle"><input type="checkbox" id="onlyMine"${p.onlyMyServices ? ' checked' : ''}> Explore shows only titles on my services</label>
      <label class="lbl" for="minRating">Lowest TMDB rating in Explore</label>
      <select class="field" id="minRating">${[6.5, 6.8, 7, 7.2, 7.5, 7.8, 8].map((r) => `<option value="${r}"${Number(p.minRating) === r ? ' selected' : ''}>${r.toFixed(1)}</option>`).join('')}</select>
      <p>TMDB ratings run a little lower than IMDb's, so 7.0 here is close to IMDb 7.5.</p>
      <label class="toggle"><input type="checkbox" id="posters"${p.showPosters !== false ? ' checked' : ''}> Show posters (turn off to save mobile data)</label>

      <h2 id="set-sync">Sync between your phone and laptop</h2>
      <p>Your lists sync through one secret file in your own GitHub account. The token is kept only on each device and sent only to GitHub.</p>
      ${sy.on ? `<div class="box"><p class="status ${sy.err ? 'err' : 'ok'}">${sy.err ? esc(sy.err) : 'Sync is on. Last synced ' + ago(sy.at) + '.'}</p><div class="row"><button class="btn primary" data-x="syncNow">Sync now</button><button class="btn" data-x="syncOff">Turn off on this device</button></div></div>` : `
      <ol><li>Open <a href="https://github.com/settings/tokens/new?scopes=gist&description=WatchPulse%20sync" target="_blank" rel="noopener">GitHub's new token page</a> while signed in.</li><li>Only the "gist" box should be ticked. Pick an expiry: "No expiration" keeps sync running until you delete the token.</li><li>Press Generate token, copy it, paste it here and press Connect.</li><li>Do the same on your other device with the same token.</li></ol>
      <div class="row"><input class="field" style="flex:1 1 220px" id="ghTok" type="password" autocomplete="off" placeholder="Paste your GitHub token" aria-label="GitHub token"><button class="btn primary" data-x="syncOn">Connect</button></div>`}
      ${msg(st.ghMsg)}

      <h2 id="set-import">Import from IMDb</h2>
      <p>On IMDb, open Your Ratings or Your Watchlist, choose Export, and pick the CSV file here. Ratings go to Watched and the watchlist to Watch Later. If a title is in both, Watched wins.</p>
      <div class="box">
        <label class="lbl" for="impFile">Choose the CSV file</label>
        <input class="field" id="impFile" type="file">
        <label class="lbl" for="impText">Or paste the file's text</label>
        <textarea class="field" id="impText" placeholder="Const,Your Rating,Date Rated,Title,…">${esc(st.imp)}</textarea>
        <label class="lbl" for="impKind">This file is</label>
        <select class="field" id="impKind">${[['auto', 'Work it out from the file'], ['watched', 'My ratings: Watched'], ['later', 'My watchlist: Watch Later']].map(([v, l]) => `<option value="${v}"${st.impKind === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <div class="row"><button class="btn" data-x="impCheck">Check file</button>${st.impPrev ? `<button class="btn primary" data-x="impGo">Import ${st.impPrev.records.length} titles</button>` : ''}</div>
        ${st.impPrev ? `<p class="hint">${esc(st.impPrev.summary)}</p>` : ''}
        ${msg(st.impMsg)}${st.prog?.kind === 'imp' ? prog() : ''}
        ${unresolved ? `<p class="hint">${unresolved} imported titles are not linked to TMDB yet.</p><div class="row"><button class="btn small" data-x="resolve"${T.hasKey() ? '' : ' disabled'}>Link them now</button></div>` : ''}
      </div>

      <h2 id="set-netflix">Netflix viewing history</h2>
      <p>Netflix lets you download everything you've watched as a file. It's only on the Netflix website, which works in your phone's browser.</p>
      <ol><li>Open <a href="https://www.netflix.com/account" target="_blank" rel="noopener">netflix.com/account</a> and sign in.</li><li>Open Profiles, pick your profile, then Watch history (Viewing activity).</li><li>Press Show more until the list ends, then Download all. The file is called NetflixViewingHistory.csv.</li><li>Choose that file below.</li></ol>
      <div class="box">
        <input class="field" type="file" id="nfFile" accept=".csv,text/csv" aria-label="Netflix viewing history file"${T.hasKey() ? '' : ' disabled'}>
        <p class="hint">Series go to Watched with the seasons you watched ticked; movies go to Watched. Titles already in your lists keep their list and only gain the seasons you watched. You can skip any title before adding.</p>
        ${T.hasKey() ? '' : '<p class="hint">Matching titles needs your TMDB key.</p>'}
        ${st.prog?.kind === 'netflix' ? prog() : ''}
        ${st.rows && st.rowsKind === 'netflix' ? reviewHtml() : ''}
        ${msg(st.nfMsg)}
      </div>

      <h2 id="set-bulk">Paste a list</h2>
      <p>Paste titles from an article or your own notes, one per line. Numbers and bullets are ignored. Headings such as "## Watched" or "Watch Later:" send the titles under them to that list, and text after a dash becomes a note.</p>
      <div class="box">
        <textarea class="field" id="bulkText" placeholder="## Watched&#10;Dark (2017)&#10;## Watch Later&#10;Signal (2016) — watch later">${esc(st.bulk)}</textarea>
        <div class="row">
          <select class="field" id="bulkTarget" aria-label="Add to">${[['headings', 'Use headings, else Explore'], ['explore', 'Explore'], ['next', 'Watch Next'], ['later', 'Watch Later'], ['metime', 'Watch Later, tagged Me'], ['watched', 'Watched'], ['archived', 'Archive'], ['pass', 'Not for me'], ['discussed', 'Discussed before']].map(([v, l]) => `<option value="${v}"${st.bulkTarget === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <select class="field" id="bulkType" aria-label="Type">${[['auto', 'Series or movies'], ['tv', 'Series only'], ['movie', 'Movies only']].map(([v, l]) => `<option value="${v}"${st.bulkType === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <button class="btn" data-x="bulkFind"${T.hasKey() ? '' : ' disabled'}>Find matches</button>
        </div>
        ${T.hasKey() ? '' : '<p class="hint">Matching titles needs your TMDB key.</p>'}
        ${st.prog?.kind === 'bulk' ? prog() : ''}
        ${st.rows && st.rowsKind !== 'netflix' ? reviewHtml() : ''}
        ${msg(st.bulkMsg)}
      </div>

      <h2 id="set-iptv">IPTV playlist</h2>
      <p>WatchPulse marks titles that are in your playlist. The file is read on this device only: links, user names and passwords are dropped while reading, only title names are kept, and nothing is sent anywhere or synced.</p>
      <div class="box">
        <label class="lbl" for="iptvFile">Choose an .m3u, .m3u8, .txt or .csv file</label>
        <input class="field" id="iptvFile" type="file">
        <label class="lbl" for="iptvText">Or paste titles, one per line</label>
        <textarea class="field" id="iptvText">${esc(st.iptv)}</textarea>
        <div class="row"><button class="btn primary" data-x="iptvGo">Read playlist</button><button class="btn" data-x="iptvClear">Clear playlist</button></div>
        ${msg(st.iptvMsg)}
      </div>

      <h2 id="set-backup">Backup and restore</h2>
      <p>WatchPulse saves on this device as you go and keeps one copy a day for the last seven days. A backup file is a second safety net: <b>Download backup</b> saves a file to your Downloads folder, and <b>Copy backup</b> puts the same text on your clipboard to paste into a note.</p>
      <div class="row"><button class="btn primary" data-x="dlBk">Download backup</button><button class="btn" data-x="copyBk">Copy backup</button></div>
      <p class="status ${lsGet('wp.backupAt') ? 'ok' : ''}">${lsGet('wp.backupAt') ? 'Last backup: ' + esc(new Date(Number(lsGet('wp.backupAt'))).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })) : 'No backup file made on this device yet.'}</p>
      ${msg(st.bkMsg)}
      <label class="lbl" for="restoreText">Restore: choose a backup file, or paste its text and press Restore</label>
      <input class="field" id="restoreFile" type="file">
      <textarea class="field" id="restoreText" style="margin-top:8px">${esc(st.restore)}</textarea>
      <div class="row"><button class="btn" data-x="restore">Restore from pasted backup</button></div><p class="hint">Restoring adds the backup to your lists. For each title, the newer change wins, and nothing else is removed.</p>
      ${msg(st.restoreMsg)}
      ${st.snaps.length ? `<label class="lbl">Daily copies on this device</label><div class="row">${st.snaps.map((k) => `<button class="btn small" data-x="snap" data-k="${esc(k)}">${st.confirm === k ? 'Press again to go back to ' : ''}${esc(k.slice(5))}</button>`).join('')}</div><p class="hint">Going back replaces your lists with that day's copy. Today's lists are kept as a backup first.</p>` : ''}

      <p class="foot">WatchPulse ${VERSION} · ${counts.length} titles in your lists. ${window.__wpInstall ? '<button class="linkbtn" data-x="install">Install as an app</button> · ' : ''}This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability is provided by JustWatch through TMDB.</p>
    </div>`;
  },
  onClick(e, x) { if (x) act(x.dataset.x, x); },
  onChange(e) {
    const t = e.target, p = S.prefs;
    if (t.id === 'region') { p.region = t.value; p.servicesInit = false; p.services = []; st.provs = null; savePrefs(); ensureServices().then(loadProviders); clearExplore(); }
    else if (t.id === 'onlyMine') { p.onlyMyServices = t.checked; savePrefs(); clearExplore(); }
    else if (t.id === 'minRating') { p.minRating = Number(t.value); savePrefs(); clearExplore(); }
    else if (t.id === 'geminiModel') { lsSet('wp.geminiModel', t.value.trim() || null); }
    else if (t.id === 'geminiSearch') { lsSet('wp.geminiSearch', t.checked ? '1' : null); }
    else if (t.id === 'posters') { p.showPosters = t.checked; savePrefs(); }
    else if (t.id === 'impKind') st.impKind = t.value;
    else if (t.id === 'bulkTarget') st.bulkTarget = t.value;
    else if (t.id === 'bulkType') st.bulkType = t.value;
    else if (t.id === 'impFile' || t.id === 'iptvFile' || t.id === 'restoreFile' || t.id === 'nfFile') readFile(t);
  },
  onInput(e) {
    const t = e.target;
    if (t.id === 'impText') { st.imp = t.value; st.impPrev = null; }
    else if (t.id === 'bulkText') st.bulk = t.value;
    else if (t.id === 'iptvText') st.iptv = t.value;
    else if (t.id === 'restoreText') st.restore = t.value;
  },
};

function clearExplore() { for (const it of live()) if (it.list === 'explore' && !it.staged && !it.discussed && !it.note && !it.audio && !it.ending && !it.metime && !(it.seen && Object.keys(it.seen).length)) delete S.items[it.key]; lsSet('wp.cursor', JSON.stringify({ __kw: (JSON.parse(lsGet('wp.cursor', '{}')) || {}).__kw })); changed(false); }

function readFile(input) {
  const f = input.files?.[0];
  if (!f) return;
  if (f.size > 60 * 1024 * 1024) { toast('That file is too large.'); return; }
  const r = new FileReader();
  r.onload = () => {
    const text = String(r.result || '');
    if (input.id === 'impFile') { st.imp = text; st.impPrev = null; checkImport(); }
    else if (input.id === 'iptvFile') { readIptv(text, f.name); }
    else if (input.id === 'nfFile') { netflixFind(text); }
    else { st.restore = text.length > 200000 ? '' : text; st.restoreText = text; restore(text); }
  };
  r.onerror = () => toast('Could not read that file.');
  r.readAsText(f);
}

// ---------- IMDb ----------
function checkImport() {
  st.impMsg = '';
  const r = parseImdbCSV(st.imp);
  if (r.error) { st.impPrev = null; st.impMsg = '!' + r.error; redraw(); return; }
  const kind = st.impKind === 'auto' ? r.guess : st.impKind;
  const byImdb = imdbIndex();
  const tv = r.records.filter((x) => x.type === 'tv').length;
  const dup = r.records.filter((x) => byImdb.has(x.imdb)).length;
  st.impPrev = { ...r, kind, summary: `Found ${r.records.length} titles: ${tv} series and ${r.records.length - tv} movies, going to ${LISTS[kind].label}. ${r.skipped ? r.skipped + ' episodes or other types skipped. ' : ''}${dup ? dup + ' are already in your lists and will be updated.' : ''}` };
  redraw();
}

function imdbIndex() { const m = new Map(); for (const it of live()) if (it.imdb) m.set(it.imdb, it); return m; }
const RANK = { watched: 6, watching: 5, next: 4, later: 3, archived: 2, pass: 2, explore: 1 };

async function doImport() {
  const pv = st.impPrev;
  if (!pv) return;
  const byImdb = imdbIndex();
  let added = 0, updated = 0;
  for (const r of pv.records) {
    const ex = byImdb.get(r.imdb);
    if (ex) {
      if (pv.kind === 'watched' ? ex.list !== 'watched' : (RANK[ex.list] || 0) < RANK.later) { ex.list = pv.kind; ex.listAt = now(); }
      ex.imdbRating = r.imdbRating ?? ex.imdbRating; ex.myRating = r.myRating ?? ex.myRating; if (r.imdbRating != null) ex.imdbAt = now();
      ex.updatedAt = now(); updated++;
    } else {
      S.items[r.imdb] = { key: r.imdb, type: r.type, imdb: r.imdb, title: r.title, originalTitle: r.originalTitle !== r.title ? r.originalTitle : undefined, year: r.year, imdbRating: r.imdbRating, myRating: r.myRating, imdbAt: r.imdbRating != null ? now() : undefined, runtime: r.runtime, tags: r.tags, list: pv.kind, source: 'imdb', addedAt: now(), listAt: Date.parse(r.date) || now(), updatedAt: now() };
      added++;
    }
  }
  changed(true); await saveState(S);
  st.impPrev = null; st.imp = '';
  st.impMsg = `Imported: ${added} added, ${updated} updated.`;
  redraw(); render();
  if (T.hasKey()) resolveAll();
}

// Links IMDb-only titles to TMDB for posters, seasons and availability.
async function resolveAll() {
  const todo = live().filter((i) => i.imdb && !i.tmdb && !i.noTmdb);
  if (!todo.length || st.prog) return;
  st.prog = { kind: 'imp', label: 'Linking to TMDB:', done: 0, total: todo.length };
  redraw();
  let miss = 0;
  const work = async (it) => {
    try {
      const r = await T.findImdb(it.imdb);
      const tvHit = r.tv_results?.[0], mvHit = r.movie_results?.[0];
      const hit = it.type === 'tv' ? tvHit || mvHit : mvHit || tvHit;
      if (!hit) { it.noTmdb = true; miss++; }
      else {
        const type = hit === tvHit ? 'tv' : 'movie';
        const f = fromTmdb(hit, type);
        rekey(it, f.key, { type, tmdb: hit.id, poster: f.poster, backdrop: f.backdrop, genres: f.genres, tags: f.tags.length ? f.tags : it.tags, tmdbRating: f.tmdbRating, overview: f.overview, lang: f.lang });
      }
    } catch (e) { if (e.status === 401) throw e; miss++; }
    st.prog.done++;
    if (st.prog.done % 10 === 0) { redraw(); }
  };
  try {
    const queue = [...todo];
    await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await work(queue.shift()); }));
    st.impMsg = `Linked ${todo.length - miss} titles to TMDB.${miss ? ` ${miss} could not be found there.` : ''}`;
  } catch (e) { st.impMsg = '!' + e.message; }
  st.prog = null;
  changed(true); await saveState(S);
  redraw(); render();
}

// ---------- pasted list ----------
function reviewHtml() {
  const use = st.rows.filter((r) => r.use && r.pick).length;
  return `<div class="review">${st.rows.map((r, i) => {
    const m = r.pick;
    const where = r.existing ? ` · already in ${LISTS[r.existing.list]?.label || 'your lists'}` : '';
    return `<div class="rv${r.use && m ? '' : ' skip'}">${m && m.poster ? `<img src="${esc(T.poster(m.poster, 'w92'))}" alt="" loading="lazy">` : '<span class="ph2"></span>'}<div><b>${esc(m ? m.title : r.line.title)}</b><small>${m ? `${m.year || ''} · ${m.type === 'tv' ? 'Series' : 'Movie'}${m.tmdbRating ? ' · ★ ' + m.tmdbRating.toFixed(1) : ''} · ${esc(targetLabel(r.line.list))}${where}` : 'No match found'}</small><small>From: ${esc(r.line.title)}${r.line.seasons?.length ? ' · seasons ' + r.line.seasons.join(', ') : ''}${r.line.year ? ' (' + r.line.year + ')' : ''}${r.line.note ? ' · note: ' + esc(r.line.note) : ''}</small></div><div style="display:flex;flex-direction:column;gap:4px">${m ? `<button class="btn small" data-x="rvUse" data-i="${i}">${r.use ? 'Skip' : 'Use'}</button>` : ''}${r.alts.length > 1 ? `<button class="btn small" data-x="rvAlt" data-i="${i}">Other match</button>` : ''}</div></div>`;
  }).join('')}</div><div class="row"><button class="btn primary" data-x="bulkAdd"${use ? '' : ' disabled'}>Add ${use} titles</button><button class="btn" data-x="bulkCancel">Cancel</button></div>`;
}
const targetLabel = (l) => (l === 'discussed' ? 'Discussed before' : LISTS[l]?.label || l);

async function netflixFind(text) {
  const lines = parseNetflix(text);
  if (!lines.length) { st.nfMsg = '!No titles found. Choose the NetflixViewingHistory.csv file that Netflix gives you.'; redraw(); return; }
  if (lines.length > 1500) { st.nfMsg = '!That file has more than 1,500 titles. Ask me to raise the limit.'; redraw(); return; }
  st.nfMsg = '';
  await findRows(lines, 'netflix');
  if (st.rows) { const nm = lines.filter((l) => l.kind === 'movie').length; st.nfMsg = `Found ${lines.filter((l) => l.kind === 'tv').length} series and ${nm} ${nm === 1 ? 'movie' : 'movies'} in your history. Check the matches, then press Add.`; }
  redraw();
}

async function bulkFind() {
  const fallback = st.bulkTarget === 'headings' ? 'explore' : st.bulkTarget;
  let lines = parseBulkList(st.bulk, fallback);
  if (st.bulkTarget !== 'headings') lines = lines.map((l) => ({ ...l, list: st.bulkTarget }));
  if (!lines.length) { st.bulkMsg = '!No titles found in the text.'; redraw(); return; }
  if (lines.length > 400) { st.bulkMsg = '!Paste at most 400 titles at a time.'; redraw(); return; }
  st.bulkMsg = '';
  await findRows(lines, 'bulk');
}

async function findRows(lines, kind) {
  st.rows = null; st.rowsKind = kind;
  st.prog = { kind, label: 'Matching:', done: 0, total: lines.length };
  redraw();
  const byImdb = imdbIndex();
  const rows = new Array(lines.length);
  const queue = lines.map((l, i) => [l, i]);
  const work = async ([line, i]) => {
    let alts = [];
    try {
      const types = line.kind ? [line.kind] : st.bulkType === 'auto' ? (line.season ? ['tv'] : ['tv', 'movie']) : [st.bulkType];
      for (const ty of types) {
        const r = await T.search(ty, line.title);
        alts.push(...(r.results || []).slice(0, 5).map((x) => ({ ...fromTmdb(x, ty), pop: x.popularity || 0, votes: x.vote_count || 0 })));
      }
      const nt = line.title.toLowerCase();
      const score = (a) => (line.year && a.year ? (Math.abs(a.year - line.year) <= 1 ? 1000 : -200) : 0) + (a.title.toLowerCase() === nt ? 300 : 0) + Math.log10(1 + a.votes) * 40 + (a.type === 'tv' ? 15 : 0);
      alts.sort((a, b) => score(b) - score(a));
    } catch (e) { if (e.status === 401) { st[kind === 'netflix' ? 'nfMsg' : 'bulkMsg'] = '!' + e.message; } }
    const pick = alts[0] || null;
    const existing = pick ? (S.items[pick.key] && !S.items[pick.key].deleted && S.items[pick.key].list !== 'explore' ? S.items[pick.key] : null) : null;
    rows[i] = { line, alts, alt: 0, pick, use: !!pick && (!existing || (kind === 'netflix' && !!line.seasons?.length)), existing };
    st.prog.done++;
    if (st.prog.done % 8 === 0) redraw();
  };
  await Promise.all(Array.from({ length: 5 }, async () => { while (queue.length) await work(queue.shift()); }));
  void byImdb;
  st.rows = rows; st.prog = null;
  redraw();
}

function bulkAdd() {
  let added = 0, moved = 0;
  for (const r of st.rows) {
    if (!r.use || !r.pick) continue;
    const target = r.line.list;
    const discussed = target === 'discussed';
    const meTag = target === 'metime';
    const list = discussed ? 'explore' : meTag ? 'later' : target;
    const ex = S.items[r.pick.key];
    const seen = r.line.seasons?.length ? Object.fromEntries(r.line.seasons.map((n) => [n, true])) : null;
    if (ex && !ex.deleted && st.rowsKind === 'netflix') {
      if (seen) ex.seen = { ...(ex.seen || {}), ...seen };
      if (!ex.list || ex.list === 'explore') { ex.list = list; ex.listAt = now(); ex.staged = null; delete ex.pool; }
      ex.updatedAt = now(); moved++;
    } else if (ex && !ex.deleted) {
      if (discussed) ex.discussed = true;
      else if (meTag) ex.metime = true;
      else if (ex.list === 'explore' || target === 'watched' || (RANK[list] || 0) > (RANK[ex.list] || 0)) { ex.list = list; ex.listAt = now(); ex.staged = null; delete ex.pool; }
      if (r.line.note) ex.note = [ex.note, r.line.note].filter(Boolean).join('; ');
      ex.updatedAt = now(); moved++;
    } else {
      S.items[r.pick.key] = { ...r.pick, list, discussed: discussed || undefined, metime: meTag || undefined, note: r.line.note || undefined, seen: seen || undefined, source: st.rowsKind === 'netflix' ? 'netflix' : 'list', addedAt: now(), listAt: now(), updatedAt: now() };
      delete S.items[r.pick.key].pop; delete S.items[r.pick.key].votes;
      added++;
    }
  }
  changed(true);
  const done = `Added ${added} titles${moved ? ` and updated ${moved}` : ''}.`;
  if (st.rowsKind === 'netflix') st.nfMsg = done + ' Your new titles fill in their details in the background.'; else { st.bulk = ''; st.bulkMsg = done; }
  st.rows = null; st.rowsKind = '';
  redraw(); render();
}

// ---------- IPTV ----------
async function readIptv(text, name = '') {
  const names = parseIptv(text);
  if (!names.length) { st.iptvMsg = '!No titles found in that playlist.'; redraw(); return; }
  await kvSet('kv', 'iptv', names);
  const n = await loadIptv();
  st.iptv = '';
  st.iptvMsg = `${n.toLocaleString('en-GB')} titles from ${name ? 'the playlist' : 'your list'} are saved on this device. Links and passwords were dropped.`;
  redraw(); render();
}

// ---------- backup ----------
function bkDone(text) {
  lsSet('wp.backupAt', String(now()));
  const t = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  st.bkMsg = `${text} (${t})`;
  toast(text.split('.')[0] + '.');
  redraw();
}
function backupText() { return JSON.stringify(compactState(S)); }
async function restore(text) {
  let data;
  try { data = JSON.parse(text); } catch { st.restoreMsg = '!That is not a WatchPulse backup.'; redraw(); return; }
  if (!data || !data.items) { st.restoreMsg = '!That is not a WatchPulse backup.'; redraw(); return; }
  const r = mergeInto(S, data);
  changed(true); await saveState(S);
  st.restore = '';
  st.restoreMsg = `Backup restored: ${r.added} new titles, ${r.changed} updated, nothing removed.`;
  toast('Backup restored');
  redraw(); render();
}

async function goBack(k) {
  const snap = await getSnapshot(k);
  if (!snap) return;
  await kvSet('kv', 'snap:before-' + localDate() + '-' + Date.now(), compactState(S));
  const t = now();
  const keep = new Set(Object.keys(snap.items));
  for (const [key, it] of Object.entries(S.items)) if (!keep.has(key) && !it.deleted && it.list !== 'explore') S.items[key] = { key, deleted: true, updatedAt: t };
  for (const [key, it] of Object.entries(snap.items)) S.items[key] = { ...(S.items[key] && !S.items[key].deleted ? S.items[key] : {}), ...it, updatedAt: t };
  changed(true); await saveState(S);
  st.confirm = ''; st.restoreMsg = `Lists set back to ${k.slice(5)}.`;
  redraw(); render();
}

// ---------- actions ----------
async function act(a, x) {
  const d = document.getElementById('sheet');
  if (a === 'jump') { d.querySelector('#set-' + x.dataset.to)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (a === 'tmdbSave') {
    const v = d.querySelector('#tmdbKey').value.trim();
    if (!v) { st.tmdbMsg = '!Paste the key first.'; redraw(); return; }
    const old = lsGet('wp.tmdbKey', '');
    T.setKey(v);
    st.tmdbMsg = 'Checking…'; redraw();
    try {
      await T.test();
      lsSet('wp.tmdbKey', v);
      st.tmdbMsg = 'Key works and is saved on this device.';
      await ensureServices(); st.provs = null; loadProviders();
      if (live().some((i) => i.imdb && !i.tmdb)) resolveAll();
      render();
    } catch (e) { T.setKey(old); st.tmdbMsg = '!' + e.message; redraw(); }
  } else if (a === 'tmdbRemove') { lsSet('wp.tmdbKey', null); T.setKey(''); st.tmdbMsg = 'Key removed from this device.'; redraw(); render(); }
  else if (a === 'svc') {
    const id = Number(x.dataset.id); const s = new Set(S.prefs.services);
    s.has(id) ? s.delete(id) : s.add(id);
    S.prefs.services = [...s]; S.prefs.servicesInit = true; savePrefs(); clearExplore(); redraw();
  } else if (a === 'syncOn') {
    const tok = d.querySelector('#ghTok').value.trim();
    if (!tok) { st.ghMsg = '!Paste the token first.'; redraw(); return; }
    st.ghMsg = 'Connecting…'; redraw();
    try {
      const login = await Sync.whoami(tok);
      lsSet('wp.ghToken', tok); lsSet('wp.gistId', null); lsSet('wp.syncErr', null);
      await syncNow(false);
      const s = syncState();
      st.ghMsg = s.err ? '!' + s.err : `Connected as ${login}. Your lists are synced.`;
    } catch (e) { st.ghMsg = '!' + e.message; }
    redraw();
  } else if (a === 'syncNow') { await syncNow(true); st.ghMsg = ''; redraw(); }
  else if (a === 'syncOff') { lsSet('wp.ghToken', null); lsSet('wp.gistId', null); lsSet('wp.syncErr', null); st.ghMsg = 'Sync is off on this device. Your lists stay here.'; document.getElementById('syncDot').className = 'sync-dot'; redraw(); }
  else if (a === 'impCheck') { if (!st.imp.trim()) { st.impMsg = '!Choose the file or paste its text first.'; redraw(); return; } checkImport(); }
  else if (a === 'impGo') doImport();
  else if (a === 'resolve') resolveAll();
  else if (a === 'bulkFind') bulkFind();
  else if (a === 'rvUse') { const r = st.rows[x.dataset.i]; r.use = !r.use; redraw(); }
  else if (a === 'rvAlt') { const r = st.rows[x.dataset.i]; r.alt = (r.alt + 1) % r.alts.length; r.pick = r.alts[r.alt]; const ex = S.items[r.pick.key]; r.existing = ex && !ex.deleted && ex.list !== 'explore' ? ex : null; r.use = true; redraw(); }
  else if (a === 'bulkAdd') bulkAdd();
  else if (a === 'bulkCancel') { st.rows = null; st.rowsKind = ''; redraw(); }
  else if (a === 'iptvGo') { if (!st.iptv.trim()) { st.iptvMsg = '!Choose the file or paste titles first.'; redraw(); return; } readIptv(st.iptv); }
  else if (a === 'iptvClear') { await kvSet('kv', 'iptv', []); await loadIptv(); st.iptvMsg = 'Playlist cleared from this device.'; redraw(); render(); }
  else if (a === 'copyBk') {
    try { await navigator.clipboard.writeText(backupText()); bkDone('Backup copied to your clipboard. Paste it into a note to keep it.'); }
    catch { st.restore = backupText(); st.bkMsg = '!Copying was blocked. The backup is in the box below: select all of it and copy.'; redraw(); }
  } else if (a === 'dlBk') {
    const url = URL.createObjectURL(new Blob([backupText()], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = `watchpulse-backup-${localDate()}.json`; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    bkDone(`Backup saved as watchpulse-backup-${localDate()}.json in your Downloads folder.`);
  } else if (a === 'restore') { if (st.restore.trim()) restore(st.restore); else { st.restoreMsg = '!The box is empty. Choose a backup file above, or paste a backup into the box first.'; redraw(); } }
  else if (a === 'omdbSave') {
    const v = d.querySelector('#omdbKey').value.trim();
    if (!v) { st.omdbMsg = '!Paste the key first.'; redraw(); return; }
    st.omdbMsg = 'Checking…'; redraw();
    try { await Omdb.test(v); lsSet('wp.omdbKey', v); lsSet('wp.omdbStop', null); Omdb.setKey(v); st.omdbMsg = 'Key works. IMDb ratings fill in as you scroll.'; render(); }
    catch (e) { st.omdbMsg = '!' + (e.message || 'OMDb could not be reached.'); }
    redraw();
  } else if (a === 'geminiSave') {
    const v = d.querySelector('#geminiKey').value.trim();
    if (!v) { st.geminiMsg = '!Paste the key first.'; redraw(); return; }
    st.geminiMsg = 'Checking…'; redraw();
    try { await Gemini.test(v); lsSet('wp.geminiKey', v); Gemini.setKey(v); st.geminiMsg = 'Key works. Use Check all on any list.'; }
    catch (e) { st.geminiMsg = '!' + (e.message || 'Gemini could not be reached.'); }
    redraw();
  } else if (a === 'geminiDiag') {
    st.diag = []; st.diagRunning = true; redraw();
    try { await Gemini.diagnose((l) => { st.diag.push(l); redraw(); }); } catch (e) { st.diag.push('Failed: ' + (e.message || e)); }
    st.diagRunning = false; redraw();
  } else if (a === 'geminiRemove') { lsSet('wp.geminiKey', null); Gemini.setKey(''); st.geminiMsg = 'Gemini key removed from this device.'; redraw(); }
  else if (a === 'omdbRemove') { lsSet('wp.omdbKey', null); Omdb.setKey(''); st.omdbMsg = 'OMDb key removed from this device.'; redraw(); }
  else if (a === 'snap') { if (st.confirm === x.dataset.k) goBack(x.dataset.k); else { st.confirm = x.dataset.k; redraw(); } }
  else if (a === 'install') { const p = window.__wpInstall; if (p) { p.prompt(); window.__wpInstall = null; redraw(); } }
}
