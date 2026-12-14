// Service worker di Terre Vive: gioco offline, nessun dato lascia il dispositivo.
//
// Strategia, volutamente semplice e prudente:
// - Solo richieste GET same-origin vengono intercettate e messe in cache.
//   Richieste cross-origin, non-GET o con header Range passano intatte
//   alla rete: niente risposte opache in cache, niente sorprese.
// - Navigazioni: network-first (la index aggiornata arriva subito quando
//   c'è rete), con fallback alla index in cache quando si è offline.
//   Gli asset Vite hanno nomi con hash, quindi una index nuova punta
//   sempre ad asset coerenti.
// - Asset statici same-origin: cache-first, con salvataggio in cache
//   delle risposte 200 "basic" (same-origin, leggibili) al primo uso.
// - Cache versionata: a ogni rilascio con asset nuovi va incrementata
//   VERSION; le cache vecchie vengono eliminate all'attivazione.
//
// Aggiornamenti: il nuovo service worker NON si attiva da solo a metà
// partita (niente skipWaiting automatico): aspetta che le pagine vecchie
// si chiudano, oppure che la pagina gli invii il messaggio
// { type: 'SKIP_WAITING' } dopo averlo proposto all'utente. All'attivazione
// clients.claim() fa sì che le pagine aperte usino subito la nuova versione
// per le richieste successive, senza bisogno di ricaricare due volte.

const VERSION = 'v1';
const CACHE_NAME = `terre-vive-${VERSION}`;
const CACHE_PREFIX = 'terre-vive-';

// Asset minimi per partire offline. I percorsi sono relativi alla
// posizione di questo file, così funzionano anche sotto un sottopercorso
// (es. GitHub Pages: /<repo>/sw.js).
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
      // Un asset mancante non deve far fallire l'intera installazione.
      Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url))),
    ),
  );
  // Niente self.skipWaiting() qui: vedi nota sugli aggiornamenti sopra.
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
  // Solo risposte same-origin leggibili e riuscite: mai opache/cross-origin.
  return response && response.status === 200 && response.type === 'basic';
}

async function handleNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) {
      // Aggiorna la copia offline della index per il prossimo avvio.
      cache.put('./index.html', response.clone());
    }
    return response;
  } catch {
    const cached = (await cache.match('./index.html')) || (await cache.match('./'));
    if (cached) return cached;
    return new Response('Terre Vive non è ancora disponibile offline.', {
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

  // Solo GET same-origin: tutto il resto va dritto in rete, non intercettato.
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;
  // Mai servire il service worker stesso dalla cache: gli aggiornamenti
  // devono poter essere rilevati dal browser.
  if (url.pathname.endsWith('/sw.js')) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
  } else {
    event.respondWith(handleAsset(request));
  }
});
