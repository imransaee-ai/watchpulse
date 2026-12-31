// WatchPulse: main screen, lists, Explore and Upcoming.
import * as T from './tmdb.js';
import { loadState, saveState, snapshot, keyFor, lsGet, lsSet, compactState, mergeInto, SAVED_LISTS, kvGet } from './store.js';
import { esc, debounce, yearOf, localDate, parseDay, addDays, fmtDay, now, sleep } from './util.js';
import { tagsFromIds, genreNames, TAG_LABEL, DISCOVER_GENRES, DISCOVER_WITHOUT, THEMES, themesOf, themeLabel } from './genres.js';
import { buildProfile, matchScore, bestRating, whyMatch, safeToStart, cleanKw } from './match.js';
import * as Omdb from './omdb.js';
import * as Gemini from './gemini.js';
import { openCheck } from './check.js';
import { makeIptvMatcher } from './importers.js';
import * as Sync from './sync.js';
import { openDetail } from './detail.js';
import { openSettings } from './settings.js';
import { openSearch } from './search.js';
import { openRate, rateQueue } from './rate.js';
import { openSheet, redrawIfOpen as redrawSheet, closeSheet } from './sheet.js';

export const VERSION = '1.8.2';

export const LISTS = {
  explore: { label: 'Explore', icon: 'explore' },
  next: { label: 'Watch Next', short: 'Next', icon: 'next', c: 'var(--next)' },
  watching: { label: 'Watching', short: 'Watching', icon: 'watching', c: 'var(--watching)' },
  metime: { label: 'Me Time', short: 'Me Time', icon: 'metime', c: 'var(--metime)' },
  later: { label: 'Watch Later', short: 'Later', icon: 'later', c: 'var(--later)' },
  watched: { label: 'Watched', short: 'Watched', icon: 'watched', c: 'var(--watched)' },
  upcoming: { label: 'Upcoming', icon: 'upcoming' },
  tools: { label: 'Tools', icon: 'tools' },
  archived: { label: 'Archive', short: 'Archive', icon: 'archived', c: 'var(--archived)' },
  pass: { label: 'Not for me', short: 'Pass', icon: 'pass', c: 'var(--pass)' },
};
export const PILLS = SAVED_LISTS;
const TAB_ORDER = ['explore', 'next', 'watching', 'later', 'upcoming', 'watched', 'archived', 'pass', 'tools'];
// Bottom bar: Lists, Search, Explore, Tools. Each section has its own tabs at the top.
const SECTIONS = { lists: ['next', 'watching', 'later', 'watched', 'archived'], explore: ['explore', 'upcoming', 'pass'], tools: ['tools'] };
const sectionOf = (tab) => (SECTIONS.explore.includes(tab) ? 'explore' : tab === 'tools' ? 'tools' : 'lists');
const TAB_LABEL = { explore: 'For you' };
const RANK = { watched: 6, watching: 5, next: 4, later: 3, archived: 2, pass: 2, explore: 1 };

export const ICONS = {
  next: '<path d="M6 4l10 8-10 8z"/><path d="M19 5v14"/>',
  watching: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  metime: '<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
  later: '<path d="M6 3h12v18l-6-4.5L6 21z"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  bell: '<path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 003.4 0"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 000-7.8z"/>',
  meh: '<circle cx="12" cy="12" r="9"/><path d="M8 14.5h8M9 9.5h.01M15 9.5h.01"/>',
  lists: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  tools: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  up: '<path d="M7 10v11H3V10zM7 10l4-8a3 3 0 013 3v4h6a2 2 0 012 2l-2 8a2 2 0 01-2 2H7"/>',
  dn: '<path d="M17 14V3h4v11zM17 14l-4 8a3 3 0 01-3-3v-4H4a2 2 0 01-2-2l2-8a2 2 0 012-2h11"/>',
  watched: '<path d="M20 6L9 17l-5-5"/>',
  pass: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  archived: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8M10 12h4"/>',
  explore: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  upcoming: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  shuffle: '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  refresh: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
};
export const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

export let S = null;
export const ui = { mode: 'tv', tab: 'explore', q: '', sort: 'recent', hindi: false, iptv: false, me: false, table: false, hideCanceled: false, safe: false, origin: '', genre: '', themeF: '', mt: '', theme: 'foryou', show: 60, openDesc: new Set() };
export const temp = new Map();
let profile = {};
export let iptvMatch = () => false;
export const scoreOf = (it) => matchScore(it, profile);
export const whyOf = (it) => whyMatch(it, profile);

const $ = (s, r = document) => r.querySelector(s);
const main = () => $('#main');

// ---------- saving ----------
const saveSoon = debounce(async () => {
  const ok = await saveState(S);
  if (!ok) toast('Could not save on this device. Copy a backup from Settings.');
}, 350);
const syncSoon = debounce(() => syncNow(false), 5000);
export function changed(sync = true) { saveSoon(); if (sync) syncSoon(); profile = buildProfile(Object.values(S.items)); }
export function savePrefs() { S.prefs.updatedAt = now(); changed(true); }

export function touch(it) { it.updatedAt = now(); S.items[it.key] = it; temp.delete(it.key); changed(true); }

// ---------- items ----------
export function live(type) { return Object.values(S.items).filter((i) => !i.deleted && (!type || i.type === type)); }
// The Me switch splits your lists: on shows only titles tagged Me, off
// shows the rest. Explore and search always show everything.
export function inScope(it) { return it.list === 'explore' || !it.list ? true : ui.me ? !!it.metime : !it.metime; }
export function getItem(key) { const it = S.items[key]; return it && !it.deleted ? it : temp.get(key) || null; }

export function fromTmdb(r, type) {
  const t = r.media_type === 'tv' || r.media_type === 'movie' ? r.media_type : type;
  const ids = r.genre_ids || (r.genres || []).map((g) => g.id);
  return {
    key: keyFor(t, r.id), type: t, tmdb: r.id, title: r.name || r.title || 'Untitled', originalTitle: (r.original_name || r.original_title) !== (r.name || r.title) ? (r.original_name || r.original_title) : undefined,
    year: yearOf(r.first_air_date || r.release_date), date: r.first_air_date || r.release_date || '', poster: r.poster_path || null, backdrop: r.backdrop_path || null,
    genres: ids, tags: tagsFromIds(ids), tmdbRating: r.vote_average ? Math.round(r.vote_average * 10) / 10 : null, votes: r.vote_count || 0,
    overview: r.overview || '', lang: r.original_language, country: (r.origin_country || [])[0] || undefined,
  };
}

// Puts a title into a list. Works for saved items and for search results.
export function setList(key, list, { quiet = false } = {}) {
  const it = getItem(key);
  if (!it) return;
  const prev = it.list;
  if (prev === list) return;
  it.list = list; it.staged = null; it.listAt = now();
  if (!it.addedAt) it.addedAt = now();
  touch(it);
  render();
  if (!quiet) toast(list === 'pass' ? 'Marked Not for me. It won\'t come back in Explore.' : `Moved to ${LISTS[list].label}`, prev && prev !== 'explore' ? () => { it.list = prev; touch(it); render(); } : prev === 'explore' ? () => { it.list = 'explore'; touch(it); render(); } : null);
}

export function removeItem(key) {
  const it = S.items[key];
  if (!it) { temp.delete(key); return; }
  const backup = { ...it };
  S.items[key] = { key, deleted: true, updatedAt: now() };
  changed(true); render();
  toast(`Removed ${backup.title}`, () => { backup.updatedAt = now(); S.items[key] = backup; changed(true); render(); });
}

// When an IMDb-only item gains its TMDB id, its key changes. A copy already
// saved under the new key is kept, with the stronger list winning.
export function rekey(it, newKey, patch) {
  const old = it.key;
  const ex = S.items[newKey];
  if (ex && !ex.deleted) {
    const keep = (RANK[it.list] || 0) > (RANK[ex.list] || 0) ? it.list : ex.list;
    Object.assign(ex, patch, { list: keep, imdb: it.imdb || ex.imdb, imdbRating: it.imdbRating ?? ex.imdbRating, myRating: it.myRating ?? ex.myRating, note: [ex.note, it.note].filter(Boolean).join('; ') || undefined, updatedAt: now() });
  } else {
    S.items[newKey] = { ...it, ...patch, key: newKey, updatedAt: now() };
  }
  if (old !== newKey) S.items[old] = { key: old, deleted: true, updatedAt: now() };
}

export function statusInfo(it) {
  const s = it.status;
  if (!s) return null;
  if (it.type === 'tv') {
    if (s === 'Ended') return { t: 'Completed', c: 'ok' };
    if (s === 'Canceled') return { t: 'Canceled', c: 'no' };
    if (s === 'Returning Series') return { t: 'Ongoing', c: 'go' };
    if (s === 'In Production' || s === 'Planned' || s === 'Pilot') return { t: 'Upcoming', c: 'go' };
    return { t: s, c: '' };
  }
  if (s !== 'Released') return { t: s === 'Post Production' || s === 'In Production' ? 'Coming soon' : s, c: 'go' };
  return null;
}
export const VERDICT = { watch: 'Verdict: Watch', continue: 'Verdict: Continue', wait: 'Verdict: Wait', avoid: 'Verdict: Avoid' };

// Next season or episode, from TMDB.
export function nextBadge(it) {
  if (it.type !== 'tv') return '';
  if (it.remindDone && now() - it.remindDone.at < 30 * 864e5) return `Season ${it.remindDone.s} finished`;
  const n = it.nextEp;
  if (n?.date) { const d = parseDay(n.date); if (d && d >= new Date(new Date().toDateString())) return n.e === 1 ? `Season ${n.s} on ${fmtDay(n.date, { day: 'numeric', month: 'short', year: 'numeric' })}` : `New episodes till ${fmtDay(n.date, { day: 'numeric', month: 'short' })}+`; }
  if (it.status === 'Returning Series' && it.checkedAt) return 'Renewed, no date yet';
  return '';
}
export function nextText(it) {
  if (it.type !== 'tv') return it.ai?.next || '';
  const n = it.nextEp;
  if (n?.date) return `S${n.s} E${n.e}, ${fmtDay(n.date)}`;
  if (it.status === 'Returning Series') return it.ai?.next || 'Renewed, no date';
  if (it.status === 'Ended' || it.status === 'Canceled') return 'None';
  return it.ai?.next || '';
}

export const ENDINGS = { satisfying: 'Satisfying ending', open: 'Open ending', cliffhanger: 'Cliffhanger', rushed: 'Rushed or bad ending' };
export const AUDIO = { hindi: 'Hindi audio', hindisubs: 'Hindi subtitles', original: 'Original audio only' };

// ---------- toast ----------
let toastT;
export function toast(msg, undo, label = 'Undo') {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button type="button">${esc(label)}</button>` : ''}`;
  if (undo) el.querySelector('button').onclick = () => { el.classList.remove('on'); undo(); };
  el.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('on'), undo ? 6000 : 3200);
}

