// Search TMDB, or your own lists when no key is set.
import * as T from './tmdb.js';
import { ui, live, getItem, temp, fromTmdb, cardHtml } from './app.js';
import { esc, debounce } from './util.js';
import { openSheet, redrawIfOpen } from './sheet.js';

let q = '';
let type = 'tv';
let results = [];
let busy = false;
let err = '';

export function openSearch() {
  type = ui.mode;
  openSheet(view);
  setTimeout(() => document.getElementById('sQ')?.focus(), 60);
}

const run = debounce(async () => {
  const text = q.trim();
  if (!text) { results = []; err = ''; redraw(); return; }
  const mineHits = live(type).filter((i) => i.list !== 'explore' && (i.title || '').toLowerCase().includes(text.toLowerCase())).map((i) => i.key);
  if (!T.hasKey()) { results = mineHits; err = 'Searching only your lists. Add a TMDB key in Settings to search everything.'; redraw(); return; }
  busy = true; redraw();
  try {
    const r = await T.search(type, text);
    const keys = [];
    for (const res of r.results || []) {
      const it = fromTmdb(res, type);
      if (!getItem(it.key)) temp.set(it.key, { ...it, list: null });
      keys.push(it.key);
    }
    results = [...new Set([...mineHits.filter((k) => !keys.includes(k)), ...keys])];
    err = results.length ? '' : 'No titles found.';
  } catch (e) { err = e.message; results = mineHits; }
  busy = false; redraw();
}, 350);

function redraw() {
  const box = document.getElementById('sRes');
  if (box) { box.innerHTML = resultsHtml(); } else redrawIfOpen('search');
}

function resultsHtml() {
  if (busy && !results.length) return '<p class="loading">Searching…</p>';
  return (err ? `<p class="hint">${esc(err)}</p>` : '') + (results.length ? `<div class="grid">${results.map((k) => getItem(k)).filter(Boolean).map((i) => cardHtml(i)).join('')}</div>` : '');
}

const view = {
  id: 'search',
  title: () => 'Search',
  html: () => `<div class="toolbar"><input id="sQ" class="field filter" type="search" placeholder="Search ${type === 'tv' ? 'series' : 'movies'}" value="${esc(q)}" autocomplete="off" aria-label="Search titles"><div class="mode" role="tablist"><button data-x="type" data-v="tv" aria-selected="${type === 'tv'}">Series</button><button data-x="type" data-v="movie" aria-selected="${type === 'movie'}">Movies</button></div></div><div id="sRes">${resultsHtml()}</div>`,
  after(d) { const f = d.querySelector('#sQ'); if (f && document.activeElement !== f && !results.length) f.focus(); },
  onInput(e) { if (e.target.id === 'sQ') { q = e.target.value; run(); } },
  onClick(e, x) {
    if (x?.dataset.x === 'type') { type = x.dataset.v; redrawIfOpen('search'); run(); }
  },
};
