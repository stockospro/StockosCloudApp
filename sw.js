// ══════════════════════════════════════════════════════════════
// StockOS Pro — Service Worker
// Strategy: Cache-first for app shell, network-first for API calls
// ══════════════════════════════════════════════════════════════

const CACHE_NAME = 'stockos-v2';

// App shell — files to cache on install
const SHELL_FILES = [
  './',
  './index.html',
];

// ── Install: cache the app shell ──
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(SHELL_FILES);
    }).then(() => self.skipWaiting())
  );
});

// ── Activate: delete old caches ──
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// ── Fetch: serve strategy ──
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // 1. API calls (Cloudflare Worker) — always network, never cache
  //    If offline, return a JSON error so the app can handle gracefully
  if (
    url.hostname.includes('workers.dev') ||
    url.hostname.includes('cloudinary.com')
  ) {
    event.respondWith(
      fetch(event.request).catch(() =>
        new Response(JSON.stringify({ error: 'offline' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        })
      )
    );
    return;
  }

  // 2. App shell (HTML, same origin) — NETWORK-FIRST with 4s timeout,
  //    falling back to cache. New uploads show on the very next load,
  //    and the app still opens offline / on a bad connection.
  if (event.request.method === 'GET' && url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 4000);
        const response = await fetch(event.request, { signal: ctrl.signal });
        clearTimeout(t);
        if (response && response.status === 200) cache.put(event.request, response.clone());
        return response;
      } catch (e) {
        const cached = await cache.match(event.request) || await cache.match('./index.html');
        return cached || new Response('Offline', { status: 503 });
      }
    })());
    return;
  }

  // 3. Everything else — network only
  event.respondWith(fetch(event.request).catch(() => new Response('Offline', { status: 503 })));
});
