// Title details: where to watch, story, seasons, tags, links, similar titles.
import * as T from './tmdb.js';
import { S, getItem, temp, applyDetails, changed, touch, setList, removeItem, pillsHtml, posterHtml, badgesHtml, AUDIO, icon, scoreOf, whyOf, rekey, toast, fillImdb, genreLabels, originLabel, endingLink, thumbsHtml, bellHtml, getSeasons, provNames, provHtml, ui, render, fromTmdb, cardHtml, observeCards, serviceLink } from './app.js';
import { TAG_LABEL, themesOf, themeLabel } from './genres.js';
import * as Gemini from './gemini.js';
import { esc, fmtDay, debounce } from './util.js';
import { openSheet, redrawIfOpen, isOpen, closeSheet } from './sheet.js';

let key = null;
let more = false;
let stash = null;
const castCache = new Map();

// Tags on a title that is not in any list yet: keep it, out of sight.
function ensureSaved(it) {
  if (!S.items[it.key] || S.items[it.key].deleted) { if (!it.list) it.list = 'explore'; S.items[it.key] = it; temp.delete(it.key); }
  return S.items[it.key];
}

export function openDetail(k, push = isOpen('detail') || isOpen('search') || isOpen('person')) {
  const it = getItem(k);
  if (!it) return;
  if (push && isOpen('detail')) stash = { key, more }; // what Back returns to
  key = k; more = false;
  openSheet(view, { push });
  load(it);
}

async function load(it) {
  if (!T.hasKey()) return;
  try {
    if (!it.tmdb && it.imdb) {
      const r = await T.findImdb(it.imdb);
      const hit = (it.type === 'tv' ? r.tv_results?.[0] || r.movie_results?.[0] : r.movie_results?.[0] || r.tv_results?.[0]);
      if (!hit) return;
      const type = r.tv_results?.[0] === hit ? 'tv' : 'movie';
      const newKey = `${type}-${hit.id}`;
      if (S.items[it.key]) { rekey(it, newKey, { type, tmdb: hit.id, poster: hit.poster_path, backdrop: hit.backdrop_path }); changed(true); }
      key = newKey;
      it = getItem(newKey) || it;
    }
    if (!it.tmdb) { if (await fillImdb(it)) redrawIfOpen('detail'); return; }
    const fresh = !it.detailAt || Date.now() - it.detailAt > 864e5;
    const d = await T.details(it.type, it.tmdb, fresh);
    applyDetails(it, d);
    if (S.items[it.key]) changed(false);
    if (isOpen('detail') && key === it.key) redrawIfOpen('detail');
    if (await fillImdb(it) && isOpen('detail') && key === it.key) redrawIfOpen('detail');
    loadCast(it);
  } catch (e) { if (e.status !== 404) toast(e.message); }
}

const ending = (it) => endingLink(it);

const REGION = { SA: 'Saudi Arabia', AE: 'the UAE', US: 'the United States', GB: 'the United Kingdom', IN: 'India' };

function provSection(it) {
  const p = it.prov;
  const mine = new Set(S.prefs.services);
  const row = (arr, kind) => arr.map((x) => `<a class="p${mine.has(x.id) ? ' mine' : ''}" href="${esc(serviceLink(x.name, it))}" target="_blank" rel="noopener"><img src="${esc(T.poster(x.logo, 'w92'))}" alt="" loading="lazy">${esc(x.name)} <small>${kind}</small></a>`).join('');
  let inner;
  if (!it.tmdb) inner = '<p class="hint">Link this title to TMDB to see where it streams.</p>';
  else if (!p) inner = '<p class="hint">Checking…</p>';
  else if (!p.flat.length && !p.rent.length && !p.buy.length) inner = `<p class="hint">TMDB lists no service for ${esc(REGION[S.prefs.region] || S.prefs.region)}${it.provElse ? `. In ${esc(REGION[it.provElse.region] || it.provElse.region)} it streams on ${esc(it.provElse.names.join(', '))}` : ''}. TMDB's streaming data for Saudi Arabia has gaps, so set where you watch it below.</p>`;
  else inner = `<div class="provs">${row(p.flat, 'Stream')}${p.flat.length ? '' : row(p.rent.slice(0, 3), 'Rent') + row(p.buy.slice(0, 3), 'Buy')}</div>`;
  const link = p?.link ? `<p class="hint" style="margin-top:8px"><a href="${esc(p.link)}" target="_blank" rel="noopener">All options</a> · Streaming data from JustWatch</p>` : '';
  const names = [...new Set([...S.prefs.services.map((id) => provNames[id]).filter(Boolean), 'IPTV', ...(it.myProv || [])])];
  const myRow = `<p class="hint" style="margin:12px 0 6px">Where you watch it</p><div class="seg">${names.map((n) => `<button data-x="myProv" data-v="${esc(n)}" aria-pressed="${(it.myProv || []).includes(n)}">${esc(n)}</button>`).join('')}</div>`;
  return `<section class="sec"><h3>Where to watch in ${esc(REGION[S.prefs.region] || S.prefs.region)}</h3>${inner}${link}${myRow}</section>`;
}

