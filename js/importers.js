// Parsers for IMDb CSV exports, pasted lists and IPTV playlists.
// Pure functions: nothing here touches the network or the page.

import { normTitle, yearOf } from './util.js';
import { tagsFromImdb } from './genres.js';

// RFC 4180 CSV parser: quoted fields, doubled quotes, CRLF, BOM.
export function parseCSV(text) {
  const s = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); if (row.length > 1 || row[0] !== '') rows.push(row); }
  return rows;
}

const TV_TYPES = /^(tv ?series|tvseries|tv ?mini[- ]?series|tvminiseries)$/i;
const MOVIE_TYPES = /^(movie|feature|tv ?movie|tvmovie|video|tv ?special|tvspecial)$/i;

// Turns an IMDb export (ratings or watchlist, 18 columns or close to it)
// into plain records. Columns are found by name, not position.
export function parseImdbCSV(text) {
  const rows = parseCSV(text);
  if (!rows.length) return { error: 'The file is empty.' };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name) => head.indexOf(name);
  const iConst = col('const');
  if (iConst < 0) return { error: 'This does not look like an IMDb export: no Const column was found.' };
  const ix = {
    title: col('title'), orig: col('original title'), type: col('title type'), imdb: col('imdb rating'), mine: col('your rating'),
    year: col('year'), genres: col('genres'), runtime: col('runtime (mins)'), votes: col('num votes'), release: col('release date'),
    rated: col('date rated'), created: col('created'), position: col('position'),
  };
  const get = (r, k) => (ix[k] >= 0 ? (r[ix[k]] || '').trim() : '');
  const out = [];
  let skipped = 0, bad = 0;
  for (const r of rows.slice(1)) {
    const tt = (r[iConst] || '').trim();
    if (!/^tt\d+$/.test(tt)) { bad++; continue; }
    const tt2 = get(r, 'type');
    let type = null;
    if (TV_TYPES.test(tt2)) type = 'tv';
    else if (MOVIE_TYPES.test(tt2) || !tt2) type = 'movie';
    if (!type) { skipped++; continue; }
    const imdbRating = parseFloat(get(r, 'imdb'));
    const myRating = parseFloat(get(r, 'mine'));
    out.push({
      imdb: tt, type, title: get(r, 'title') || get(r, 'orig') || tt, originalTitle: get(r, 'orig') || undefined,
      year: yearOf(get(r, 'year')) || yearOf(get(r, 'release')), imdbRating: isNaN(imdbRating) ? null : imdbRating,
      myRating: isNaN(myRating) ? null : myRating, runtime: parseInt(get(r, 'runtime'), 10) || null,
      votes: parseInt(get(r, 'votes'), 10) || null, tags: tagsFromImdb(get(r, 'genres')), imdbGenres: get(r, 'genres'),
      date: get(r, 'rated') || get(r, 'created') || '',
    });
  }
  const looksWatched = ix.mine >= 0 && out.some((o) => o.myRating != null);
  const looksWatchlist = ix.position >= 0 && !looksWatched;
  return { records: out, skipped, bad, guess: looksWatched ? 'watched' : looksWatchlist ? 'later' : 'watched' };
}

const SECTION_NAMES = {
  'watched': 'watched', 'seen': 'watched', 'watch later': 'later', 'later': 'later', 'watchlist': 'later', 'watch next': 'next', 'next': 'next',
  'watching': 'watching', 'me time': 'metime', 'metime': 'metime', 'archived': 'archived', 'archive': 'archived', 'not for me': 'pass', 'pass': 'pass', 'skip': 'pass', 'discarded': 'archived', 'discussed': 'discussed',
  'explore': 'explore', 'previously discussed': 'discussed',
};

