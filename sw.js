// ══════════════════════════════════════════════════════════════
// StockOS Pro — Service Worker
// Strategy: Cache-first for app shell, network-first for API calls
// ══════════════════════════════════════════════════════════════

const CACHE_NAME = 'stockos-v1';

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

  // 2. App shell (HTML, same origin) — cache-first, fallback to network
  //    This is what makes the app load offline
  if (
    event.request.method === 'GET' &&
    (url.origin === self.location.origin || url.pathname === '/')
  ) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        // Return cached version immediately (offline works)
        // Also fetch fresh version in background to update cache
        const networkFetch = fetch(event.request).then(response => {
          if (response && response.status === 200 && response.type !== 'opaque') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return response;
        }).catch(() => null);

        return cached || networkFetch;
      })
    );
    return;
  }

  // 3. Everything else — network only
  event.respondWith(fetch(event.request).catch(() => new Response('Offline', { status: 503 })));
});
