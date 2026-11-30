// BHAVANISHREE TAILORING SHOP — Service Worker
//
// How updates work (so a new deploy always reaches the user):
//  1. The app's own files (index.html, css/style.css, js/db.js, js/app.js) are
//     fetched NETWORK-FIRST with revalidation, so whenever the phone/computer is
//     online it always gets the newest deployed version — no stale copy, no
//     manual refresh, no old JS mixed with new HTML. If the network is missing or
//     slow (> 4 s) the saved copy is used, so the app still opens fully offline.
//  2. Everything else (icons, fonts, logo, SheetJS) never changes, so it is
//     served from the cache.
//  3. Every network answer for an app file is saved, keeping the offline copy
//     current. A page that stays open for a long time can ask this worker to
//     check for a newer version (message "CHECK_UPDATE"); if one exists the
//     page is told ("UPDATE_AVAILABLE") and offers to reload.
//  4. If THIS file (sw.js) changes, the browser installs the new worker, which
//     waits until the page says it is safe (no form being edited) and then
//     takes over. Old caches are deleted automatically.
//
// VERSION is optional to bump — change it only if you want to force every
// device to throw away its cache and download everything again.

const VERSION = '2026-11-25-1';
const CACHE_PREFIX = 'bhavanishree-';
const CACHE = CACHE_PREFIX + VERSION;
const NETWORK_TIMEOUT_MS = 4000;

// App code — always revalidated against the network.
const LIVE_FILES = ['index.html', 'css/style.css', 'js/db.js', 'js/app.js'];

// Everything needed to run completely offline after the first visit.
const CORE_FILES = LIVE_FILES.concat([
  'manifest.json',
  'favicon.png',
  'logo.png',
  'lib/xlsx.full.min.js',
  'fonts/noto-sans-tamil-tamil-400-normal.woff2',
  'fonts/noto-sans-tamil-tamil-700-normal.woff2',
  'icons/icon-48.png',
  'icons/icon-72.png',
  'icons/icon-96.png',
  'icons/icon-128.png',
  'icons/icon-144.png',
  'icons/icon-152.png',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png'
]);

const scopeUrl = (path) => new URL(path, self.registration.scope).href;
const LIVE_URLS = new Set(LIVE_FILES.map(scopeUrl));
const INDEX_URL = scopeUrl('index.html');

// ---------------- install: download everything, all-or-nothing ----------------
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE_FILES.map(async (path) => {
      const res = await fetch(scopeUrl(path), { cache: 'reload' });
      if (!res.ok) throw new Error('precache failed: ' + path + ' (' + res.status + ')');
      await cache.put(scopeUrl(path), res);
    }));
    // No skipWaiting() here: the page decides when it is safe to switch.
  })());
});

// ---------------- activate: remove outdated caches ----------------
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE)
      .map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// ---------------- messages from the page ----------------
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'CHECK_UPDATE') {
    const source = event.source;
    event.waitUntil(checkForNewerFiles().then((changed) => {
      if (changed && source) source.postMessage({ type: 'UPDATE_AVAILABLE' });
    }).catch(() => {}));
  }
});

// ---------------- helpers ----------------
function fetchFresh(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = timeoutMs ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  return fetch(url, { cache: 'no-cache', signal: ctrl.signal })
    .finally(() => { if (timer) clearTimeout(timer); });
}

async function networkFirst(url, event) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetchFresh(url, NETWORK_TIMEOUT_MS);
    if (res && res.ok) {
      event.waitUntil(cache.put(url, res.clone()));
      return res;
    }
  } catch (e) { /* offline or slow — fall through to the saved copy */ }
  return (await cache.match(url)) || (await caches.match(url)) || Response.error();
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res && res.ok && res.type === 'basic') {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(request, copy));
  }
  return res;
}

// Compare the live files on the server with the saved copies; save any newer ones.
async function checkForNewerFiles() {
  const cache = await caches.open(CACHE);
  let changed = false;
  for (const url of LIVE_URLS) {
    const fresh = await fetchFresh(url, 8000);
    if (!fresh.ok) continue;
    const old = await cache.match(url);
    const [a, b] = await Promise.all([fresh.clone().text(), old ? old.text() : Promise.resolve(null)]);
    if (a !== b) {
      await cache.put(url, fresh);
      changed = true;
    }
  }
  return changed;
}

// ---------------- fetch ----------------
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(INDEX_URL, event));
    return;
  }
  const clean = url.origin + url.pathname; // ignore ?query strings
  if (LIVE_URLS.has(clean)) {
    event.respondWith(networkFirst(clean, event));
    return;
  }
  event.respondWith(cacheFirst(request).catch(() => Response.error()));
});