function seasonsSection(it) {
  if (it.type !== 'tv') return '';
  const list = getSeasons(it);
  const seen = it.seen || {};
  const n = list.filter((s) => seen[s.n]).length;
  const tmdbN = (it.seasons || []).length;
  const oneBig = tmdbN === 1 && (it.seasons[0].eps || 0) >= 20;
  const editor = `<div class="row" style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap"><span class="hint" style="margin:0">Number of seasons</span><button class="btn small" data-x="sN" data-d="-1" aria-label="One season fewer">−</button><b>${list.length}</b><button class="btn small" data-x="sN" data-d="1" aria-label="One season more">+</button>${it.seasonsN ? `<button class="linkbtn" data-x="sReset">Use TMDB's count (${tmdbN})</button>` : ''}</div>${oneBig && !it.seasonsN ? `<p class="hint" style="margin-top:6px">TMDB lists all ${it.seasons[0].eps} episodes as one season, which is common for anime. If it really has more seasons, set the count here.</p>` : ''}`;
  if (!list.length) return `<section class="sec"><h3>Seasons</h3><p class="hint">${it.tmdb ? 'Loading seasons…' : 'Set the number of seasons by hand.'}</p>${editor}</section>`;
  return `<section class="sec"><h3>Seasons · ${n} of ${list.length} watched</h3><div class="seasons">${list.map((s) => `<label class="season"><input type="checkbox" data-season="${s.n}"${seen[s.n] ? ' checked' : ''}><span>Season ${s.n}<small>${s.eps ? s.eps + ' episodes' : 'set by you'}${s.air ? ' · ' + esc(s.air.slice(0, 4)) : ''}</small></span></label>`).join('')}</div><div class="row" style="display:flex;gap:8px;margin-top:8px"><button class="btn small" data-x="allSeasons">Mark all watched</button><button class="btn small" data-x="noSeasons">Clear</button></div>${editor}${it.nextEp ? `<p class="hint" style="margin-top:8px">Next episode: season ${it.nextEp.s}, episode ${it.nextEp.e} on ${esc(fmtDay(it.nextEp.date))}</p>` : ''}</section>`;
}

function segHtml(field, opts, val) {
  return `<div class="seg" data-field="${field}">${opts.map(([v, l]) => `<button data-x="seg" data-v="${v}" aria-pressed="${(val || '') === v}">${esc(l)}</button>`).join('')}</div>`;
}

// Genres and themes for this title; a tap filters the current tab by it.
function tagsSection(it) {
  const g = genreLabels(it), gl = g.join(' ').toLowerCase();
  const th = themesOf(it).filter((t) => !gl.includes(themeLabel(t).toLowerCase()));
  if (!g.length && !th.length) return '';
  const chip = (kind, v, l) => `<button class="chip" data-x="tagF" data-kind="${kind}" data-v="${esc(v)}">${esc(l)}</button>`;
  return `<section class="sec"><h3>Tags</h3><div class="chips wrap">${g.map((x) => chip('genre', x, x)).join('')}${th.map((t) => chip('theme', t, themeLabel(t))).join('')}</div><p class="hint" style="margin-top:6px">Tap a tag to filter this tab by it.</p></section>`;
}

