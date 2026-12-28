// Offline support. It stores only the app's own files and never sees your entries.
// BUILD must change whenever any file changes (tests/stamp.mjs does this), otherwise iPhones keep the old version.
const BUILD = '25821bb7569d';
const PREFIX = 'daybook-app-';
const CACHE = PREFIX + BUILD;
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'backup.js', 'core.js', 'crypto.js', 'dates.js', 'files.js', 'icons.js', 'insights.js', 'log.js', 'model.js', 'predict.js', 'settings.js', 'store.js', 'summary.js', 'ui.js', 'version.js', 'views.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

// All files or nothing: a half-finished upload never replaces a working version.
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = e.request.mode === 'navigate' ? await c.match('index.html') : await c.match(e.request, { ignoreSearch: true });
    return hit ?? fetch(e.request);
  })());
});