// ---------- cards ----------
function posterHtml(it, size = 'w185') {
  const src = S.prefs.showPosters !== false && it.poster ? T.poster(it.poster, size) : '';
  const initials = esc((it.title || '?').split(/\s+/).slice(0, 3).map((w) => w[0]).join(''));
  return src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" onerror="this.remove()"><span class="ph" aria-hidden="true">${initials}</span>` : `<span class="ph" aria-hidden="true">${initials}</span>`;
}
export { posterHtml };

const imdbHref = (it) => (it.imdb ? `https://www.imdb.com/title/${esc(it.imdb)}/` : `https://www.imdb.com/find/?q=${encodeURIComponent(it.title + (it.year ? ' ' + it.year : ''))}`);

// IMDb rating when known (from your export or OMDb), else TMDB, always labelled.
export function ratingHtml(it) {
  const out = [];
  if (it.imdbRating != null) out.push(`<a class="b imdb" href="${imdbHref(it)}" target="_blank" rel="noopener">IMDb ${it.imdbRating.toFixed(1)}</a>`);
  if (it.tmdbRating != null) out.push(`<a class="b tmdbr" href="${it.tmdb ? `https://www.themoviedb.org/${it.type}/${it.tmdb}` : imdbHref(it)}" target="_blank" rel="noopener">TMDB ${it.tmdbRating.toFixed(1)}</a>`);
  return out.join('');
}

export function genreLabels(it) {
  const g = it.genres?.length ? genreNames(it.type, it.genres) : [];
  return g.length ? g : (it.tags || []).map((t) => TAG_LABEL[t]).filter(Boolean);
}

const COUNTRY = { US: 'US', GB: 'UK', KR: 'Korea', JP: 'Japan', CN: 'China', TW: 'Taiwan', IN: 'India', ES: 'Spain', DE: 'Germany', FR: 'France', TR: 'Turkey', IT: 'Italy', DK: 'Denmark', NO: 'Norway', SE: 'Sweden', CA: 'Canada', AU: 'Australia', MX: 'Mexico', BR: 'Brazil', AR: 'Argentina', SA: 'Saudi Arabia', EG: 'Egypt', TH: 'Thailand', PL: 'Poland', BE: 'Belgium', NL: 'Netherlands', IE: 'Ireland', NZ: 'New Zealand', IS: 'Iceland', FI: 'Finland', IL: 'Israel', HK: 'Hong Kong' };
export function originLabel(it) {
  if (it.country) return COUNTRY[it.country] || it.country;
  return it.lang ? langName(it.lang) : '';
}

// Where a title is from, grouped the way you browse: K-drama, C-drama and so on.
const LANG_ORIGIN = { ko: 'KR', zh: 'CN', cn: 'CN', ja: 'JP', hi: 'IN', ta: 'IN', te: 'IN', ml: 'IN', tr: 'TR', th: 'TH', es: 'ES', de: 'DE', fr: 'FR', it: 'IT', da: 'DK', no: 'NO', sv: 'SE', pl: 'PL' };
const ORIGIN_GROUP = { TW: 'CN', HK: 'CN' };
export function originKey(it) {
  const c = it.country || (it.lang && it.lang !== 'en' ? LANG_ORIGIN[it.lang] : '');
  return c ? ORIGIN_GROUP[c] || c : '';
}
const ORIGIN_TV = { KR: 'K-drama', CN: 'C-drama', JP: 'J-drama', TH: 'Thai drama', IN: 'Indian', TR: 'Turkish', ES: 'Spanish', US: 'American', GB: 'British' };
const ORIGIN_MOVIE = { KR: 'Korean', CN: 'Chinese', JP: 'Japanese', TH: 'Thai', IN: 'Indian', TR: 'Turkish', ES: 'Spanish', US: 'American', GB: 'British' };
export function originName(code, type) {
  const m = type === 'tv' ? ORIGIN_TV : ORIGIN_MOVIE;
  return m[code] || COUNTRY[code] || code;
}
export const EXPLORE_ORIGINS = [['', 'From anywhere'], ['KR', 'Korea'], ['CN', 'China'], ['JP', 'Japan'], ['IN', 'India'], ['TR', 'Turkey'], ['ES', 'Spain'], ['US', 'United States'], ['GB', 'United Kingdom'], ['TH', 'Thailand']];

export function statusInfoPublic(it) { return statusInfo(it); }

export function badgesHtml(it, opts = {}) {
  const b = [];
  const r = ratingHtml(it);
  if (r) b.push(r);
  if (opts.match != null) b.push(`<span class="b match">${opts.match}% match</span>`);
  const st = statusInfo(it);
  if (st) b.push(`<span class="b ${st.c}">${esc(st.t)}</span>`);
  if (it.ending && ENDINGS[it.ending]) b.push(`<span class="b ${it.ending === 'satisfying' ? 'ok' : it.ending === 'rushed' || it.ending === 'cliffhanger' ? 'no' : ''}">End: ${esc(ENDINGS[it.ending].replace(/ ending$/, ''))}</span>`);
  if (it.audio === 'hindi') b.push('<span class="b hindi">Hindi audio</span>');
  else if (it.audio === 'hindisubs') b.push('<span class="b dim">Hindi subtitles</span>');
  const nx = nextBadge(it);
  if (nx) b.push(`<span class="b go">${esc(nx)}</span>`);
  if (it.ai?.verdict) b.push(`<span class="b ${it.ai.verdict === 'avoid' ? 'no' : it.ai.verdict === 'watch' ? 'ok' : ''}" title="Gemini check">${esc(VERDICT[it.ai.verdict])}</span>`);
  if (iptvMatch(it)) b.push('<span class="b iptv">On IPTV</span>');
  if (it.metime && !ui.me) b.push('<span class="b mt">Me</span>');
  if (it.myRating != null) b.push(`<span class="b dim">You ${it.myRating}/10</span>`);
  if (it.discussed) b.push('<span class="b dim">Discussed before</span>');
  return b.length ? `<div class="badges">${b.join('')}</div>` : '';
}
const LANG = { en: 'English', ko: 'Korean', ja: 'Japanese', hi: 'Hindi', es: 'Spanish', de: 'German', fr: 'French', tr: 'Turkish', it: 'Italian', da: 'Danish', no: 'Norwegian', sv: 'Swedish', zh: 'Chinese', cn: 'Cantonese', ar: 'Arabic', pt: 'Portuguese', pl: 'Polish', th: 'Thai', ta: 'Tamil', te: 'Telugu', ml: 'Malayalam', nl: 'Dutch', ru: 'Russian', is: 'Icelandic', fi: 'Finnish', he: 'Hebrew', id: 'Indonesian', tl: 'Filipino', ur: 'Urdu' };
export const langName = (c) => LANG[c] || String(c).toUpperCase();

export function provHtml(it) {
  const p = it.prov;
  if (it.myProv?.length) return `<span class="myprov">${icon('play')}${it.myProv.map((n) => (n === 'IPTV' ? esc(n) : `<a href="${esc(serviceLink(n, it))}" target="_blank" rel="noopener">${esc(n)}</a>`)).join(', ')}</span>`;
  if (!p || !p.flat || !p.flat.length) return '';
  const mine = new Set(S.prefs.services);
  const list = [...p.flat].sort((a, b) => (mine.has(b.id) - mine.has(a.id))).slice(0, 4);
  return `<div class="prov">${list.map((x) => `<a href="${esc(serviceLink(x.name, it))}" target="_blank" rel="noopener" title="Open ${esc(x.name)}"><img src="${esc(T.poster(x.logo, 'w92'))}" alt="${esc(x.name)}" loading="lazy"></a>`).join('')}</div>`;
}

// Tapping a service logo opens that service's search for the title. On a
// phone, Android hands the link to the service's app when the app accepts
// such links; otherwise it opens in the browser. Services without a known
// search address open the title's streaming page on TMDB instead.
const SERVICE_SEARCH = [
  [/netflix/i, (q) => `https://www.netflix.com/search?q=${q}`],
  [/amazon|prime video/i, (q) => `https://www.primevideo.com/search?phrase=${q}`],
  [/disney/i, (q) => `https://www.disneyplus.com/search?q=${q}`],
  [/apple tv/i, (q) => `https://tv.apple.com/search?term=${q}`],
  [/crunchyroll/i, (q) => `https://www.crunchyroll.com/search?q=${q}`],
  [/youtube/i, (q) => `https://www.youtube.com/results?search_query=${q}`],
];
export function serviceLink(name, it) {
  const q = encodeURIComponent(it.title || '');
  for (const [re, f] of SERVICE_SEARCH) if (re.test(name)) return f(q);
  if (it.prov?.link) return it.prov.link;
  return `https://www.google.com/search?q=${encodeURIComponent(`watch ${it.title} on ${name}`)}`;
}

// Status buttons plus the Me Time tag. The key sits on the container so the
// buttons work wherever they are drawn (cards, details, search).
export function pillsHtml(it, cls = 'pills') {
  const active = it.list === 'explore' ? it.staged : it.list;
  const b = (l) => `<button class="sb" style="--c:${LISTS[l].c}" data-act="pill" data-list="${l}" aria-pressed="${active === l}" aria-label="${esc(LISTS[l].label)}" title="${esc(LISTS[l].label)}">${icon(LISTS[l].icon)}</button>`;
  const me = `<button class="sb" style="--c:var(--metime)" data-act="metime" aria-pressed="${!!it.metime}" aria-label="Me" title="Me">${icon('metime')}</button>`;
  // Watching, Watched, Me on the left; Not for me in the middle; Next, Later, Archive on the right.
  return `<div class="${cls} srow" data-key="${esc(it.key)}">${b('watching')}${b('watched')}${me}<span class="sdiv" aria-hidden="true"></span>${b('pass')}<span class="sdiv" aria-hidden="true"></span>${b('next')}${b('later')}${b('archived')}</div>`;
}

// Seasons as TMDB lists them, unless you set the real count by hand.
export function getSeasons(it) {
  const base = it.seasons || [];
  const n = Number(it.seasonsN) || 0;
  if (!n) return base;
  return Array.from({ length: n }, (_, i) => base.find((s) => s.n === i + 1) || { n: i + 1 });
}
export function seasonCount(it) { return it.type === 'tv' ? getSeasons(it).length : 0; }
export function seenCount(it) { return it.seen ? Object.keys(it.seen).filter((k) => it.seen[k]).length : 0; }

// Season chips sit on every series card: one tap ticks.
function seasonsHtml(it) {
  if (it.type !== 'tv') return '';
  const list = getSeasons(it), n = list.length, seen = seenCount(it);
  if (!n) return it.tmdb ? '<div class="seas"><span class="shead">Seasons loading…</span></div>' : '';
  const pct = Math.round((Math.min(seen, n) / n) * 100);
  return `<div class="seas"><div class="shead"><span>Seasons ${Math.min(seen, n)} of ${n}</span><span class="prog"><i style="width:${pct}%"></i></span></div><div class="sgrid">${list.map((s) => `<button class="sbtn" data-act="season" data-n="${s.n}" aria-pressed="${!!it.seen?.[s.n]}" aria-label="Season ${s.n}">S${s.n}</button>`).join('')}</div></div>`;
}

export function cardHtml(it, opts = {}) {
  const m = it.list === 'explore' || opts.match || ui.sort === 'match' || !it.list ? matchScore(it, profile) : null;
  const staged = it.list === 'explore' && it.staged;
  const when = opts.when ? `<div class="when">${esc(opts.when)}</div>` : '';
  const genres = genreLabels(it).slice(0, 3).join(' · ');
  const origin = originLabel(it);
  const sn = seasonCount(it);
  const meta = [it.year, it.type === 'tv' ? (sn ? `${sn} ${sn === 1 ? 'season' : 'seasons'}` : 'Series') : 'Movie', origin].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('<span class="dot">·</span>');
  const desc = it.overview ? `<div class="desc"><p class="${ui.openDesc.has(it.key) ? '' : 'clamp'}">${esc(it.overview)}</p>${it.overview.length > 110 ? `<button class="linkbtn" data-act="desc">${ui.openDesc.has(it.key) ? 'Less' : 'More'}</button>` : ''}</div>` : '';
  return `<article class="card${staged ? ' staged' : ''}" data-key="${esc(it.key)}"${staged ? ` style="--stage:${LISTS[staged].c}"` : ''}>
    <button class="poster" data-act="open" aria-label="Open ${esc(it.title)}">${posterHtml(it)}</button>
    <div class="info">
      ${when}
      <h3><button data-act="open">${esc(it.title)}</button></h3>
      <div class="meta">${meta}</div>
      ${genres ? `<div class="genres">${esc(genres)}</div>` : ''}
      ${badgesHtml(it, { match: m })}
      <div class="row2">${thumbsHtml(it)}${bellHtml(it)}${gBtn(it)}<a class="chk" data-act="google" href="${endingLink(it)}" target="_blank" rel="noopener">AI review ${icon('ext')}</a>${provHtml(it)}</div>
    </div>
    ${desc}
    ${seasonsHtml(it)}
    ${pillsHtml(it)}
    ${staged ? `<button class="go1" data-act="go1" aria-label="Move this one now">${icon('arrow')}</button>` : ''}
  </article>`;
}

// Season reminder: when the season that is airing (or announced) has all its
// episodes out, the title moves to Watch Next and a note shows on opening.
export function remindTarget(it) {
  if (it.type !== 'tv' || it.status === 'Ended' || it.status === 'Canceled') return 0;
  if (it.nextEp?.s) return it.nextEp.s;
  const last = Math.max(0, ...(it.seasons || []).map((s) => s.n));
  if (it.status === 'Returning Series' || it.status === 'In Production' || it.status === 'Planned') return last + 1;
  return 0;
}
export function bellHtml(it, big = false) {
  const n = it.remindS || remindTarget(it);
  if (!n) return '';
  const on = !!it.remindS;
  const l = on ? `Reminder on: Season ${n} finishing` : `Remind me when Season ${n} finishes`;
  return big ? `<button class="dbtn bell${on ? ' on' : ''}" data-act="remind" data-key="${esc(it.key)}" aria-pressed="${on}">${icon('bell')}${on ? `Reminder on for Season ${n}` : `Remind me when Season ${n} ends`}</button>`
    : `<button class="th bell" data-act="remind" data-key="${esc(it.key)}" aria-pressed="${on}" aria-label="${l}" title="${l}">${icon('bell')}</button>`;
}
function toggleRemind(key) {
  const it = getItem(key);
  if (!it) return;
  if (it.remindS) { it.remindS = undefined; toast('Season reminder off'); }
  else { const n = remindTarget(it); if (!n) return; it.remindS = n; it.remindDone = undefined; if (!it.list || it.list === 'explore') { it.list = 'later'; it.listAt = now(); it.staged = null; delete it.pool; } toast(`I'll move it to Watch Next when Season ${n} has all its episodes out`); }
  touch(it);
}
const remindBusy = new Set();
export async function checkReminders(force = false) {
  if (!T.hasKey()) return;
  const due = live().filter((i) => i.remindS && i.tmdb && !remindBusy.has(i.key) && (force || !i.remindAt || now() - i.remindAt > 6 * 3600e3));
  const done = [];
  for (const it of due) {
    remindBusy.add(it.key);
    try {
      applyDetails(it, await T.details('tv', it.tmdb, true));
      it.remindAt = now();
      const s = it.remindS;
      const eps = (it.seasons || []).find((x) => x.n === s)?.eps || 0;
      const l = it.lastEp;
      const stillAiring = it.nextEp && it.nextEp.s === s;
      const finished = !stillAiring && l && (l.s > s || (l.s === s && (eps ? l.e >= eps : !it.nextEp)));
      if (finished) {
        it.remindS = undefined; it.remindDone = { s, at: now() };
        if (it.list !== 'watching') { it.list = 'next'; it.listAt = now(); it.staged = null; delete it.pool; }
        it.updatedAt = now(); done.push(`${it.title} season ${s}`);
        notify(`Season ${s} of ${it.title} has all its episodes out. ${it.list === 'watching' ? 'It stays in Watching.' : 'I moved it to Watch Next.'}`, it.key, 'season');
      }
    } catch { /* try again later */ } finally { remindBusy.delete(it.key); }
    await sleep(200);
  }
  if (done.length) { changed(true); render(); toast(done.length === 1 ? `${done[0]} has finished. It's in Watch Next.` : `${done.length} seasons have finished: ${done.join(', ')}. They're in Watch Next.`); }
}

// Messages: season reminders and Check all results stay here until you clear them.
// Kept on this device only.
function inbox() { try { return JSON.parse(lsGet('wp.inbox', '[]')) || []; } catch { return []; } }
function saveInbox(list) { lsSet('wp.inbox', JSON.stringify(list.slice(0, 100))); inboxBadge(); }
export function notify(text, key = '', kind = '') {
  const list = inbox();
  list.unshift({ id: now().toString(36) + Math.random().toString(36).slice(2, 6), at: now(), text: String(text).slice(0, 300), key, kind, read: false });
  saveInbox(list);
}
function inboxBadge() {
  const n = inbox().filter((m) => !m.read).length;
  const b = $('#ibadge');
  if (b) { b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n); }
  const btn = document.querySelector('.inboxbtn');
  if (btn) btn.setAttribute('aria-label', n ? `Messages, ${n} new` : 'Messages');
}
let inboxFresh = new Set();
const inboxView = {
  id: 'inbox',
  title: () => 'Messages',
  html() {
    const list = inbox();
    if (!list.length) return '<div class="empty"><h3>No messages yet</h3><p>Season reminders and Check all results show up here, so you can read them later.</p></div>';
    const when = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return `<div class="inbox">${list.map((m) => `<div class="msg${inboxFresh.has(m.id) ? ' new' : ''}"><div><small>${esc(when(m.at))}${inboxFresh.has(m.id) ? ' · new' : ''}</small><p>${esc(m.text)}</p></div>${m.key && getItem(m.key) ? `<button class="btn small" data-x="iopen" data-k="${esc(m.key)}">Open</button>` : ''}</div>`).join('')}</div><div class="row" style="margin-top:14px"><button class="btn" data-x="iclear">Clear all messages</button></div>`;
  },
  onClick(e, x) {
    if (x?.dataset.x === 'iopen') openDetail(x.dataset.k, true);
    else if (x?.dataset.x === 'iclear') { saveInbox([]); redrawSheet('inbox'); }
  },
};
function openInbox() {
  const list = inbox();
  inboxFresh = new Set(list.filter((m) => !m.read).map((m) => m.id));
  saveInbox(list.map((m) => ({ ...m, read: true })));
  openSheet(inboxView);
}

