// TMDB client. The key is read from this device only and sent only to TMDB.
import { cacheGet, cacheSet } from './store.js';
import { sleep } from './util.js';

const BASE = 'https://api.themoviedb.org/3';
export const IMG = 'https://image.tmdb.org/t/p/';

let key = '';
export function setKey(k) { key = String(k || '').trim(); }
export function hasKey() { return !!key; }

export class TmdbError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

// Small queue: at most 4 requests at once, retry on rate limit.
let active = 0;
const waiting = [];
async function slot() { if (active < 4) { active++; return; } await new Promise((r) => waiting.push(r)); active++; }
function release() { active--; const n = waiting.shift(); if (n) n(); }

async function raw(path, params = {}) {
  if (!key) throw new TmdbError('Add your TMDB key in Settings first.', 0);
  const bearer = key.length > 60 && key.startsWith('ey');
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, v);
  if (!bearer) u.searchParams.set('api_key', key);
  const headers = { accept: 'application/json' };
  if (bearer) headers.authorization = 'Bearer ' + key;
  for (let attempt = 0; attempt < 4; attempt++) {
    await slot();
    let res;
    try { res = await fetch(u, { headers }); }
    catch { release(); if (attempt === 3) throw new TmdbError('TMDB could not be reached. Check your connection.', 0); await sleep(800 * (attempt + 1)); continue; }
    release();
    if (res.status === 429) { await sleep((Number(res.headers.get('retry-after')) || 1.5) * 1000); continue; }
    if (res.status === 401) throw new TmdbError('TMDB did not accept the key. Check it in Settings.', 401);
    if (res.status === 404) throw new TmdbError('Not found on TMDB.', 404);
    if (!res.ok) throw new TmdbError('TMDB answered with an error (' + res.status + ').', res.status);
    return res.json();
  }
  throw new TmdbError('TMDB is busy. Try again in a minute.', 429);
}

const H = 3600e3;
export async function get(path, params = {}, ttl = 12 * H, fresh = false) {
  const ck = path + '?' + new URLSearchParams(params).toString();
  if (ttl && !fresh) { const c = await cacheGet(ck); if (c) return c; }
  const data = await raw(path, params);
  if (ttl) await cacheSet(ck, data, ttl);
  return data;
}

export const test = () => raw('/configuration');

export function discover(type, params) { return get(`/discover/${type}`, params, 6 * H); }
export function search(type, query, page = 1) { return get(`/search/${type}`, { query, page, include_adult: 'false' }, 6 * H); }
export function findImdb(tt) { return get(`/find/${tt}`, { external_source: 'imdb_id' }, 30 * 24 * H); }
export function trending(type) { return get(`/trending/${type}/week`, {}, 6 * H); }
export function providerList(type, region) { return get(`/watch/providers/${type}`, { watch_region: region }, 7 * 24 * H); }
export function searchKeyword(q) { return get('/search/keyword', { query: q }, 30 * 24 * H); }
export function providers(type, id) { return get(`/${type}/${id}/watch/providers`, {}, 2 * 24 * H); }

export function details(type, id, fresh = false) {
  const extra = type === 'tv' ? 'external_ids,watch/providers,videos,recommendations,keywords' : 'external_ids,watch/providers,videos,recommendations,keywords';
  return get(`/${type}/${id}`, { append_to_response: extra }, 3 * 24 * H, fresh);
}

export function cast(type, id) { return get(`/${type}/${id}/${type === 'tv' ? 'aggregate_credits' : 'credits'}`, {}, 7 * 24 * H); }
export function person(id) { return get(`/person/${id}`, { append_to_response: 'combined_credits' }, 7 * 24 * H); }

export function poster(path, size = 'w185') { return path ? IMG + size + path : ''; }
