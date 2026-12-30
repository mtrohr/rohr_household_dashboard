/* global self, caches, fetch, URL, location */
// Keeps the app opening when the server is down. Data caching lives in the app.
const CACHE = 'hub-shell-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const key = request.mode === 'navigate' ? '/' : request;
      // Built assets carry a content hash in their name, so a cached copy never goes stale.
      if (url.pathname.startsWith('/assets/')) {
        const hit = await cache.match(key);
        if (hit) return hit;
      }
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(key, response.clone());
        return response;
      } catch (error) {
        const hit = await cache.match(key);
        if (hit) return hit;
        throw error;
      }
    })(),
  );
});
