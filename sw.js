const CACHE_NAME = 'quasar-shell-v43';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/style.css',
  '/interface.css',
  '/legal.css',
  '/premium-dark.css',
  '/ui-polish.css',
  '/redesign.css',
  '/pwa.css',
  '/visual-polish.css',
  '/public/studio.css',
  '/app.js',
  '/public/js/model-registry.js',
  '/public/js/studio-blocks.js',
  '/public/js/studio-nodes.js',
  '/public/js/studio-engine.js',
  '/code-tools.js',
  '/code-studio.js',
  '/code-lab.js',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png'
];
const SHELL_PATHS = new Set(SHELL_ASSETS);

function isExcluded(pathname) {
  return /^\/(?:api|v1)(?:\/|$)/i.test(pathname) || /payment|robokassa/i.test(pathname);
}

async function networkFirst(request, pathname) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await Promise.resolve(cache.put(pathname, response.clone())).catch(() => {});
    }
    return response;
  } catch (error) {
    const cached = await cache.match(pathname) || (pathname === '/' ? await cache.match('/index.html') : null);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('quasar-shell-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || isExcluded(url.pathname)) return;
  if (!SHELL_PATHS.has(url.pathname)) return;
  event.respondWith(networkFirst(request, url.pathname));
});