// Seasons, episodes and status in one line at the top.
function topLine(it) {
  if (it.type !== 'tv') return '';
  const list = getSeasons(it);
  const eps = list.reduce((a, x) => a + (x.eps || 0), 0);
  const st = it.status === 'Ended' ? 'Completed' : it.status === 'Canceled' ? 'Cancelled' : it.status === 'Returning Series' ? 'Ongoing' : '';
  return [list.length ? `${list.length} ${list.length === 1 ? 'season' : 'seasons'}` : '', eps ? `${eps} episodes` : '', st].filter(Boolean).join(' · ');
}

const AI_TONE = { satisfying: 'ok', watch: 'ok', continue: 'ok', open: 'mid', wait: 'mid', cliffhanger: 'no', rushed: 'no', avoid: 'no' };
const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : '');
let aiBusy = '';
// The Gemini check in full: ending, verdict, status, next season and the note.
function geminiSection(it) {
  const a = it.ai;
  const btns = `<div class="row" style="margin-top:10px">${Gemini.hasKey() ? `<button class="btn small" data-x="aiAgain"${aiBusy ? ' disabled' : ''}>${aiBusy === it.key ? 'Checking, about 10 seconds…' : it.aiFull ? 'Check again in detail' : 'Detailed check with Gemini'}</button>` : '<button class="btn small" data-x="aiKey">Add a Gemini key</button>'}<a class="btn small" data-act="google" data-key="${esc(it.key)}" href="${ending(it)}" target="_blank" rel="noopener">Google it for more</a></div>`;
  if (!a) return `<section class="sec gem"><h3>Gemini check</h3><p class="hint">Not checked yet. The detailed check gives you what it is, season by season, how it ends, reception, things to know first and a verdict, all without spoilers.</p>${btns}</section>`;
  const f = it.aiFull;
  const para = (h, v) => (v && !/^(unknown|none)\.?$/i.test(v.trim()) ? `<h4 class="gh">${h}</h4><p class="overview">${esc(v)}</p>` : '');
  const fullHtml = f ? `<div class="gfull">${para('What it is', f.premise)}${f.seasons?.length ? `<h4 class="gh">Season by season</h4><ul class="gseas">${f.seasons.map((x) => `<li><b>Season ${x.n}${x.year ? ` · ${esc(x.year)}` : ''}</b> ${esc(x.text)}</li>`).join('')}</ul>` : ''}${para('How it ends', f.ending)}${para('Reception', f.reception)}${para('Pacing and quality', f.pacing)}${para('Good to know', f.cautions)}${f.similar?.length ? `<h4 class="gh">If you like it, try</h4><p class="overview">${esc(f.similar.join(', '))}</p>` : ''}${para('Why this verdict', f.why)}<p class="hint">${f.search ? 'Gemini searched Google for this.' : 'From what Gemini knows, without a Google search, so very recent news may be missing.'}</p></div>` : '<p class="hint" style="margin-top:8px">This came from Check all. Press the detailed check for the full write-up.</p>';
  const tile = (label, v, tone) => `<div class="gt ${tone || ''}"><small>${label}</small><b>${esc(v || 'Unknown')}</b></div>`;
  const when = new Date(a.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `<section class="sec gem"><h3>Gemini check <small>${esc(when)}${a.model ? ' · ' + esc(a.model.replace('gemini-', '')) : ''}</small></h3>
    <div class="gtiles">${tile(it.type === 'tv' ? 'How it ends' : 'Ending', cap(a.ending), AI_TONE[a.ending])}${tile('Verdict', cap(a.verdict), AI_TONE[a.verdict])}${tile('Status', cap(a.status))}${tile('Next season', a.next)}</div>
    ${a.note ? `<p class="overview" style="margin-top:10px">${esc(a.note)}</p>` : ''}${fullHtml}${btns}</section>`;
}

const view = {
  id: 'detail',
  save: () => { const s = stash || { key, more }; stash = null; return s; },
  restore: (s) => { key = s.key; more = s.more; },
  title: () => getItem(key)?.title || 'Title',
  html() {
    const it = getItem(key);
    if (!it) return '<p class="loading">This title is no longer in your lists.</p>';
    const genres = genreLabels(it).slice(0, 3).join(', ');
    const why = whyOf(it).map((w) => (w.kind === 'genre' ? TAG_LABEL[w.t] || w.t : w.t));
    const m = scoreOf(it);
    const rt = it.runtime ? (it.type === 'tv' ? `${it.runtime} min episodes` : `${Math.floor(it.runtime / 60)} h ${it.runtime % 60} min`) : '';
    const imdbUrl = it.imdb ? `https://www.imdb.com/title/${esc(it.imdb)}/` : `https://www.imdb.com/find/?q=${encodeURIComponent(it.title)}`;
    return `
      <div class="dhero">${it.backdrop && S.prefs.showPosters !== false ? `<img src="${esc(T.poster(it.backdrop, 'w1280'))}" alt="" onerror="this.remove()">` : ''}</div>
      <div class="dtop"><div class="poster">${posterHtml(it, 'w342')}</div>
        <div><h1>${esc(it.title)}</h1>
          <div class="meta">${[it.year, it.type === 'tv' ? 'Series' : 'Movie', originLabel(it), rt].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('<span class="dot">·</span>')}</div>
          ${topLine(it) ? `<div class="dseas">${esc(topLine(it))}</div>` : ''}
          ${genres ? `<div class="genres">${esc(genres)}</div>` : ''}
          <div style="margin-top:6px">${badgesHtml(it, { match: m })}</div>
          ${why.length ? `<p class="hint" style="margin:6px 0 0">Matches what you like: ${esc(why.join(', '))}</p>` : ''}
        </div></div>
      <div class="dacts">${thumbsHtml(it)}<a class="dbtn" data-act="google" data-key="${esc(it.key)}" href="${ending(it)}" target="_blank" rel="noopener">Google it</a>${it.trailer ? `<a class="dbtn hot" href="https://www.youtube.com/watch?v=${esc(it.trailer)}" target="_blank" rel="noopener">${icon('play')}Trailer</a>` : ''}${it.imdbRating == null ? `<a class="dbtn" href="${imdbUrl}" target="_blank" rel="noopener">IMDb</a>` : ''}${it.tmdb && it.tmdbRating == null ? `<a class="dbtn" href="https://www.themoviedb.org/${it.type}/${it.tmdb}" target="_blank" rel="noopener">TMDB</a>` : ''}${provHtml(it)}</div>
      ${bellHtml(it, true) ? `<div class="dremind">${bellHtml(it, true)}${it.remindDone ? `<span class="hint">Season ${it.remindDone.s} finished on ${new Date(it.remindDone.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>` : ''}</div>` : ''}
      ${it.recs?.length ? `<section class="sec recs"><h3>More like this</h3><div class="row-scroll scroll">${it.recs.map((r) => `<button class="mini" data-x="rec" data-k="${esc(r.key)}"><span class="poster">${posterHtml(getItem(r.key) || r)}</span><span>${esc(r.title)}</span><span class="meta">${r.year || ''}${r.tmdbRating ? ' · ★ ' + r.tmdbRating.toFixed(1) : ''}</span></button>`).join('')}</div></section>` : ''}
      ${pillsHtml(it, 'dpills')}
      <section class="sec"><h3>Story</h3>${it.overview ? `<p class="overview${more ? '' : ' clamp'}">${esc(it.overview)}</p>${it.overview.length > 240 ? `<button class="linkbtn" data-x="more">${more ? 'Show less' : 'Read more'}</button>` : ''}` : '<p class="hint">No summary yet.</p>'}</section>
      ${seasonsSection(it)}
      ${geminiSection(it)}
      ${provSection(it)}
      ${tagsSection(it)}
      <section class="sec"><h3>Audio</h3>${segHtml('audio', [['', 'Not checked'], ['hindi', AUDIO.hindi], ['hindisubs', AUDIO.hindisubs], ['original', AUDIO.original]], it.audio)}</section>
      <section class="sec"><h3>${it.type === 'tv' ? 'How it ends' : 'Ending'}</h3>${segHtml('ending', [['', 'Unknown'], ['satisfying', 'Satisfying'], ['open', 'Open ending'], ['cliffhanger', 'Cliffhanger'], ['rushed', 'Rushed or bad']], it.ending)}<p class="hint" style="margin-top:8px"><a href="${ending(it)}" data-act="google" data-key="${esc(it.key)}" target="_blank" rel="noopener">Google it: spoiler-free review and verdict</a></p></section>
      <section class="sec"><h3>Note</h3><textarea class="field" id="dNote" rows="3" placeholder="For example: season 2 is weaker">${esc(it.note || '')}</textarea></section>
      ${castHtml(it)}
      ${S.items[it.key] && !S.items[it.key].deleted ? `<div class="sec"><button class="btn" data-x="remove">Remove from WatchPulse</button></div>` : ''}`;
  },
  onClick(e, x) {
    if (!x) return;
    const it = getItem(key);
    if (!it) return;
    const a = x.dataset.x;
    if (a === 'more') { more = !more; redrawIfOpen('detail'); }
    else if (a === 'aiKey') import('./settings.js').then((m) => m.openSettings('gemini'));
    else if (a === 'aiAgain' && !aiBusy) {
      aiBusy = it.key; redrawIfOpen('detail');
      Gemini.checkFull(it).then(({ short: r, full }) => {
        it.ai = r; it.aiFull = full;
        if (r.ending && (!it.ending || it.endingSrc === 'ai')) { it.ending = r.ending; it.endingSrc = 'ai'; }
        touch(it); toast('Detailed Gemini check ready');
      }).catch((e) => toast(e.message || 'Gemini could not answer')).finally(() => { aiBusy = ''; redrawIfOpen('detail'); });
    }
    else if (a === 'tagF') {
      const v = x.dataset.v;
      if (x.dataset.kind === 'theme') { if (ui.tab === 'explore') ui.theme = v; else ui.themeF = v; }
      else { if (ui.tab === 'explore') ui.tab = it.list !== 'explore' ? it.list : 'next'; ui.genre = v; }
      closeSheet(); render();
    }
    else if (a === 'seg') {
      const field = x.closest('[data-field]').dataset.field;
      const saved = ensureSaved(it);
      saved[field] = x.dataset.v || undefined;
      if (field === 'ending') saved.endingSrc = undefined;
      touch(saved); redrawIfOpen('detail');
    } else if (a === 'allSeasons' || a === 'noSeasons') {
      const saved = ensureSaved(it);
      saved.seen = {};
      if (a === 'allSeasons') for (const s of getSeasons(saved)) saved.seen[s.n] = true;
      touch(saved); redrawIfOpen('detail'); nudge(saved);
    } else if (a === 'sN' || a === 'sReset') {
      const saved = ensureSaved(it);
      const cur = getSeasons(saved).length;
      const next = a === 'sReset' ? 0 : Math.max(1, Math.min(60, cur + Number(x.dataset.d)));
      saved.seasonsN = next && next !== (saved.seasons || []).length ? next : undefined;
      const max = getSeasons(saved).length;
      if (saved.seen) for (const k of Object.keys(saved.seen)) if (Number(k) > max) delete saved.seen[k];
      touch(saved); redrawIfOpen('detail');
    } else if (a === 'myProv') {
      const saved = ensureSaved(it);
      const v = x.dataset.v;
      const set = new Set(saved.myProv || []);
      set.has(v) ? set.delete(v) : set.add(v);
      saved.myProv = set.size ? [...set] : undefined;
      touch(saved); redrawIfOpen('detail');
    } else if (a === 'person') {
      openPerson(Number(x.dataset.id), x.dataset.name || '');
    } else if (a === 'rec') {
      const r = it.recs.find((z) => z.key === x.dataset.k);
      if (r && !getItem(r.key)) temp.set(r.key, { ...r });
      if (r) openDetail(r.key, true);
    } else if (a === 'remove') {
      removeItem(it.key);
      document.getElementById('sheet').close();
    }
  },
  onChange(e) {
    const n = e.target.dataset.season;
    if (!n) return;
    const it = ensureSaved(getItem(key));
    it.seen = { ...(it.seen || {}), [n]: e.target.checked };
    if (!e.target.checked) delete it.seen[n];
    touch(it);
    redrawIfOpen('detail');
    nudge(it);
  },
  onInput: debounce((e) => {
    if (e.target.id !== 'dNote') return;
    const it = ensureSaved(getItem(key));
    it.note = e.target.value.trim() || undefined;
    touch(it);
  }, 500),
};

// Offers the next sensible move after seasons are ticked.
function nudge(it) {
  const seen = Object.values(it.seen || {}).filter(Boolean).length;
  const all = getSeasons(it).length && seen >= getSeasons(it).length;
  if (all && it.list !== 'watched' && (it.status === 'Ended' || it.status === 'Canceled')) toast('All seasons watched', () => setList(it.key, 'watched'), 'Move to Watched');
  else if (seen && !['watching', 'watched', 'pass'].includes(it.list)) toast('Started watching?', () => setList(it.key, 'watching'), 'Move to Watching');
}

// ---------- main cast ----------
// Loaded only when a title is opened, and kept for a week.
async function loadCast(it) {
  if (!it.tmdb || castCache.has(it.key) || !T.hasKey()) return;
  try {
    const c = await T.cast(it.type, it.tmdb);
    const list = (c.cast || []).slice(0, 3).map((p) => ({ id: p.id, name: p.name, photo: p.profile_path, role: p.character || p.roles?.[0]?.character || '' }));
    castCache.set(it.key, list);
    if (isOpen('detail') && key === it.key) redrawIfOpen('detail');
  } catch { castCache.set(it.key, []); }
}

function castHtml(it) {
  const list = castCache.get(it.key);
  if (!list || !list.length) return '';
  return `<section class="sec"><h3>Main cast</h3><div class="cast">${list.map((p) => `<button class="person" data-x="person" data-id="${p.id}" data-name="${esc(p.name)}"><span class="face">${p.photo && S.prefs.showPosters !== false ? `<img src="${esc(T.poster(p.photo, 'w185'))}" alt="" loading="lazy" onerror="this.remove()">` : ''}<span>${esc(p.name.split(' ').map((w) => w[0]).slice(0, 2).join(''))}</span></span><b>${esc(p.name)}</b>${p.role ? `<small>${esc(p.role)}</small>` : ''}</button>`).join('')}</div><p class="hint" style="margin-top:6px">Tap a name to see their other series and movies.</p></section>`;
}

let pState = { id: 0, name: '', keys: [], busy: false, err: '' };
const SKIP_GENRES = new Set([10763, 10764, 10767, 10766, 99]);

async function openPerson(id, name) {
  pState = { id, name, keys: [], busy: true, err: '' };
  openSheet(personView, { push: true });
  try {
    const p = await T.person(id);
    pState.name = p.name || name;
    const seen = new Set();
    const credits = (p.combined_credits?.cast || [])
      .filter((c) => (c.media_type === 'tv' || c.media_type === 'movie') && !(c.genre_ids || []).some((g) => SKIP_GENRES.has(g)) && (c.vote_count || 0) >= 20)
      .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))
      .filter((c) => { const k = c.media_type + c.id; if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, 40);
    for (const c of credits) {
      const item = fromTmdb(c, c.media_type);
      if (!getItem(item.key)) temp.set(item.key, { ...item, list: null });
      pState.keys.push(item.key);
    }
    if (!credits.length) pState.err = 'No other series or movies found.';
  } catch (e) { pState.err = e.message || 'Could not load this person.'; }
  pState.busy = false;
  redrawIfOpen('person');
  observeCards();
}

const personView = {
  id: 'person',
  save: () => pState,
  restore: (s) => { pState = s; },
  title: () => pState.name || 'Cast',
  html() {
    if (pState.busy) return '<p class="loading">Loading their series and movies…</p>';
    const items = pState.keys.map((k) => getItem(k)).filter(Boolean);
    const tv = items.filter((i) => i.type === 'tv'), mv = items.filter((i) => i.type === 'movie');
    return (pState.err ? `<p class="hint">${esc(pState.err)}</p>` : '')
      + (tv.length ? `<h3 class="month">Series</h3><div class="grid">${tv.map((i) => cardHtml(i)).join('')}</div>` : '')
      + (mv.length ? `<h3 class="month">Movies</h3><div class="grid">${mv.map((i) => cardHtml(i)).join('')}</div>` : '');
  },
  after() { observeCards(); },
};
