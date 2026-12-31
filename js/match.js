// Match percentage: how well a title fits the taste shown by the lists,
// thumbs and ratings. It learns genres and themes (TMDB keywords).
import { clamp } from './util.js';

const LIST_WEIGHT = { watched: 1, next: 1.2, watching: 1, later: 0.6, archived: 0.3, pass: -1.5 };
// Starting taste from the brief, worth about five titles until real lists grow.
const PRIOR = { scifi: 1, mystery: 1, thriller: 0.8, horror: 0.6, action: 0.6, adventure: 0.3, crime: 0.3, fantasy: 0.1, drama: -0.2, reality: -1, soap: -1, talk: -1, kids: -0.8, family: -0.4, romance: -0.5, documentary: -0.4 };
const THEME_PRIOR = { 'time travel': 1, 'time loop': 1, 'parallel world': 0.8, 'alternate timeline': 0.8, 'alternate reality': 0.8, supernatural: 0.6, survival: 0.6, 'post-apocalyptic future': 0.5, monster: 0.5, creature: 0.5, experiment: 0.5, 'small town': 0.4, portal: 0.6, mystery: 0.3 };
// Keywords that say nothing about taste.
const NOISE = /^(based on|woman director|duringcreditsstinger|aftercreditsstinger|remake|sequel|prequel|tv series|miniseries|anime|live action|new york city|london|los angeles|female protagonist|male protagonist|shounen|seinen|josei|shoujo|lgbt|anthology|adult animation|original video animation|webtoon|manhwa|manga)\b/;

function weightOf(it) {
  let w = LIST_WEIGHT[it.list];
  if (w == null) w = it.metime ? 0 : null;
  if (it.vote === 1 || it.vote === -1) w = (w || 0) + (it.vote > 0 ? 1.5 : -1.8); // 'ok' is neutral
  if (w == null) return null;
  if (it.metime && it.list !== 'pass') w += 0.4;
  if (it.list === 'watched' && it.myRating != null && !it.vote) w = it.myRating >= 8 ? 1.6 : it.myRating <= 5 ? -0.6 : w;
  return w;
}

export const cleanKw = (k) => String(k || '').toLowerCase().trim();
export const usefulKw = (k) => k && k.length > 2 && !NOISE.test(k);

export function buildProfile(items) {
  const g = {}, th = {}, seen = {};
  let gt = 5, tt = 4;
  for (const [t, w] of Object.entries(PRIOR)) g[t] = w * 5;
  for (const [t, w] of Object.entries(THEME_PRIOR)) th[t] = w * 4;
  for (const it of items) {
    if (it.deleted) continue;
    const w = weightOf(it);
    if (w == null) continue;
    const tags = it.tags || [];
    if (tags.length) { gt += Math.abs(w); for (const t of tags) g[t] = (g[t] || 0) + w; }
    const kws = (it.kw || []).filter(usefulKw);
    if (kws.length) { tt += Math.abs(w); for (const k of kws) { th[k] = (th[k] || 0) + w; seen[k] = (seen[k] || 0) + 1; } }
  }
  const aff = {}, theme = {};
  for (const [t, v] of Object.entries(g)) aff[t] = v / gt;
  // A theme counts once it shows up on at least two of your titles.
  for (const [k, v] of Object.entries(th)) if ((seen[k] || 0) >= 2 || THEME_PRIOR[k]) theme[k] = v / tt;
  aff.__theme = theme;
  return aff;
}

// Genres and themes a title scores best on, for "why it matches".
export function whyMatch(it, aff) {
  const theme = aff.__theme || {};
  const g = (it.tags || []).filter((t) => (aff[t] || 0) > 0.05).sort((a, b) => aff[b] - aff[a]).slice(0, 2).map((t) => ({ t, kind: 'genre' }));
  const k = (it.kw || []).map(cleanKw).filter((x) => (theme[x] || 0) > 0.04).sort((a, b) => theme[b] - theme[a]).slice(0, 3).map((t) => ({ t, kind: 'theme' }));
  return [...k, ...g];
}

export function bestRating(it) { return it.imdbRating ?? it.tmdbRating ?? null; }

export function matchScore(it, aff) {
  if (it.vote < 0) return 5;
  const tags = it.tags || [];
  let s = 48;
  if (tags.length) {
    let g = 0;
    for (const t of tags) g += aff[t] || 0;
    s += 60 * (g / Math.sqrt(tags.length));
  }
  const theme = aff.__theme || {};
  const kws = (it.kw || []).map(cleanKw).filter(usefulKw);
  if (kws.length) {
    let t = 0, hits = 0;
    for (const k of kws) if (theme[k]) { t += theme[k]; hits++; }
    if (hits) s += clamp(55 * (t / Math.sqrt(hits + 1)), -25, 25);
  }
  const r = bestRating(it);
  if (r != null) s += r >= 8 ? 12 : r >= 7.5 ? 7 : r >= 7 ? 1 : r >= 6.5 ? -6 : -14;
  const soft = new Set(['drama', 'romance', 'family', 'soap']);
  if (tags.length && tags.every((t) => soft.has(t))) s -= 20;
  // You start series once they are complete.
  if (it.type === 'tv') {
    if (it.status === 'Ended') s += 6;
    else if (it.status === 'Canceled') s += it.ending === 'satisfying' ? 2 : -6;
    if (it.ending === 'cliffhanger' || it.ending === 'rushed') s -= 6;
  }
  if (it.vote > 0) s += 8;
  if (it.discussed) s -= 4;
  return Math.round(clamp(s, 3, 99));
}

// Finished series that end well; movies always pass.
export function safeToStart(it) {
  if (it.type !== 'tv') return true;
  if (it.ending === 'cliffhanger' || it.ending === 'rushed') return false;
  if (it.status === 'Ended') return true;
  return it.status === 'Canceled' && it.ending === 'satisfying';
}
