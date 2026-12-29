// Match percentage: how well a title fits the taste shown by the lists.
import { clamp } from './util.js';

const LIST_WEIGHT = { watched: 1, next: 1.2, watching: 1, later: 0.6, archived: -1.3 };
// Starting taste from the brief, worth about five titles until real lists grow.
const PRIOR = { scifi: 1, mystery: 1, thriller: 0.8, horror: 0.6, action: 0.6, adventure: 0.3, crime: 0.3, fantasy: 0.1, drama: -0.2, reality: -1, soap: -1, talk: -1, kids: -0.8, family: -0.4, romance: -0.5, documentary: -0.4 };

export function buildProfile(items) {
  const sum = {};
  let total = 5;
  for (const [t, w] of Object.entries(PRIOR)) sum[t] = w * 5;
  for (const it of items) {
    if (it.deleted) continue;
    let w = LIST_WEIGHT[it.list];
    if (w == null) w = it.metime ? 0 : null;
    if (w == null) continue;
    if (it.metime && it.list !== 'archived') w += 0.4;
    if (it.list === 'watched' && it.myRating != null) w = it.myRating >= 8 ? 1.6 : it.myRating <= 5 ? -0.6 : w;
    const tags = it.tags || [];
    if (!tags.length) continue;
    total += Math.abs(w);
    for (const t of tags) sum[t] = (sum[t] || 0) + w;
  }
  const aff = {};
  for (const [t, v] of Object.entries(sum)) aff[t] = v / total;
  return aff;
}

// The genres a title scores best on, for "why it matches".
export function whyMatch(it, aff) {
  return (it.tags || []).filter((t) => (aff[t] || 0) > 0.05).sort((a, b) => aff[b] - aff[a]).slice(0, 3);
}

export function bestRating(it) { return it.imdbRating ?? it.tmdbRating ?? null; }

export function matchScore(it, aff) {
  const tags = it.tags || [];
  let s = 50;
  if (tags.length) {
    let g = 0;
    for (const t of tags) g += aff[t] || 0;
    s += 70 * (g / Math.sqrt(tags.length));
  }
  const r = bestRating(it);
  if (r != null) s += r >= 8 ? 12 : r >= 7.5 ? 7 : r >= 7 ? 1 : r >= 6.5 ? -6 : -14;
  const soft = new Set(['drama', 'romance', 'family', 'soap']);
  if (tags.length && tags.every((t) => soft.has(t))) s -= 20;
  if (it.discussed) s -= 4;
  return Math.round(clamp(s, 3, 99));
}
