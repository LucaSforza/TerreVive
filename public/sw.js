// Terre Vive service worker: offline play, and no data leaves the device.
//
// Strategy, deliberately simple and cautious:
// - Only same-origin GET requests are intercepted and cached. Cross-origin,
//   non-GET or Range requests pass straight through to the network: no opaque
//   responses in the cache, no surprises.
// - Navigations: network-first (the up-to-date index arrives immediately when
//   online), with a fallback to the cached index when offline. Vite asset names
//   carry content hashes, so a new index always points to consistent assets.
// - Same-origin static assets: cache-first, saving 200 "basic" responses
//   (same-origin, readable) on first use.
// - Versioned cache: VERSION is a placeholder in this source file. The build
//   (vite.config.ts, serviceWorkerVersion plugin) replaces it with a hash of the
//   built files, so every release gets a fresh cache automatically. Old caches
//   are deleted on activation.
//
// Updates: a new service worker does NOT activate by itself in the middle of a
// game (no automatic skipWaiting): it waits until the old pages close, or until
// the page sends it the { type: 'SKIP_WAITING' } message after offering it to the
// user. On activation, clients.claim() makes open pages use the new version for
// subsequent requests, without reloading twice.

const VERSION = 'dev';
const CACHE_NAME = `terre-vive-${VERSION}`;
const CACHE_PREFIX = 'terre-vive-';

// Minimal assets to start offline. Paths are relative to this file's location,
// so they also work under a subpath (e.g. GitHub Pages: /<repo>/sw.js).
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // A missing asset must not make the whole installation fail.
      Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url))),
    ),
  );
  // No self.skipWaiting() here: see the update note above.
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheable(response) {
  // Only readable, successful same-origin responses: never opaque or cross-origin.
  return response && response.status === 200 && response.type === 'basic';
}

async function handleNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) {
      // Refresh the offline copy of the index for the next launch.
      cache.put('./index.html', response.clone());
    }
    return response;
  } catch {
    const cached = (await cache.match('./index.html')) || (await cache.match('./'));
    if (cached) return cached;
    return new Response('Terre Vive is not available offline yet.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheable(response)) {
    cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only same-origin GET: everything else goes straight to the network, untouched.
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;
  // Never serve the service worker itself from the cache: updates must be
  // detectable by the browser.
  if (url.pathname.endsWith('/sw.js')) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
  } else {
    event.respondWith(handleAsset(request));
  }
});
