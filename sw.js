const CACHE_NAME = 'quasar-shell-v46';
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
  '/public/js/lazy-load.js',
  '/code-tools.js',
  '/code-studio.js',
  '/code-lab.js',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png'
];
const SHELL_PATHS = new Set(SHELL_ASSETS);
const HTML_PATHS = new Set(['/', '/index.html']);

function isExcluded(pathname) {
  return /^\/(?:api|v1)(?:\/|$)/i.test(pathname) || /payment|robokassa/i.test(pathname);
}

function assetCacheKey(url) {
  return `${url.pathname}${url.search}`;
}

async function networkFirst(request, url) {
  const cache = await caches.open(CACHE_NAME);
  const key = url.pathname;
  try {
    const response = await fetch(request);
    if (response.ok) {
      await Promise.resolve(cache.put(key, response.clone())).catch(() => {});
    }
    return response;
  } catch (error) {
    const cached = await cache.match(key) || (url.pathname === '/' ? await cache.match('/index.html') : null);
    if (cached) return cached;
    throw error;
  }
}

function staleWhileRevalidate(request, url, event) {
  const cachePromise = caches.open(CACHE_NAME);
  const key = assetCacheKey(url);
  const network = fetch(request)
    .then(async (response) => {
      if (response.ok) {
        const cache = await cachePromise;
        await Promise.resolve(cache.put(key, response.clone())).catch(() => {});
      }
      return response;
    })
    .catch(() => null);
  event.waitUntil(network);
  return (async () => {
    const cache = await cachePromise;
    const cached = await cache.match(key);
    if (cached) return cached;
    const response = await network;
    if (response && response.ok) return response;
    const fallback = await cache.match(url.pathname);
    if (fallback) return fallback;
    if (response) return response;
    throw new Error(`Network unavailable for ${url.pathname}`);
  })();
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
  if (HTML_PATHS.has(url.pathname)) {
    event.respondWith(networkFirst(request, url));
    return;
  }
  event.respondWith(staleWhileRevalidate(request, url, event));
});
