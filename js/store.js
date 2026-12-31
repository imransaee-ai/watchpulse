// Saved state: lists, tags and preferences.
// Kept in IndexedDB (full) with a compact copy in localStorage as a second
// copy. Everything has a schema version so later updates can convert old data.

import { now, localDate } from './util.js';

export const SCHEMA = 3;
export const SAVED_LISTS = ['next', 'later', 'archived', 'pass', 'watching', 'watched'];

// Fields that travel between devices. Everything else (overviews, seasons,
// providers) is refetched from TMDB when needed.
const SYNC_FIELDS = ['key', 'type', 'tmdb', 'imdb', 'title', 'originalTitle', 'year', 'poster', 'tags', 'genres', 'imdbRating', 'tmdbRating', 'myRating', 'status', 'list', 'seen', 'metime', 'lang', 'country', 'imdbAt', 'vote', 'kw', 'seasonsN', 'myProv', 'ai', 'checkedAt', 'endingSrc', 'remindS', 'remindDone', 'aiFull', 'ending', 'audio', 'note', 'discussed', 'source', 'addedAt', 'updatedAt', 'deleted', 'listAt'];

export function blankState() {
  return { v: SCHEMA, items: {}, prefs: defaultPrefs(), meta: { createdAt: now() } };
}

export function defaultPrefs() {
  return { region: 'SA', lang: 'en-US', services: [], servicesInit: false, onlyMyServices: true, minRating: 7, showPosters: true, exploreOrigin: '', exploreDone: false, updatedAt: 0 };
}

export function migrate(s) {
  if (!s || typeof s !== 'object') return blankState();
  if (!s.items) s.items = {};
  s.prefs = { ...defaultPrefs(), ...(s.prefs || {}) };
  s.meta = s.meta || {};
  // Version 1 (early builds) kept lists as arrays of items.
  if (!s.v || s.v < 2) {
    if (Array.isArray(s.list)) for (const it of s.list) if (it && it.key) s.items[it.key] = it;
    delete s.list;
    for (const it of Object.values(s.items)) {
      if (it.status === 'archive') it.list = 'archived';
      it.updatedAt = it.updatedAt || now();
    }
  }
  // Version 3: Me Time became a tag. A title that sat in the old Me Time
  // list keeps everything it had, moves to Watch Later and gets the tag.
  if (!s.v || s.v < 3) {
    for (const it of Object.values(s.items)) {
      if (it && it.list === 'metime') { it.list = 'later'; it.metime = true; it.updatedAt = now(); }
      if (it && it.staged === 'metime') { it.staged = null; it.metime = true; }
    }
  }
  s.v = SCHEMA;
  return s;
}

export function keyFor(type, tmdb, imdb) {
  if (tmdb) return `${type}-${tmdb}`;
  if (imdb) return imdb;
  return `${type}-x${Math.random().toString(36).slice(2, 9)}`;
}

export function compactItem(it) {
  const o = {};
  for (const f of SYNC_FIELDS) if (it[f] !== undefined && it[f] !== null && it[f] !== '') o[f] = it[f];
  if (o.seen && !Object.keys(o.seen).length) delete o.seen;
  return o;
}

// The part of the state worth syncing and backing up: anything filed into a
// list, tagged, or a tombstone of a removal.
export function compactState(s) {
  const items = {};
  const cutoff = now() - 120 * 864e5;
  for (const [k, it] of Object.entries(s.items)) {
    if (it.deleted) { if ((it.updatedAt || 0) > cutoff) items[k] = { key: k, deleted: true, updatedAt: it.updatedAt }; continue; }
    if (it.list === 'explore' && !it.discussed && !it.note && !it.ending && !it.audio && !it.metime && !(it.seen && Object.keys(it.seen).length)) continue;
    items[k] = compactItem(it);
  }
  return { app: 'WatchPulse', v: SCHEMA, savedAt: now(), prefs: s.prefs, items };
}

