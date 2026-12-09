/* =========================================================
   GLEAM COLOR: service worker
   Caches only the application shell (HTML/CSS/JS/fonts/icons)
   so the app keeps working offline once it has been loaded or
   installed. Uploaded images never pass through here: they're
   read locally via URL.createObjectURL(), not fetched over the
   network, so there is nothing of the user's to cache.
   ========================================================= */

// Bump this whenever a shell file changes so old caches get replaced.
const CACHE_VERSION = 'v6';
const SHELL_CACHE = `gleam-color-shell-${CACHE_VERSION}`;

// If the network has not answered after this long and we already have a
// saved copy, show the saved copy instead of leaving the screen blank.
const NETWORK_TIMEOUT_MS = 3500;

// Without these the app can't run, so install fails if any is missing.
const CORE = ['./', './index.html', './style.css?v=6', './script.js?v=6', './manifest.json'];
// Nice to have. A missing file must never stop the app from installing.
const OPTIONAL = [
  './colors.js?v=6',
  './fonts/fraunces-normal.woff2', './fonts/fraunces-italic.woff2', './fonts/work-sans.woff2',
  './fonts/inter-500.woff2', './fonts/plex-mono-400.woff2', './fonts/plex-mono-500.woff2',
  './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-192.png', './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png', './icons/favicon-32.png', './icons/favicon-16.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      await cache.addAll(CORE);
      await Promise.allSettled(OPTIONAL.map((url) => cache.add(url)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        // also clears the old font cache from earlier versions
        keys.filter((k) => (k.startsWith('gleam-color-shell-') && k !== SHELL_CACHE) || k.startsWith('gleam-color-fonts-')).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// Network first (so a redeploy shows up right away), with a saved copy as the
// fallback when offline OR when the connection is so slow it would leave a blank page.
function networkFirst(request) {
  const saved = () =>
    caches.match(request, { ignoreSearch: true }).then((hit) =>
      hit || (request.mode === 'navigate' ? caches.match('./index.html') : undefined)
    );

  return new Promise((resolve) => {
    let done = false;
    const finish = (res) => { if (!done && res) { done = true; resolve(res); } };

    const timer = setTimeout(() => { saved().then(finish); }, NETWORK_TIMEOUT_MS);

    fetch(request)
      .then((response) => {
        clearTimeout(timer);
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        finish(response);
      })
      .catch(() => {
        clearTimeout(timer);
        saved().then((hit) => finish(hit || Response.error()));
      });
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Anything cross-origin is left alone. This also means blob:/data: URLs
  // (how uploaded images are read) are never intercepted.
  if (url.origin !== self.location.origin) return;

  event.respondWith(networkFirst(request));
});