export function thumbsHtml(it) {
  const r = (v, ic, l, on) => `<button class="th" data-act="vote" data-v="${v}" aria-pressed="${on}" aria-label="${l}" title="${l}">${icon(ic)}</button>`;
  return `<span class="thumbs" data-key="${esc(it.key)}">${r('1', 'heart', 'Loved it', it.vote === 1)}${r('ok', 'meh', 'It was OK', it.vote === 'ok')}${r('-1', 'dn', 'Did not like it', it.vote === -1)}</span>`;
}

// Thumbs up or down teaches Match without moving the title.
export function vote(key, v) {
  const it = getItem(key);
  if (!it) return;
  it.vote = it.vote === v ? undefined : v;
  if (it.vote === 1) for (const k of [...autoTried]) if (k.includes(':loved:')) autoTried.delete(k); // new seed: look again
  if (!it.list) it.list = 'explore';
  touch(it);
  toast(it.vote === 1 ? 'Loved: more like this' : it.vote === -1 ? 'Got it: less like this' : it.vote === 'ok' ? 'OK: noted as seen, no effect on picks' : 'Rating cleared');
}

// Google it: opens Google AI Mode with a short version of your review
// question, filled in for this title.
const TASTE = 'mystery, sci-fi, supernatural, time travel, parallel worlds, conspiracies, secret organisations, survival, apocalyptic settings, creatures, action and big reveals';
export function reviewPrompt(it) {
  const name = `${it.title}${it.year ? ` (${it.year} ${it.type === 'tv' ? 'series' : 'movie'})` : it.type === 'tv' ? ' (series)' : ' (movie)'}`;
  return it.type === 'tv'
    ? `Spoiler-free review of ${name}. Start with what it is: a few paragraphs on the premise, the scale of the world building, the central conflict and roughly what each season covers, with no major twists. Then, across all seasons: ending type (satisfying, open, cliffhanger or cancelled), are the main mysteries resolved, renewal status (confirmed vs rumour), each season's year and gaps, lead cast changes, quality by season, pacing and payoff, fit for a fan of ${TASTE}. Flag if dated. Verdict: Watch, Continue, Wait for next season or Avoid. End with a link to the official trailer.`
    : `Spoiler-free review of ${name}. Start with what it is: a few paragraphs on the premise, the scale of the world and the central conflict, with no major twists. Then: ending (satisfying or open), sequel status (confirmed vs rumour), release year and whether it feels dated, production quality, pacing and payoff, fit for a fan of ${TASTE}. Verdict: Watch or Avoid. End with a link to the official trailer.`;
}
// Plain Google search for the title. On Android it opens in the Google app
// when that app is installed, and in the browser otherwise.
export const searchQuery = (it) => `${it.title}${it.year ? ' ' + it.year : ''} ${it.type === 'tv' ? 'TV series' : 'movie'}`;
export const googleSearchUrl = (it) => `https://www.google.com/search?q=${encodeURIComponent(searchQuery(it))}`;
export const gBtn = (it, cls = 'gbtn') => `<a class="${cls}" data-act="gsearch" data-key="${esc(it.key)}" href="${googleSearchUrl(it)}" target="_blank" rel="noopener" aria-label="Search Google for ${esc(it.title)}" title="Google search">${G_ICON}</a>`;
const G_ICON = '<svg class="gico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" stroke="none" d="M22.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 01-2.2 3.3v2.7h3.6c2.1-1.9 3.2-4.8 3.2-8z"/><path fill="#34A853" stroke="none" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1-3.7 1a6.5 6.5 0 01-6.1-4.5H2.2v2.8A11 11 0 0012 23z"/><path fill="#FBBC05" stroke="none" d="M5.9 14.1a6.5 6.5 0 010-4.2V7.1H2.2a11 11 0 000 9.8z"/><path fill="#EA4335" stroke="none" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 002.2 7.1l3.7 2.8A6.5 6.5 0 0112 5.4z"/></svg>';
function gSearch(key) {
  const it = getItem(key);
  if (!it) return;
  const url = googleSearchUrl(it);
  if (/Android/i.test(navigator.userAgent)) {
    const q = url.replace(/^https:\/\//, '');
    location.href = `intent://${q}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;S.browser_fallback_url=${encodeURIComponent(url)};end`;
    return;
  }
  const w = window.open(url, '_blank'); if (w) { try { w.opener = null; } catch { /* ignore */ } } else location.href = url;
}
export const endingLink = (it) => `https://www.google.com/search?udm=50&q=${encodeURIComponent(reviewPrompt(it))}`;
const AI_MODE = 'https://www.google.com/search?udm=50';

// Copies the review question and opens AI Mode empty, which skips Google's
// check on questions that arrive in a link. If copying is blocked, the
// filled-in link opens instead.
export function googleIt(key) {
  const it = getItem(key);
  if (!it) return;
  const go = (url) => { const w = window.open(url, '_blank'); if (w) { try { w.opener = null; } catch { /* ignore */ } } else location.href = url; };
  let done = false;
  const fallback = () => { if (done) return; done = true; go(endingLink(it)); };
  try {
    navigator.clipboard.writeText(reviewPrompt(it)).then(() => {
      if (done) return; done = true;
      toast('Question copied. Long-press the box in AI Mode and tap Paste.');
      go(AI_MODE);
    }, fallback);
    setTimeout(fallback, 1500);
  } catch { fallback(); }
}

export function redrawCard(key) {
  const it = getItem(key);
  if (!it) return;
  document.querySelectorAll(`.card[data-key="${CSS.escape(key)}"]`).forEach((el) => { el.outerHTML = cardHtml(it, { when: el.querySelector('.when')?.textContent }); });
  observeCards();
}

// Toggles the Me Time tag. A title found in search with no list yet is saved
// to Watch Later so it has a status.
export function toggleMeTime(key) {
  const it = getItem(key);
  if (!it) return;
  it.metime = !it.metime || undefined;
  if (!it.list) { it.list = 'later'; it.addedAt = now(); it.listAt = now(); }
  touch(it);
  toast(it.metime ? 'Added to your Me list' : 'Removed from your Me list');
}

// Seasons: tapping an unticked season ticks it and every season before it;
// tapping a ticked one unticks it and every season after it. The status
// follows: some seasons means Watching, every season of a finished show
// means Watched. On Explore the status is picked for the Move button.
export function tapSeason(key, n) {
  const it = getItem(key);
  if (!it || !seasonCount(it)) return;
  const on = !it.seen?.[n];
  const seen = { ...(it.seen || {}) };
  for (const s of getSeasons(it)) {
    if (on && s.n <= n) seen[s.n] = true;
    if (!on && s.n >= n) delete seen[s.n];
  }
  it.seen = seen;
  const done = seenCount(it), total = seasonCount(it);
  const finished = it.status === 'Ended' || it.status === 'Canceled';
  const want = !done ? null : done >= total && finished ? 'watched' : 'watching';
  if (want && it.list === 'explore') { it.staged = want; touch(it); return 'staged'; }
  if (want && !it.list) { it.list = want; it.addedAt = now(); it.listAt = now(); touch(it); toast(`Added to ${LISTS[want].label}`); return 'moved'; }
  if (want && it.list !== want && it.list !== 'pass' && !(want === 'watching' && it.list === 'watched')) {
    const prev = it.list;
    it.list = want; it.listAt = now(); touch(it);
    toast(`Moved to ${LISTS[want].label}`, () => { it.list = prev; touch(it); render(); });
    return 'moved';
  }
  touch(it);
  return null;
}

// Background fill of genres, themes, seasons and status for saved titles
// that never had details, a few at a time so the app stays quick.
let enriching = false;
async function enrichSaved() {
  if (enriching || !T.hasKey()) return;
  enriching = true;
  try {
    const todo = live().filter((i) => i.tmdb && i.list !== 'explore' && !i.kw).slice(0, 150);
    let n = 0;
    const queue = [...todo];
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (queue.length) {
        const it = queue.shift();
        try { applyDetails(it, await T.details(it.type, it.tmdb)); it.updatedAt = it.updatedAt || now(); n++; } catch { /* skip */ }
        await sleep(150);
      }
    }));
    if (n) { changed(false); profile = buildProfile(Object.values(S.items)); }
  } finally { enriching = false; }
}