// Merge another copy (sync or backup) into the current state, item by item:
// the newest change to each title wins, so two devices never wipe each other.
export function mergeInto(s, incoming) {
  if (!incoming || !incoming.items) return { added: 0, changed: 0 };
  const inc = migrate(JSON.parse(JSON.stringify(incoming)));
  let added = 0, changed = 0;
  for (const [k, it] of Object.entries(inc.items)) {
    const mine = s.items[k];
    if (!mine) { s.items[k] = it; if (!it.deleted) added++; continue; }
    if ((it.updatedAt || 0) > (mine.updatedAt || 0)) {
      if (it.deleted) s.items[k] = { key: k, deleted: true, updatedAt: it.updatedAt };
      else {
        // Synced fields come from the newer copy, cleared ones included;
        // local-only details (overview, seasons, providers) stay.
        const next = { ...mine };
        delete next.deleted;
        for (const f of SYNC_FIELDS) { if (it[f] === undefined) delete next[f]; else next[f] = it[f]; }
        s.items[k] = next;
      }
      changed++;
    }
  }
  if ((inc.prefs?.updatedAt || 0) > (s.prefs.updatedAt || 0)) s.prefs = { ...s.prefs, ...inc.prefs };
  return { added, changed };
}

// ---------- persistence ----------
const DB_NAME = 'watchpulse';
const LS_KEY = 'wp.state.v2';

function idb() {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('no indexedDB'));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
let dbp = null;
const getDb = () => (dbp ||= idb().catch((e) => { dbp = null; throw e; }));

export async function kvGet(store, key) {
  try {
    const db = await getDb();
    return await new Promise((res, rej) => { const t = db.transaction(store).objectStore(store).get(key); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); });
  } catch { return undefined; }
}
export async function kvSet(store, key, val) {
  try {
    const db = await getDb();
    await new Promise((res, rej) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    return true;
  } catch { return false; }
}
export async function kvKeys(store) {
  try {
    const db = await getDb();
    return await new Promise((res, rej) => { const t = db.transaction(store).objectStore(store).getAllKeys(); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); });
  } catch { return []; }
}
export async function kvDel(store, key) {
  try {
    const db = await getDb();
    await new Promise((res, rej) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  } catch { /* ignore */ }
}

export function lsGet(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } }
export function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch { return false; } }

export async function loadState() {
  let s = await kvGet('kv', 'state');
  if (!s) { try { const raw = lsGet(LS_KEY); if (raw) s = JSON.parse(raw); } catch { s = null; } }
  // Before converting data from an older version, keep an untouched copy.
  if (s && s.v && s.v < SCHEMA) await kvSet('kv', 'pre-v' + s.v, JSON.parse(JSON.stringify(s)));
  const was = s?.v;
  const out = migrate(s || blankState());
  if (was && was < SCHEMA) await saveState(out);
  return out;
}

export async function saveState(s) {
  s.meta.savedAt = now();
  const okIdb = await kvSet('kv', 'state', s);
  let okLs = false;
  try { okLs = lsSet(LS_KEY, JSON.stringify(compactState(s))); } catch { okLs = false; }
  return okIdb || okLs;
}

// One dated copy a day, last seven kept, for "go back to yesterday".
export async function snapshot(s) {
  const day = localDate();
  const keys = (await kvKeys('kv')).filter((k) => String(k).startsWith('snap:')).sort();
  if (!keys.includes('snap:' + day)) await kvSet('kv', 'snap:' + day, compactState(s));
  const all = (await kvKeys('kv')).filter((k) => String(k).startsWith('snap:')).sort();
  for (const k of all.slice(0, Math.max(0, all.length - 7))) await kvDel('kv', k);
}
export async function listSnapshots() { return (await kvKeys('kv')).filter((k) => String(k).startsWith('snap:')).sort().reverse(); }
export async function getSnapshot(k) { return kvGet('kv', k); }

// Response cache for TMDB with expiry.
export async function cacheGet(key) {
  const v = await kvGet('cache', key);
  if (!v) return null;
  if (v.exp && v.exp < now()) return null;
  return v.data;
}
export async function cacheSet(key, data, ttlMs) { await kvSet('cache', key, { data, exp: now() + ttlMs }); }
export async function cacheClear() { for (const k of await kvKeys('cache')) await kvDel('cache', k); }
