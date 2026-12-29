// IMDb ratings through OMDb, with a free key Imran pastes in Settings.
// The key stays on this device and goes only to OMDb.
import { cacheGet, cacheSet, lsGet, lsSet } from './store.js';
import { localDate } from './util.js';

let key = '';
export function setKey(k) { key = String(k || '').trim(); }
export function hasKey() { return !!key && lsGet('wp.omdbStop') !== localDate(); }

export class OmdbError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

// Returns { rating, votes, country, language, genre } or null.
export async function lookup(tt, { fresh = false } = {}) {
  if (!key || !/^tt\d+$/.test(tt || '')) return null;
  const ck = 'omdb:' + tt;
  if (!fresh) { const c = await cacheGet(ck); if (c) return c; }
  if (lsGet('wp.omdbStop') === localDate()) return null;
  let res;
  try { res = await fetch(`https://www.omdbapi.com/?i=${encodeURIComponent(tt)}&apikey=${encodeURIComponent(key)}`); }
  catch { throw new OmdbError('OMDb could not be reached.', 'net'); }
  let j = null;
  try { j = await res.json(); } catch { j = null; }
  if (!j) throw new OmdbError('OMDb answered with an error.', 'bad');
  if (j.Response === 'False') {
    const e = String(j.Error || '');
    if (/limit/i.test(e)) { lsSet('wp.omdbStop', localDate()); throw new OmdbError('Today\'s free OMDb lookups are used up. IMDb ratings fill in again tomorrow.', 'limit'); }
    if (/invalid api key|no api key/i.test(e)) throw new OmdbError('OMDb did not accept the key. Check it in Settings.', 'key');
    if (/not activated/i.test(e)) throw new OmdbError('Your OMDb key is not activated yet. Open the link in OMDb\'s email first.', 'key');
    const out = { rating: null };
    await cacheSet(ck, out, 7 * 864e5);
    return out;
  }
  const r = parseFloat(j.imdbRating);
  const out = { rating: isNaN(r) ? null : r, votes: parseInt(String(j.imdbVotes || '').replace(/,/g, ''), 10) || null, country: j.Country || '', language: j.Language || '', genre: j.Genre || '' };
  await cacheSet(ck, out, 7 * 864e5);
  return out;
}

export async function test(k) {
  const res = await fetch(`https://www.omdbapi.com/?i=tt0944947&apikey=${encodeURIComponent(k)}`);
  const j = await res.json();
  if (j.Response === 'False') {
    const e = String(j.Error || '');
    if (/not activated/i.test(e)) throw new OmdbError('This key is not activated yet. Open the link in the email from OMDb, then save again.', 'key');
    throw new OmdbError('OMDb did not accept this key.', 'key');
  }
  return true;
}