export function sectionOf(line) {
  const m = String(line).trim().match(/^(?:#{1,3}\s*)?([a-z ]+?)\s*:?\s*$/i);
  if (!m) return null;
  const isHeader = /^#/.test(line.trim()) || /:\s*$/.test(line.trim());
  const name = m[1].trim().toLowerCase();
  return isHeader && SECTION_NAMES[name] ? SECTION_NAMES[name] : null;
}

// Parses a pasted list (numbered, bulleted, from an article or the starter
// list). Optional "## Watched" style headers set the target list.
export function parseBulkList(text, fallbackList = 'explore') {
  const out = [];
  const seen = new Set();
  let list = fallbackList;
  for (let raw of String(text || '').split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const sec = sectionOf(raw);
    if (sec) { list = sec; continue; }
    let line = raw.replace(/\*\*/g, '').replace(/^\s*(?:#\d+\s*[.):-]?|\d{1,3}\s*[.)\]:-]|[-*•▪●◦–—>])\s*/, '').trim();
    if (!line || /^https?:/i.test(line)) continue;
    let note = '';
    const sep = line.match(/\s(?:—|–|\||-|:)\s/);
    if (sep) { note = line.slice(sep.index + sep[0].length).trim(); line = line.slice(0, sep.index).trim(); }
    let year = null;
    const ym = line.match(/\((\d{4})(?:\s*[–-]\s*(?:\d{4}|present)?)?\)/i);
    if (ym) { year = Number(ym[1]); line = line.replace(ym[0], '').trim(); }
    const paren = line.match(/\(([^)]*)\)\s*$/);
    if (paren) { note = [paren[1], note].filter(Boolean).join('; '); line = line.slice(0, paren.index).trim(); }
    let season = null;
    const sm = line.match(/\s+(?:S|Season\s*)(\d{1,2})$/i);
    if (sm) { season = Number(sm[1]); line = line.slice(0, sm.index).trim(); }
    line = line.replace(/^["“]|["”]$/g, '').replace(/\*\*/g, '').trim();
    if (!line || line.length > 120) continue;
    const key = normTitle(line) + '|' + (year || '') + '|' + list;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title: line, year, note, season, list });
  }
  return out;
}

// IPTV playlists: only the titles are kept. Links, user names and passwords
// in the playlist are dropped while reading and never stored.
const TAG_PREFIX = /^\s*[[(|]?\s*(?:en|eng|ar|ara|hi|hin|in|ind|uk|us|nf|netflix|amz|amazon|dsnp|disney|atv|apple|hbo|osn|shahid|4k|uhd|fhd|hd|sd|vod|multi|dub|dubbed|sub|tr|fr|de|es|it|kr|kor|jp|top|new|series|movies?)\s*[\])|:\-]+\s*/i;

export function cleanIptvName(name) {
  let s = String(name || '').trim();
  for (let i = 0; i < 4; i++) { const n = s.replace(TAG_PREFIX, ''); if (n === s) break; s = n; }
  s = s.replace(/\b[sS]\d{1,2}\s*[eE]\d{1,3}\b.*$/, '')
    .replace(/\bseason\s*\d+.*$/i, '')
    .replace(/\b(?:4k|uhd|fhd|1080p|720p|hevc|x265|multi[- ]?audio|dubbed|hindi dubbed)\b/gi, '')
    .replace(/\(\s*\d{4}\s*\)|\[\s*\d{4}\s*\]/g, '')
    .replace(/\s\d{4}$/, '');
  return normTitle(s);
}

export function parseIptv(text) {
  const names = new Set();
  const lines = String(text || '').split(/\r?\n/);
  const isM3u = lines.some((l) => /^#EXTINF/i.test(l));
  for (const l of lines) {
    const line = l.trim();
    if (!line || /^[a-z]+:\/\//i.test(line) || /^#EXTM3U/i.test(line)) continue;
    let name = '';
    if (isM3u) {
      if (!/^#EXTINF/i.test(line)) continue;
      const tv = line.match(/tvg-name="([^"]*)"/i);
      const after = line.slice(line.lastIndexOf(',') + 1);
      name = after.trim() || (tv ? tv[1] : '');
    } else if (line.startsWith('#')) continue;
    else name = line.includes(',') ? parseCSV(line)[0]?.[0] || '' : line;
    if (/[a-z]+:\/\//i.test(name)) continue;
    const c = cleanIptvName(name);
    if (c && c.length > 1) names.add(c);
  }
  return [...names].sort();
}

// Matching against the stored playlist names.
export function makeIptvMatcher(names) {
  const set = new Set(names);
  const sorted = [...names].sort();
  const hasPrefix = (p) => {
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < p) lo = mid + 1; else hi = mid; }
    return lo < sorted.length && sorted[lo].startsWith(p);
  };
  return (item) => {
    if (!set.size) return false;
    for (const t of [item.title, item.originalTitle]) {
      const n = normTitle(t);
      if (!n) continue;
      if (set.has(n)) return true;
      if ((n.length >= 6 || n.includes(' ')) && hasPrefix(n + ' ')) return true;
    }
    return false;
  };
}

// ---------- Netflix viewing history ----------
// The file Netflix gives from Account > Profile > Watch history > Download all:
// a CSV with Title,Date. Episodes read "Show: Season 2: Episode name".
// Returns one line per series (with the seasons seen) or movie, newest first.
function csvRows(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const SEASON_RE = /^(?:season|series|part|volume|vol\.?|book|chapter|collection)\s*(\d+)\b/i;
export function parseNetflix(text) {
  const rows = csvRows(text);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const ti = head.indexOf('title'), di = head.indexOf('date');
  const body = ti >= 0 ? rows.slice(1) : rows;
  const T = ti >= 0 ? ti : 0, D = di >= 0 ? di : 1;
  const entries = body.map((r) => ({ t: (r[T] || '').trim(), d: (r[D] || '').trim() })).filter((e) => e.t);
  const prefixCount = new Map();
  for (const e of entries) { const p = e.t.split(': ')[0]; prefixCount.set(p, (prefixCount.get(p) || 0) + 1); }
  const shows = new Map(), movies = new Map();
  for (const e of entries) {
    const parts = e.t.split(': ');
    const isShow = parts.length >= 3 || (parts.length === 2 && prefixCount.get(parts[0]) >= 2) || (parts.length === 1 && prefixCount.get(parts[0]) >= 3);
    if (isShow) {
      const name = parts[0];
      const s = shows.get(name) || { title: name, seasons: new Set(), eps: 0, date: e.d };
      s.eps++;
      if (parts.length >= 3) {
        const m = parts[1].match(SEASON_RE) || parts[1].match(/\b(\d{1,2})$/);
        if (m) s.seasons.add(Number(m[1]));
        else if (/limited series|miniseries|mini-series/i.test(parts[1]) || parts.length === 3) s.seasons.add(1);
      }
      shows.set(name, s);
    } else if (!movies.has(e.t)) movies.set(e.t, { title: e.t, date: e.d });
  }
  const out = [];
  for (const s of shows.values()) out.push({ title: s.title, kind: 'tv', list: 'watched', seasons: [...s.seasons].filter((n) => n > 0 && n < 60).sort((a, b) => a - b), note: '', eps: s.eps, date: s.date });
  for (const m of movies.values()) out.push({ title: m.title, kind: 'movie', list: 'watched', note: '', date: m.date });
  return out;
}
