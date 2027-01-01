/* Keeps a copy of the game so it opens offline. The network copy wins when there is one, so updates arrive by themselves. */
const CACHE = 'wizard-chess-1';
const FILES = ['./', 'index.html', 'app.js', 'stage.js', 'engine.js', 'orders.js', 'sfx.js', 'standalone.js', 'vendor/three.min.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/fonts.css', ...[400, 500, 700].map(w => `fonts/alegreya-sans-latin-${w}-normal.woff2`), ...[600, 700].map(w => `fonts/grenze-gotisch-latin-${w}-normal.woff2`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('wizard-chess-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(k => k.put(e.request, c))); } return r; }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
