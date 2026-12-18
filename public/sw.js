/* Karobar service worker: makes the game installable and lets it open quickly (and offline for local games).
   Always tries the network first so players get updates; falls back to the saved copy. Never touches game traffic. */
const CACHE = 'desitycoon-v4';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/js/data.js', '/js/engine.js', '/js/ai.js', '/js/scene3d.js', '/js/sound.js',
  '/js/wsclient.js', '/js/voice.js', '/js/ui.js', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png',
  'https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.min.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  if (same && (url.pathname.startsWith('/ws') || url.pathname.startsWith('/api/') || url.pathname === '/healthz' || url.pathname.startsWith('/socket.io'))) return;
  const cacheable = same || url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!cacheable) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => { });
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: url.pathname === '/' || url.pathname === '/index.html' });
      if (hit) return hit;
      if (req.mode === 'navigate') { const home = await cache.match('/'); if (home) return home; }
      throw err;
    }
  })());
});