// ---------- shell ----------
function renderTabs() {
  const counts = {};
  for (const it of live(ui.mode)) if (inScope(it)) counts[it.list] = (counts[it.list] || 0) + 1;
  const me = document.querySelector('[data-act="me"]');
  if (me) me.setAttribute('aria-pressed', String(ui.me));
  document.body.classList.toggle('me-on', ui.me);
  const sec = sectionOf(ui.tab);
  if (sec === 'lists') ui.lastList = ui.tab; else if (sec === 'explore') ui.lastExplore = ui.tab;
  $('#tabs').hidden = sec === 'tools';
  $('#tabs').innerHTML = SECTIONS[sec].filter((t) => t !== 'tools').map((t) => `<button role="tab" data-tab="${t}" aria-selected="${ui.tab === t}">${esc(TAB_LABEL[t] || LISTS[t].label)}${counts[t] && t !== 'explore' ? ` <span class="n">${counts[t]}</span>` : ''}</button>`).join('');
  const nav = [['lists', 'Lists', 'lists'], ['search', 'Search', 'search'], ['explore', 'Explore', 'explore'], ['tools', 'Tools', 'tools']];
  const bn = $('#bnav');
  if (bn) bn.innerHTML = nav.map(([v, l, ic]) => `<button data-act="nav" data-v="${v}" aria-current="${sec === v ? 'page' : 'false'}"><span>${icon(ic)}</span>${l}</button>`).join('');
  document.querySelectorAll('.mode button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === ui.mode)));
}

export function render() {
  if (!S) return;
  renderTabs();
  lsSet('wp.ui', JSON.stringify({ mode: ui.mode, tab: ui.tab, sort: ui.sort, theme: ui.theme, me: ui.me, table: ui.table }));
  if (ui.tab === 'explore') renderExplore();
  else if (ui.tab === 'upcoming') renderUpcoming();
  else if (ui.tab === 'tools') renderTools();
  else renderList();
  observeCards();
}

// Text filter looks at title, note, genres, country and language.
function haystack(it) { const o = originKey(it); return [it.title, it.originalTitle, it.note, genreLabels(it).join(' '), originLabel(it), o ? originName(o, 'tv') + ' ' + originName(o, 'movie') : '', (it.kw || []).join(' ')].join(' ').toLowerCase(); }

function filtered(items) {
  const q = ui.q.trim().toLowerCase();
  return items.filter((it) => (!q || haystack(it).includes(q))
    && (!ui.hindi || it.audio === 'hindi') && (!ui.iptv || iptvMatch(it))
    && (!ui.hideCanceled || it.status !== 'Canceled')
    && (!ui.origin || originKey(it) === ui.origin)
    && (!ui.safe || safeToStart(it))
    && (!ui.genre || genreLabels(it).includes(ui.genre))
    && (!ui.themeF || themesOf(it).includes(ui.themeF))
    );
}

function sortItems(items, how) {
  const by = {
    recent: (a, b) => (b.listAt || b.addedAt || 0) - (a.listAt || a.addedAt || 0),
    match: (a, b) => matchScore(b, profile) - matchScore(a, profile),
    rating: (a, b) => (bestRating(b) ?? 0) - (bestRating(a) ?? 0),
    title: (a, b) => (a.title || '').localeCompare(b.title || ''),
    year: (a, b) => (b.year || 0) - (a.year || 0),
  };
  return items.sort(by[how] || by.recent);
}

// Chips built from what is in the list: languages and genres with counts.
function chipRows(base, panel = false) {
  const langs = new Map(), genres = new Map(), themes = new Map();
  for (const it of base) {
    for (const t of themesOf(it)) themes.set(t, (themes.get(t) || 0) + 1);
    const o = originKey(it);
    if (o) langs.set(o, (langs.get(o) || 0) + 1);
    for (const g of genreLabels(it)) genres.set(g, (genres.get(g) || 0) + 1);
  }
  const top = (m) => [...m].sort((x, y) => y[1] - x[1]);
  const quick = [['fSafe', 'Safe to start', ui.safe], ['fHindi', 'Hindi audio', ui.hindi], ['fIptv', 'On my IPTV', ui.iptv], ['fCanceled', 'Hide canceled', ui.hideCanceled]];
  const mt = false ? `<div class="chips scroll">${[['', 'All'], ['next', 'Watch Next'], ['watching', 'Watching'], ['later', 'Watch Later'], ['watched', 'Watched'], ['explore', 'Not sorted']].map(([v, l]) => `<button class="chip" data-act="mt" data-v="${v}" aria-pressed="${ui.mt === v}">${l}</button>`).join('')}</div>` : '';
  const H = (t) => (panel ? `<h4 class="fh">${t}</h4>` : '');
  const wrap = panel ? 'chips wrap' : 'chips scroll';
  const themeRow = top(themes).filter(([t]) => ui.themeF === t || ![...genres.keys()].join(' ').toLowerCase().includes(themeLabel(t).toLowerCase()));
  return `${mt}${H('Quick')}<div class="${wrap}">${quick.map(([a, l, on]) => `<button class="chip" data-act="${a}" aria-pressed="${on}">${l}</button>`).join('')}</div>
    ${langs.size ? `${H('From')}<div class="${wrap}">${top(langs).map(([c, n]) => `<button class="chip" data-act="fOrigin" data-v="${esc(c)}" aria-pressed="${ui.origin === c}">${esc(originName(c, ui.mode))} <small>${n}</small></button>`).join('')}</div>` : ''}
    ${genres.size ? `${H('Genre')}<div class="${wrap}">${top(genres).map(([g, n]) => `<button class="chip" data-act="fGenre" data-v="${esc(g)}" aria-pressed="${ui.genre === g}">${esc(g)} <small>${n}</small></button>`).join('')}</div>` : ''}
    ${themeRow.length ? `${H('Themes')}<div class="${wrap}">${themeRow.map(([t, n]) => `<button class="chip" data-act="fTheme" data-v="${esc(t)}" aria-pressed="${ui.themeF === t}">${esc(themeLabel(t))} <small>${n}</small></button>`).join('')}</div>` : ''}`;
}

function toolbarHtml(base) {
  return `<div class="toolbar">
    <input class="field filter" type="search" id="filterQ" placeholder="Search this list: title, genre, Korean…" value="${esc(ui.q)}" aria-label="Search this list">
    <select class="field" id="sortSel" aria-label="Sort">
      ${[['recent', 'Recently moved'], ['match', 'Best match'], ['rating', 'Highest rated'], ['year', 'Newest'], ['title', 'Title']].map(([v, l]) => `<option value="${v}"${ui.sort === v ? ' selected' : ''}>${l}</option>`).join('')}
    </select>
    <button class="btn${filterCount() ? ' fbtn-on' : ''}" data-act="openFilters">${icon('filter')}Filters${filterCount() ? ` <span class="fc">${filterCount()}</span>` : ''}</button>
    <button class="btn" data-act="checkAll">${icon('refresh')}Check all</button>
    <button class="btn" data-act="surprise" aria-label="Surprise me" title="Surprise me">${icon('shuffle')}</button>
    <button class="btn" data-act="table" aria-pressed="${ui.table}">${ui.table ? 'Cards' : 'Table'}</button>
  </div>${activeFilters(base)}`;
}

// Filters: one button opens a panel; what's on shows as chips you can tap to remove.
function filterCount() { return [ui.safe, ui.hindi, ui.iptv, ui.hideCanceled, ui.origin, ui.genre, ui.themeF].filter(Boolean).length; }
function activeFilters(base) {
  const on = [];
  if (ui.safe) on.push(['fSafe', '', 'Safe to start']);
  if (ui.hindi) on.push(['fHindi', '', 'Hindi audio']);
  if (ui.iptv) on.push(['fIptv', '', 'On my IPTV']);
  if (ui.hideCanceled) on.push(['fCanceled', '', 'Hide cancelled']);
  if (ui.origin) on.push(['fOrigin', ui.origin, originName(ui.origin, ui.mode)]);
  if (ui.genre) on.push(['fGenre', ui.genre, ui.genre]);
  if (ui.themeF) on.push(['fTheme', ui.themeF, themeLabel(ui.themeF)]);
  void base;
  return on.length ? `<div class="chips scroll fon">${on.map(([a, v, l]) => `<button class="chip on" data-act="${a}" data-v="${esc(v)}" aria-label="Remove filter ${esc(l)}">${esc(l)} ×</button>`).join('')}</div>` : '';
}
const filterView = {
  id: 'filters',
  title: () => 'Filters',
  html() {
    const base = listBase();
    const n = filtered(base).length;
    return `<div class="fpanel">${chipRows(base, true)}<div class="row fpbtns"><button class="btn" data-act="clearF">Clear all</button><button class="btn primary" data-x="fDone">Show ${n} ${n === 1 ? 'title' : 'titles'}</button></div></div>`;
  },
  onClick(e, x) { if (x?.dataset.x === 'fDone') closeSheet(); },
};

const ago = (t) => { if (!t) return 'Never'; const d = Math.floor((now() - t) / 864e5); return d < 1 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`; };
function tableHtml(items) {
  const row = (it) => {
    const st = statusInfo(it);
    const n = seasonCount(it);
    const end = it.ending ? ENDINGS[it.ending].replace(/ ending$/, '') + (it.endingSrc === 'ai' ? ' (Gemini)' : '') : '';
    return `<tr data-key="${esc(it.key)}"><td class="name"><button data-act="open">${esc(it.title)}</button><small>${it.year || ''}</small></td><td>${st ? `<span class="b ${st.c}">${esc(st.t)}</span>` : ''}</td><td>${n ? `${Math.min(seenCount(it), n)} of ${n}` : ''}</td><td>${esc(nextText(it))}</td><td>${esc(end)}</td><td>${it.ai?.verdict ? esc(VERDICT[it.ai.verdict].replace('Verdict: ', '')) : ''}</td><td>${it.imdbRating != null ? 'IMDb ' + it.imdbRating.toFixed(1) : it.tmdbRating != null ? 'TMDB ' + it.tmdbRating.toFixed(1) : ''}</td><td>${ago(it.checkedAt)}</td></tr>`;
  };
  return `<div class="scroll tablewrap"><table class="wt"><thead><tr><th class="name">Title</th><th>Status</th><th>Seasons</th><th>Next</th><th>Ending</th><th>Verdict</th><th>Rating</th><th>Checked</th></tr></thead><tbody>${items.map(row).join('')}</tbody></table></div><p class="hint">Status, seasons and next dates come from TMDB. Ending and verdict come from your Gemini check, or from what you set yourself. Tap a title to open it.</p>`;
}

// Tools: the jobs you do now and then, in one place.
function renderTools() {
  const counts = {};
  for (const it of live(ui.mode)) if (inScope(it)) counts[it.list] = (counts[it.list] || 0) + 1;
  const tile = (act, sec, ic, l, sub) => `<button class="tool" data-act="${act}"${sec ? ` data-sec="${sec}"` : ''}><span class="ti">${icon(ic)}</span><span><b>${l}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
  const lists = SECTIONS.lists.map((l) => `<button class="tool" data-act="checkList" data-v="${l}"><span class="ti" style="color:${LISTS[l].c}">${icon(LISTS[l].icon)}</span><span><b>Check ${esc(LISTS[l].label)}</b><small>${counts[l] || 0} ${ui.mode === 'tv' ? 'series' : 'movies'}</small></span></button>`).join('');
  main().innerHTML = `<div class="toolsp">
    <h2>Check a list</h2><p class="hint">Refreshes status and next-season dates from TMDB, and asks Gemini how each title ends.</p><div class="tgrid">${lists}</div>
    <h2>Teach Match</h2><div class="tgrid"><button class="tool" data-act="rate" data-v="watched"><span class="ti" style="color:#ff8fb1">${icon('heart')}</span><span><b>Rate what you watched</b><small>${rateQueue('watched').length} not rated yet</small></span></button><button class="tool" data-act="rate" data-v="later"><span class="ti" style="color:var(--later)">${icon('later')}</span><span><b>Sort Watch Later</b><small>One title at a time</small></span></button></div>
    <h2>Import</h2><div class="tgrid">${tile('settings', 'netflix', 'play', 'Netflix history', 'Your viewing history file')}${tile('settings', 'import', 'lists', 'IMDb lists', 'Ratings, watchlist, lists')}${tile('settings', 'bulk', 'later', 'Paste a list', 'From an article or notes')}${tile('settings', 'iptv', 'watching', 'IPTV playlist', 'Only the title names are kept')}</div>
    <h2>Keys and services</h2><div class="tgrid">${tile('settings', 'tmdb', 'explore', 'TMDB key', T.hasKey() ? 'Saved' : 'Needed')}${tile('settings', 'omdb', 'watched', 'IMDb ratings', Omdb.hasKey?.() ? 'Saved' : 'Optional')}${tile('settings', 'gemini', 'meh', 'Ending check', Gemini.hasKey() ? 'Gemini key saved' : 'Optional')}${tile('settings', 'explore', 'filter', 'My services', '')}</div>
    <h2>Backup and sync</h2><div class="tgrid">${tile('settings', 'backup', 'archived', 'Backup', 'Save a copy of your lists')}${tile('settings', 'sync', 'refresh', 'Sync', 'Phone and laptop')}${tile('settings', '', 'tools', 'All settings', `Version ${VERSION}`)}</div>
  </div>`;
}

function listBase() {
  const all = live(ui.mode);
  return all.filter((i) => i.list === ui.tab && inScope(i));
}

function renderList() {
  const base = listBase();
  const items = sortItems(filtered(base), ui.sort);
  const L = LISTS[ui.tab];
  const what = ui.mode === 'tv' ? 'series' : 'movies';
  const tip = ui.me ? 'Your Me list is on. Tap Me on any card to add a title to it, or turn Me off at the top to see everything else.' : ui.tab === 'pass' ? 'Titles you mark Not for me stay here and never come back in Explore.' : ui.tab === 'watched' || ui.tab === 'later' ? 'Import your IMDb lists, or file titles from Explore with the buttons on each card.' : 'File titles here from Explore or search with the buttons on each card.';
  const empty = `<div class="empty"><h3>No ${what} in ${esc(L.label)} yet</h3><p>${tip}</p><div class="row"><button class="btn primary" data-act="tab" data-tab="explore">Go to Explore</button><button class="btn" data-act="settings" data-sec="import">Import lists</button></div></div>`;
  const filteredOn = ui.q || ui.hindi || ui.iptv || ui.hideCanceled || ui.safe || ui.origin || ui.genre || ui.themeF || ui.mt;
  main().innerHTML = (base.length ? toolbarHtml(base) : '') + (items.length
    ? `<p class="hint">${items.length} ${items.length === 1 ? 'title' : 'titles'}${filteredOn ? ` · <button class="linkbtn" data-act="clearF">Clear filters</button>` : ''}</p>${ui.table ? tableHtml(items.slice(0, ui.show)) : `<div class="grid">${items.slice(0, ui.show).map((i) => cardHtml(i)).join('')}</div>`}${items.length > ui.show ? `<div class="more"><button class="btn" data-act="more">Show more (${items.length - ui.show})</button></div>` : ''}`
    : (filteredOn ? '<div class="empty"><h3>Nothing matches these filters</h3><div class="row"><button class="btn" data-act="clearF">Clear filters</button></div></div>' : empty));
}

// ---------- Explore ----------
const exploreChips = () => [['foryou', 'For you'], ['loved', 'Because you loved'], ['new', 'New this year'], ['toprated', 'Top rated'], ['trending', 'Trending'], ...THEMES.map((t) => [t.id, t.label])];
const poolKey = () => `${ui.mode}:${ui.theme}:${S.prefs.exploreOrigin || ''}:${ui.mode === 'tv' && S.prefs.exploreDone ? 'done' : ''}`;

function renderExplore() {
  const pool = live(ui.mode).filter((i) => i.list === 'explore' && i.pool === poolKey());
  const items = pool.sort((a, b) => matchScore(b, profile) - matchScore(a, profile));
  const stagedN = live().filter((i) => i.list === 'explore' && i.staged).length;
  const top = items.find((i) => !i.staged && i.backdrop);
  const chips = `<div class="toolbar"><select class="field" id="exOrigin" aria-label="Where it is from">${EXPLORE_ORIGINS.map(([v, l]) => `<option value="${v}"${(S.prefs.exploreOrigin || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>${ui.mode === 'tv' ? `<button class="chip" data-act="exDone" aria-pressed="${!!S.prefs.exploreDone}">Completed only</button>` : ''}${rateQueue('watched').length ? `<button class="btn ratebtn" data-act="rate">${icon('heart')}Rate ${rateQueue('watched').length} watched</button>` : ''}<div class="chips scroll">${exploreChips().map(([id, l]) => `<button class="chip" data-act="theme" data-theme="${id}" aria-pressed="${ui.theme === id}">${esc(l)}</button>`).join('')}</div></div>`;
  const sweep = stagedN ? `<div class="sweep"><button class="btn primary" data-act="sweep">Move categorized (${stagedN}) ${icon('arrow')}</button></div>` : '';
  let body;
  if (!T.hasKey()) {
    body = `<div class="empty"><h3>Add your TMDB key to fill Explore</h3><p>Explore, posters, search and streaming availability come from TMDB. Your key stays on this device.</p><div class="row"><button class="btn primary" data-act="settings" data-sec="tmdb">Add TMDB key</button><button class="btn" data-act="settings" data-sec="import">Import IMDb lists</button></div></div>`;
  } else if (!items.length && ui.theme === 'loved' && !lovedSeeds(ui.mode).length) {
    body = `<div class="empty"><h3>Mark a few titles Loved first</h3><p>Tap the heart on titles you loved, or use Rate what you watched. This row then fills with titles like them.</p><div class="row"><button class="btn primary" data-act="rate">${icon('heart')}Rate what you watched</button></div></div>`;
  } else if (!items.length) {
    body = exploreBusy ? '<p class="loading">Finding titles for you…</p>' : `<div class="empty"><h3>No new picks here</h3><p>Try another chip, or allow more services in Settings.</p><div class="row"><button class="btn" data-act="refill">${icon('refresh')}Try again</button></div></div>`;
  } else {
    const hero = top ? `<section class="hero">${S.prefs.showPosters !== false ? `<img src="${esc(T.poster(top.backdrop, 'w1280'))}" alt="" onerror="this.remove()">` : ''}<div class="in"><div class="kick">${matchScore(top, profile)}% match · ${esc(genreLabels(top).slice(0, 2).join(', '))}${top.lang && top.lang !== 'en' ? ' · ' + esc(langName(top.lang)) : ''}</div><h2>${esc(top.title)}</h2><p>${esc(top.overview || '')}</p><div class="row"><button class="btn primary" data-act="open" data-key="${esc(top.key)}">Details</button><button class="btn" data-act="pill" data-list="next" data-key="${esc(top.key)}">${icon('next')}Watch next</button></div></div></section>` : '';
    body = hero + `<p class="hint">Tap a button on each card to sort it, then move them all at once. ${S.prefs.onlyMyServices && S.prefs.services.length ? 'Showing titles on your services in ' + esc(S.prefs.region) + '.' : ''}</p><div class="grid">${items.map((i) => cardHtml(i, i.because ? { when: `Because you loved ${i.because}` } : {})).join('')}</div><div class="more"><button class="btn" data-act="newpicks">${icon('refresh')}New picks</button></div>`;
  }
  main().innerHTML = chips + sweep + body;
  // Fetch more automatically only once per filter until something new arrives,
  // so a filter with few results can't keep refetching and freeze the app.
  const pk = poolKey();
  if (T.hasKey() && items.filter((i) => !i.staged).length < 18 && !exploreBusy && !autoTried.has(pk) && !(ui.theme === 'loved' && !lovedSeeds(ui.mode).length)) refill(false, true);
}

function cursorAll() { try { return JSON.parse(lsGet('wp.cursor', '{}')) || {}; } catch { return {}; } }

async function themeKeywords(themeId) {
  const th = THEMES.find((t) => t.id === themeId);
  if (!th) return [];
  const cache = cursorAll().__kw || {};
  if (cache[themeId]) return cache[themeId];
  const ids = [];
  for (const q of th.q) {
    try {
      const r = await T.searchKeyword(q);
      const hit = (r.results || []).find((k) => k.name.toLowerCase() === q) || (r.results || [])[0];
      if (hit) ids.push(hit.id);
    } catch { /* skip */ }
  }
  const all = cursorAll(); all.__kw = { ...(all.__kw || {}), [themeId]: ids }; lsSet('wp.cursor', JSON.stringify(all));
  return ids;
}

async function exploreQuery(mode, theme) {
  const p = S.prefs;
  const q = { sort_by: 'popularity.desc', 'vote_average.gte': p.minRating, 'vote_count.gte': mode === 'tv' ? 120 : 400, without_genres: DISCOVER_WITHOUT[mode].join(','), include_adult: 'false', watch_region: p.region };
  if (theme === 'foryou') q.with_genres = DISCOVER_GENRES[mode].join('|');
  else if (theme === 'new') { q.with_genres = DISCOVER_GENRES[mode].join('|'); q[mode === 'tv' ? 'first_air_date.gte' : 'primary_release_date.gte'] = localDate(addDays(new Date(), -365)); q['vote_count.gte'] = 20; q['vote_average.gte'] = Math.min(p.minRating, 6.8); }
  else if (theme === 'toprated') { q.sort_by = 'vote_average.desc'; q['vote_count.gte'] = mode === 'tv' ? 500 : 2000; q.with_genres = DISCOVER_GENRES[mode].join('|'); }
  else if (THEMES.find((t) => t.id === theme)?.g?.[mode]) { q.with_genres = THEMES.find((t) => t.id === theme).g[mode].join(','); q['vote_count.gte'] = mode === 'tv' ? 60 : 200; }
  else { const kw = await themeKeywords(theme); if (!kw.length) return null; q.with_keywords = kw.join('|'); q['vote_count.gte'] = mode === 'tv' ? 40 : 150; q['vote_average.gte'] = Math.min(p.minRating, 6.8); }
  if (p.exploreOrigin) q.with_origin_country = p.exploreOrigin === 'CN' ? 'CN|TW|HK' : p.exploreOrigin;
  if (mode === 'tv' && p.exploreDone) q.with_status = '3';
  if (p.onlyMyServices && p.services.length) { q.with_watch_providers = p.services.join('|'); q.with_watch_monetization_types = 'flatrate|free|ads'; }
  return q;
}

let exploreBusy = false;
const autoTried = new Set();
export async function refill(advance = false, auto = false) {
  if (exploreBusy || !T.hasKey()) return;
  exploreBusy = true;
  const mode = ui.mode, theme = ui.theme, pk = poolKey();
  if (auto) autoTried.add(pk);
  if (theme === 'loved') { try { await fillLoved(mode, pk, advance); } catch (e) { toast(e.message || 'Explore could not load.'); } finally { exploreBusy = false; if (ui.tab === 'explore' && ui.mode === mode && ui.theme === theme) render(); } return; }
  try {
    const q = theme === 'trending' ? { trending: 1 } : await exploreQuery(mode, theme);
    if (!q) { toast('That theme is not available right now.'); return; }
    const sig = JSON.stringify(q);
    const all = cursorAll();
    let cur = all[pk] && all[pk].sig === sig ? all[pk] : { sig, page: 0, total: 99 };
    let added = 0, tries = 0;
    const need = advance ? 20 : 24 - live(mode).filter((i) => i.list === 'explore' && i.pool === pk && !i.staged).length;
    while (added < need && cur.page < cur.total && tries < 6) {
      tries++; cur.page++;
      const r = theme === 'trending' ? await T.get(`/trending/${mode}/week`, { page: cur.page }, 6 * 3600e3) : await T.discover(mode, { ...q, page: cur.page });
      cur.total = Math.min(r.total_pages || 1, 50);
      for (const res of r.results || []) {
        if (theme === 'trending' && S.prefs.exploreOrigin && originKey(fromTmdb(res, mode)) !== S.prefs.exploreOrigin) continue;
        if (theme === 'trending' && ((res.vote_average || 0) < S.prefs.minRating - 0.5 || (res.genre_ids || []).every((g) => DISCOVER_WITHOUT[mode].includes(g)))) continue;
        const it = fromTmdb(res, mode);
        const ex = S.items[it.key];
        if (ex && !ex.deleted && ex.list !== 'explore') continue;
        if (ex && !ex.deleted && ex.list === 'explore') { ex.pool = pk; continue; }
        if (live(mode).some((x) => x.imdb && !x.tmdb && normEq(x, it))) continue;
        S.items[it.key] = { ...it, list: 'explore', pool: pk, addedAt: now() };
        added++;
      }
    }
    if (added > 0) autoTried.delete(pk);
    if (cur.page >= cur.total) cur.page = cur.total;
    all[pk] = cur; lsSet('wp.cursor', JSON.stringify(all));
    changed(false);
  } catch (e) { toast(e.message || 'Explore could not load.'); }
  finally { exploreBusy = false; if (ui.tab === 'explore' && ui.mode === mode && ui.theme === theme) render(); }
}
// Because you loved: TMDB's recommendations for the titles you marked Loved
// (or rated 8+ on IMDb), ranked by how many of them point to the same title.
export const lovedSeeds = (mode) => live(mode).filter((i) => i.tmdb && (i.vote === 1 || (i.vote == null && i.list === 'watched' && i.myRating >= 8))).sort((a, b) => (b.vote === 1) - (a.vote === 1) || (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 25);
async function fillLoved(mode, pk, advance) {
  const seeds = lovedSeeds(mode);
  if (!seeds.length) return;
  const all = cursorAll();
  const cur = all[pk] && all[pk].sig === 'loved' ? all[pk] : { sig: 'loved', page: 0, total: 3 };
  if (cur.page >= cur.total && !advance) return;
  cur.page = Math.min(cur.page + 1, cur.total);
  const cand = new Map();
  for (const sd of seeds) {
    try {
      const r = await T.get(`/${mode}/${sd.tmdb}/recommendations`, { page: cur.page }, 7 * 24 * 3600e3);
      for (const res of r.results || []) {
        const c = cand.get(res.id) || { res, n: 0, from: [] };
        c.n++; if (c.from.length < 2) c.from.push(sd.title);
        cand.set(res.id, c);
      }
    } catch (e) { if (e.status === 401) throw e; }
  }
  let added = 0;
  for (const c of [...cand.values()].sort((a, b) => b.n - a.n || (b.res.vote_average || 0) - (a.res.vote_average || 0))) {
    if (added >= 30) break;
    const it = fromTmdb(c.res, mode);
    if ((c.res.vote_count || 0) < 30) continue;
    const ex = S.items[it.key];
    const because = c.from.join(' and ');
    if (ex && !ex.deleted && ex.list !== 'explore') continue;
    if (ex && !ex.deleted) { ex.pool = pk; ex.because = because; continue; }
    S.items[it.key] = { ...it, list: 'explore', pool: pk, because, addedAt: now() };
    added++;
  }
  all[pk] = cur; lsSet('wp.cursor', JSON.stringify(all));
  if (added) autoTried.delete(pk);
  changed(false);
}

function normEq(a, b) { return (a.title || '').toLowerCase() === (b.title || '').toLowerCase() && (!a.year || !b.year || Math.abs(a.year - b.year) <= 1); }

function updateSweep() {
  if (ui.tab !== 'explore') return;
  const n = live().filter((i) => i.list === 'explore' && i.staged).length;
  const sw = document.querySelector('.sweep');
  if (n && sw) sw.querySelector('button').innerHTML = `Move categorized (${n}) ${icon('arrow')}`;
  else render();
}

function sweep() {
  const staged = live().filter((i) => i.list === 'explore' && i.staged);
  if (!staged.length) return;
  const moves = staged.map((i) => [i, i.staged]);
  for (const [i, l] of moves) { i.list = l; i.staged = null; i.listAt = now(); i.addedAt = i.addedAt || now(); i.updatedAt = now(); delete i.pool; }
  changed(true); render();
  toast(`Moved ${moves.length} ${moves.length === 1 ? 'title' : 'titles'}`, () => { for (const [i, l] of moves) { i.list = 'explore'; i.staged = l; i.pool = poolKey(); i.updatedAt = now(); } changed(true); render(); });
}

function newPicks() {
  const pk = poolKey();
  autoTried.delete(pk);
  for (const it of live(ui.mode)) if (it.list === 'explore' && it.pool === pk && !it.staged && !it.discussed && !it.note && !it.metime && !it.audio && !it.ending && !seenCount(it)) delete S.items[it.key];
  changed(false);
  render();
  refill(true);
}

// ---------- Upcoming ----------
const upCache = {};
function renderUpcoming() {
  const mode = ui.mode;
  if (!T.hasKey()) { main().innerHTML = `<div class="empty"><h3>Add your TMDB key to see what is coming</h3><div class="row"><button class="btn primary" data-act="settings" data-sec="tmdb">Add TMDB key</button></div></div>`; return; }
  const c = upCache[mode];
  if (!c) { main().innerHTML = '<p class="loading">Checking new episodes and release dates…</p>'; loadUpcoming(mode); return; }
  const groups = new Map();
  for (const e of c.entries) {
    const d = parseDay(e.date);
    const g = d ? d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : 'Coming back, date not announced';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(e);
  }
  const html = [...groups].map(([g, es]) => `<h2 class="month">${esc(g)}</h2><div class="grid">${es.map((e) => cardHtml(getItem(e.key) || e.item, { when: e.label })).join('')}</div>`).join('');
  main().innerHTML = `<div class="toolbar"><p class="hint" style="margin:0;flex:1">${mode === 'tv' ? 'New episodes of shows in your lists, then new series in your genres, for the next 12 months.' : 'Movies from your lists and new releases in your genres, for the next 12 months.'}</p><button class="btn small" data-act="upRefresh">${icon('refresh')}Refresh</button></div>` + (html || '<div class="empty"><h3>Nothing dated in the next 12 months yet</h3></div>');
}

async function loadUpcoming(mode) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const until = addDays(today, 365);
  const inRange = (s) => { const d = parseDay(s); return d && d >= today && d <= until; };
  const entries = [];
  try {
    const tracked = live(mode).filter((i) => ['next', 'watching', 'later', 'watched', 'archived'].includes(i.list) && inScope(i) && i.tmdb);
    await Promise.all(tracked.map(async (it) => {
      if (mode === 'tv' && (it.status === 'Ended' || it.status === 'Canceled')) return;
      if (mode === 'movie' && it.status === 'Released') return;
      try {
        const d = await T.details(mode, it.tmdb);
        applyDetails(it, d);
        if (mode === 'tv') {
          const n = d.next_episode_to_air;
          if (n && inRange(n.air_date)) entries.push({ date: n.air_date, key: it.key, label: `${fmtDay(n.air_date)} · Season ${n.season_number}, episode ${n.episode_number}${n.episode_number === 1 ? ' · season premiere' : ''}`, mine: true });
          else if (!n && d.status === 'Returning Series' && ['watched', 'watching'].includes(it.list)) entries.push({ date: '', key: it.key, label: 'Renewed, no date yet', mine: true });
        } else if (inRange(d.release_date)) entries.push({ date: d.release_date, key: it.key, label: fmtDay(d.release_date) + ' · release', mine: true });
      } catch { /* skip one */ }
    }));
    const q = { sort_by: 'popularity.desc', with_genres: DISCOVER_GENRES[mode].join('|'), without_genres: DISCOVER_WITHOUT[mode].join(','), include_adult: 'false' };
    if (mode === 'tv') { q['first_air_date.gte'] = localDate(today); q['first_air_date.lte'] = localDate(until); }
    else { q['primary_release_date.gte'] = localDate(today); q['primary_release_date.lte'] = localDate(until); }
    for (let page = 1; page <= 2; page++) {
      const r = await T.discover(mode, { ...q, page });
      for (const res of r.results || []) {
        const it = fromTmdb(res, mode);
        if (!it.date || !inRange(it.date) || entries.some((e) => e.key === it.key)) continue;
        const ex = getItem(it.key);
        const item = ex || it;
        if (!ex) temp.set(it.key, { ...it, list: null });
        entries.push({ date: it.date, key: it.key, item, label: `${fmtDay(it.date)} · ${mode === 'tv' ? 'new series' : 'new release'}` });
      }
    }
    changed(false);
  } catch (e) { toast(e.message || 'Could not load upcoming dates.'); }
  entries.sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || a.date.localeCompare(b.date) || (b.mine ? 1 : 0) - (a.mine ? 1 : 0));
  upCache[mode] = { at: now(), entries };
  if (ui.tab === 'upcoming' && ui.mode === mode) render();
}

// Copies the useful parts of a TMDB details answer onto an item.
export function applyDetails(it, d) {
  if (!d) return;
  it.status = d.status || it.status;
  if (d.external_ids?.imdb_id && !it.imdb) it.imdb = d.external_ids.imdb_id;
  if (d.imdb_id && !it.imdb) it.imdb = d.imdb_id;
  it.poster = it.poster || d.poster_path; it.backdrop = d.backdrop_path || it.backdrop;
  if (d.genres?.length) { it.genres = d.genres.map((g) => g.id); it.tags = tagsFromIds(it.genres); }
  it.overview = d.overview || it.overview;
  it.tmdbRating = d.vote_average ? Math.round(d.vote_average * 10) / 10 : it.tmdbRating;
  it.lang = d.original_language || it.lang;
  it.country = d.origin_country?.[0] || d.production_countries?.[0]?.iso_3166_1 || it.country;
  if (it.type === 'tv') {
    it.seasons = (d.seasons || []).filter((s) => s.season_number > 0).map((s) => ({ n: s.season_number, eps: s.episode_count, air: s.air_date, name: s.name }));
    it.lastAir = d.last_air_date || it.lastAir;
    it.lastEp = d.last_episode_to_air ? { date: d.last_episode_to_air.air_date, s: d.last_episode_to_air.season_number, e: d.last_episode_to_air.episode_number } : null;
    it.nextEp = d.next_episode_to_air ? { date: d.next_episode_to_air.air_date, s: d.next_episode_to_air.season_number, e: d.next_episode_to_air.episode_number } : null;
    it.runtime = (d.episode_run_time || [])[0] || it.runtime;
  } else it.runtime = d.runtime || it.runtime;
  const pr = d['watch/providers']?.results?.[S.prefs.region];
  const all = d['watch/providers']?.results || {};
  it.provElse = null;
  if (!(pr?.flatrate || []).length) for (const rg of ['AE', 'US', 'GB', 'IN']) { const f = all[rg]?.flatrate || []; if (f.length) { it.provElse = { region: rg, names: f.map((x) => x.provider_name).slice(0, 4) }; break; } }
  it.prov = { at: now(), link: pr?.link || '', flat: (pr?.flatrate || []).concat(pr?.free || [], pr?.ads || []).map((x) => ({ id: x.provider_id, name: x.provider_name, logo: x.logo_path })), rent: (pr?.rent || []).map((x) => ({ id: x.provider_id, name: x.provider_name, logo: x.logo_path })), buy: (pr?.buy || []).map((x) => ({ id: x.provider_id, name: x.provider_name, logo: x.logo_path })) };
  const vids = d.videos?.results || [];
  const tr = vids.find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) || vids.find((v) => v.site === 'YouTube' && v.type === 'Trailer') || vids.find((v) => v.site === 'YouTube' && v.type === 'Teaser');
  it.trailer = tr ? tr.key : null;
  it.recs = (d.recommendations?.results || []).slice(0, 14).map((r) => fromTmdb(r, it.type));
  it.kw = (d.keywords?.results || d.keywords?.keywords || []).map((k) => cleanKw(k.name)).filter(Boolean).slice(0, 15);
  it.detailAt = now();
}

// IMDb rating through OMDb, at most once every two weeks per title.
const omdbBusy = new Set();
let omdbWarned = false;
export async function fillImdb(it, { force = false } = {}) {
  if (!Omdb.hasKey() || !it || !it.imdb || omdbBusy.has(it.imdb)) return false;
  if (!force && it.imdbAt && now() - it.imdbAt < 14 * 864e5) return false;
  omdbBusy.add(it.imdb);
  try {
    const r = await Omdb.lookup(it.imdb, { fresh: force });
    if (!r) return false;
    const cur = getItem(it.key) || it;
    if (r.rating != null) cur.imdbRating = r.rating;
    cur.imdbAt = now();
    if (S.items[cur.key] && !S.items[cur.key].deleted) { cur.updatedAt = cur.updatedAt || now(); changed(false); }
    return true;
  } catch (e) {
    if (!omdbWarned && (e.code === 'limit' || e.code === 'key')) { omdbWarned = true; toast(e.message); }
    return false;
  } finally { omdbBusy.delete(it.imdb); }
}

// Fills status, seasons, streaming logos and the IMDb rating for cards as
// they scroll into view.
let io;
export function observeCards() {
  if (!('IntersectionObserver' in window) || (!T.hasKey() && !Omdb.hasKey())) return;
  io ||= new IntersectionObserver((ents) => {
    for (const e of ents) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const it = getItem(e.target.dataset.key);
      if (!it) continue;
      const needTmdb = T.hasKey() && it.tmdb && !(it.detailAt && now() - it.detailAt < 3 * 864e5);
      (needTmdb ? T.details(it.type, it.tmdb).then((d) => { applyDetails(it, d); changed(false); }) : Promise.resolve())
        .catch(() => {})
        .then(() => fillImdb(it))
        .then((gotImdb) => { if (needTmdb || gotImdb) redrawCardSoft(it.key); })
        .catch(() => {});
    }
  }, { rootMargin: '200px' });
  document.querySelectorAll('.card[data-key]').forEach((c) => io.observe(c));
}

function redrawCardSoft(key) {
  const it = getItem(key);
  if (!it) return;
  document.querySelectorAll(`.card[data-key="${CSS.escape(key)}"]`).forEach((el) => {
    if (el.contains(document.activeElement) && document.activeElement !== document.body) return;
    el.outerHTML = cardHtml(it, { when: el.querySelector('.when')?.textContent });
  });
}

// ---------- events ----------
function onClick(e) {
  const t = e.target.closest('[data-act],[data-tab],[data-mode]');
  if (!t) return;
  if (t.dataset.mode && !t.dataset.act) { ui.mode = t.dataset.mode; ui.show = 60; render(); window.scrollTo(0, 0); return; }
  if (t.dataset.tab && !t.dataset.act) { ui.tab = t.dataset.tab; ui.show = 60; Object.assign(ui, { q: '', origin: '', genre: '', mt: '' }); render(); window.scrollTo(0, 0); return; }
  const act = t.dataset.act;
  const key = t.dataset.key || t.closest('[data-key]')?.dataset.key;
  if (act === 'home') { e.preventDefault(); ui.tab = 'explore'; render(); window.scrollTo(0, 0); }
  else if (act === 'tab') { ui.tab = t.dataset.tab; render(); window.scrollTo(0, 0); }
  else if (act === 'open') openDetail(key);
  else if (act === 'pill') {
    const it = getItem(key);
    if (!it) return;
    const l = t.dataset.list;
    if (it.list === 'explore' && !t.closest('.sheet') && !t.closest('.hero')) {
      it.staged = it.staged === l ? null : l;
      changed(false);
      const el = t.closest('.card');
      if (el) el.outerHTML = cardHtml(it);
      updateSweep();
      observeCards();
    } else setList(key, l);
  }
  else if (act === 'google') { e.preventDefault(); googleIt(key); }
  else if (act === 'gsearch') { e.preventDefault(); gSearch(key); }
  else if (act === 'metime') { toggleMeTime(key); if (!t.closest('.sheet')) { if (ui.tab !== 'explore' && ui.tab !== 'upcoming') render(); else { renderTabs(); redrawCard(key); } } }
  else if (act === 'me') { ui.me = !ui.me; ui.show = 60; for (const k in upCache) delete upCache[k]; render(); window.scrollTo(0, 0); toast(ui.me ? 'Showing your Me list' : 'Showing everything else'); }
  else if (act === 'season') { const r = tapSeason(key, Number(t.dataset.n)); if (r === 'staged') { redrawCard(key); updateSweep(); } else if (r === 'moved' && !t.closest('.sheet') && ui.tab !== 'explore' && ui.tab !== 'metime' && ui.tab !== 'upcoming') render(); else { renderTabs(); redrawCard(key); } }
  else if (act === 'desc') { ui.openDesc.has(key) ? ui.openDesc.delete(key) : ui.openDesc.add(key); redrawCard(key); }
  else if (act === 'fCanceled') { ui.hideCanceled = !ui.hideCanceled; render(); }
  else if (act === 'fOrigin') { ui.origin = ui.origin === t.dataset.v ? '' : t.dataset.v; render(); }
  else if (act === 'checkAll') openCheck();
  else if (act === 'table') { ui.table = !ui.table; render(); }
  else if (act === 'fSafe') { ui.safe = !ui.safe; render(); }
  else if (act === 'exDone') { S.prefs.exploreDone = !S.prefs.exploreDone; savePrefs(); render(); }
  else if (act === 'vote') { vote(key, t.dataset.v === 'ok' ? 'ok' : Number(t.dataset.v)); if (!t.closest('.sheet')) redrawCard(key); }
  else if (act === 'fTheme') { ui.themeF = ui.themeF === t.dataset.v ? '' : t.dataset.v; render(); }
  else if (act === 'fGenre') { ui.genre = ui.genre === t.dataset.v ? '' : t.dataset.v; render(); }
  else if (act === 'mt') { ui.mt = t.dataset.v; render(); }
  else if (act === 'clearF') { Object.assign(ui, { q: '', hindi: false, iptv: false, hideCanceled: false, safe: false, origin: '', genre: '', themeF: '', mt: '' }); render(); }
  else if (act === 'go1') { const it = getItem(key); if (it?.staged) setList(key, it.staged); }
  else if (act === 'sweep') sweep();
  else if (act === 'theme') { ui.theme = t.dataset.theme; render(); }
  else if (act === 'refill') { autoTried.delete(poolKey()); refill(); }
  else if (act === 'newpicks') newPicks();
  else if (act === 'more') { ui.show += 60; render(); }
  else if (act === 'fHindi') { ui.hindi = !ui.hindi; render(); }
  else if (act === 'fIptv') { ui.iptv = !ui.iptv; render(); }
  else if (act === 'surprise') {
    const pool = filtered(listBase());
    if (!pool.length) return toast('This list is empty.');
    openDetail(pool[Math.floor(Math.random() * pool.length)].key);
  }
  else if (act === 'upRefresh') { delete upCache[ui.mode]; render(); }
  else if (act === 'search') openSearch();
  else if (act === 'nav') {
    const v = t.dataset.v;
    if (v === 'search') { openSearch(); return; }
    ui.tab = v === 'lists' ? (ui.lastList || 'next') : v === 'explore' ? (ui.lastExplore || 'explore') : 'tools';
    ui.show = 60; render(); window.scrollTo(0, 0);
  }
  else if (act === 'checkList') openCheck(t.dataset.v);
  else if (act === 'rate') openRate(t.dataset.v || 'watched');
  else if (act === 'inbox') openInbox();
  else if (act === 'remind') { toggleRemind(key); if (!t.closest('.sheet')) redrawCard(key); else redrawSheet(); renderTabs(); }
  else if (act === 'openFilters') openSheet(filterView);
  else if (act === 'settings') openSettings(t.dataset.sec);
}

// ---------- sync ----------
let syncing = false;
export function syncState() {
  const tok = lsGet('wp.ghToken');
  return { on: !!tok, at: Number(lsGet('wp.syncAt', 0)) || 0, err: lsGet('wp.syncErr', '') };
}
function syncDot(cls) { const d = $('#syncDot'); if (d) { d.className = 'sync-dot ' + (cls || ''); d.title = cls === 'ok' ? 'Synced' : cls === 'busy' ? 'Syncing' : cls === 'err' ? 'Sync problem: see Settings' : ''; } }

export async function syncNow(loud = true) {
  const tok = lsGet('wp.ghToken');
  if (!tok || syncing) return;
  syncing = true; syncDot('busy');
  try {
    let id = lsGet('wp.gistId');
    if (!id) { id = await Sync.findGist(tok); if (id) lsSet('wp.gistId', id); }
    if (id) {
      const remote = await Sync.readGist(tok, id);
      if (remote) { const r = mergeInto(S, remote); if (r.added || r.changed) { await saveState(S); profile = buildProfile(Object.values(S.items)); render(); } }
      await Sync.writeGist(tok, id, compactState(S));
    } else {
      id = await Sync.createGist(tok, compactState(S));
      lsSet('wp.gistId', id);
    }
    lsSet('wp.syncAt', String(now())); lsSet('wp.syncErr', null);
    syncDot('ok');
    if (loud) toast('Synced');
  } catch (e) {
    lsSet('wp.syncErr', e.message); syncDot('err');
    if (loud || e.status === 401) toast(e.message);
  } finally { syncing = false; }
}

// ---------- IPTV ----------
export async function loadIptv() {
  const names = (await kvGet('kv', 'iptv')) || [];
  iptvMatch = makeIptvMatcher(names);
  return names.length;
}

// ---------- services ----------
export let provNames = {};
export async function ensureServices(force = false) {
  if (!T.hasKey()) return;
  try {
    const [a, b] = await Promise.all([T.providerList('tv', S.prefs.region), T.providerList('movie', S.prefs.region)]);
    const want = /^(netflix|amazon prime video|disney plus|apple tv\+?|apple tv plus|osn\+?|osnplus|crunchyroll)$/i;
    const ids = new Set();
    const named = {};
    for (const p of [...(a.results || []), ...(b.results || [])]) { named[p.provider_id] = p.provider_name; if (want.test(p.provider_name.trim())) ids.add(p.provider_id); }
    provNames = named;
    if (!S.prefs.servicesInit) { S.prefs.services = [...ids]; S.prefs.servicesInit = true; savePrefs(); }
    // You subscribe to Crunchyroll: add it once to your services.
    if (!S.prefs.crAdded) {
      const cr = Object.entries(named).find(([, n]) => /^crunchyroll$/i.test(n.trim()));
      if (cr && !S.prefs.services.includes(Number(cr[0]))) S.prefs.services = [...S.prefs.services, Number(cr[0])];
      S.prefs.crAdded = true; savePrefs();
    }
  } catch { /* try again next time */ }
}

// ---------- start ----------
async function boot() {
  S = await loadState();
  try { const u = JSON.parse(lsGet('wp.ui', '{}')) || {}; Object.assign(ui, { mode: u.mode === 'movie' ? 'movie' : 'tv', tab: TAB_ORDER.includes(u.tab) ? u.tab : u.tab === 'metime' ? 'next' : 'explore', sort: u.sort || 'recent', theme: u.theme || 'foryou', me: !!u.me || u.tab === 'metime', table: !!u.table }); } catch { /* defaults */ }
  T.setKey(lsGet('wp.tmdbKey', ''));
  Omdb.setKey(lsGet('wp.omdbKey', ''));
  Gemini.setKey(lsGet('wp.geminiKey', ''));
  await loadIptv();
  profile = buildProfile(Object.values(S.items));
  document.addEventListener('click', onClick);
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-act]')?.dataset.act || ''; if (/^f[A-Z]/.test(a) || a === 'clearF') setTimeout(() => redrawSheet('filters'), 0); });
  document.addEventListener('input', debounce((e) => { if (e.target.id === 'filterQ') { ui.q = e.target.value; const pos = e.target.selectionStart; render(); const f = $('#filterQ'); if (f) { f.focus(); f.setSelectionRange(pos, pos); } } }, 250));
  document.addEventListener('change', (e) => {
    if (e.target.id === 'sortSel') { ui.sort = e.target.value; render(); }
    else if (e.target.id === 'exOrigin') { S.prefs.exploreOrigin = e.target.value; savePrefs(); render(); }
  });
  // If the last start never finished (the page froze), start with default filters.
  // Only view settings are reset; saved lists, keys and picks are untouched.
  if (lsGet('wp.booting') === '1' || /[?&]safe\b/.test(location.search)) {
    Object.assign(ui, { tab: ui.tab === 'explore' ? 'next' : ui.tab, theme: 'foryou', table: false, q: '' });
    S.prefs.exploreOrigin = ''; S.prefs.exploreDone = false; savePrefs();
    lsSet('wp.cursor', null);
    setTimeout(() => toast('WatchPulse reset its filters after a problem. Your lists are safe.'), 600);
  }
  lsSet('wp.booting', '1');
  try { render(); } catch (e) { main().innerHTML = `<div class="empty"><h3>Something went wrong showing this tab</h3><p>${esc(e.message || e)}</p></div>`; }
  setTimeout(() => lsSet('wp.booting', null), 1200);
  window.addEventListener('pagehide', () => lsSet('wp.booting', null));
  try { await navigator.storage?.persist?.(); } catch { /* optional */ }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (syncState().on) { syncDot(syncState().err ? 'err' : 'ok'); syncNow(false); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { saveState(S); } else if (syncState().on) syncNow(false); });
  window.addEventListener('pagehide', () => saveState(S));
  await ensureServices();
  setTimeout(() => checkReminders(), 2500);
  inboxBadge();
  { const n = inbox().filter((m) => !m.read).length; if (n) setTimeout(() => toast(`${n} new ${n === 1 ? 'message' : 'messages'}. Tap the bell at the top to read ${n === 1 ? 'it' : 'them'}.`), 1500); }
  snapshot(S);
  setTimeout(enrichSaved, 4000);
  if (ui.tab === 'explore') render();
}

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__wpInstall = e; });
boot().catch((e) => { main().innerHTML = `<div class="empty"><h3>WatchPulse could not start</h3><p>${esc(e.message || e)}</p></div>`; });
