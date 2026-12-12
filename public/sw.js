// Offline-first service worker. All URLs are relative to the worker
// itself, so it works under any base (root or project subpath).
//
// Strategy: precache the app shell + PWA assets on install, then
// cache-first with runtime caching for same-origin GET requests.
// New versions take over immediately (skipWaiting + claim) so the
// auto-update registerType behavior is preserved.

const CACHE = 'suika-v2';
const VERSION = 'v14';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './sw.js',
  './audio/tracks.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(`${CACHE}-${VERSION}`)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => {
        /* cache.addAll fails if one asset is missing; runtime caching covers the rest */
      }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== `${CACHE}-${VERSION}`)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // fonts etc. stay network
  event.respondWith(
    caches.match(request).then((hit) => {
      const fetchPromise = fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(`${CACHE}-${VERSION}`).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit ?? fetchPromise;
    }),
  );
});
