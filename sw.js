// Offline support: the app itself works without a connection, and posters
// already seen are kept. TMDB and GitHub requests always go to the network.
const VERSION = 'wp-1.8.1';
const SHELL = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/app.js', 'js/util.js', 'js/genres.js', 'js/importers.js', 'js/match.js', 'js/store.js', 'js/tmdb.js', 'js/sync.js', 'js/sheet.js', 'js/detail.js', 'js/search.js', 'js/settings.js', 'js/omdb.js', 'js/gemini.js', 'js/check.js', 'js/rate.js', 'icons/icon-192.png', 'icons/icon-512.png'];
const IMG = 'wp-img';

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== IMG).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trimImages() {
  const c = await caches.open(IMG);
  const keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - 600))) await c.delete(k);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'image.tmdb.org') {
    e.respondWith(caches.open(IMG).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') { c.put(e.request, res.clone()); if (Math.random() < 0.05) trimImages(); }
      return res;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // App files: check with the server each time so updates arrive together,
  // else use the cache. Only this cache is touched: saved lists live in
  // IndexedDB and localStorage, which the worker never clears.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
