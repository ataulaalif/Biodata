const CACHE = 'onspot-v3';
const STATIC_CACHE = 'onspot-static-v3';
const SHELL = [
  './',
  './index.html',
  './admin.html',
  './manifest.json',
  './bd-geo.json',
  './icon-192.png',
  './icon-512.png',
];

const isStaticAsset = (url) =>
  /\.(?:css|js|mjs|png|jpe?g|webp|svg|gif|ico|woff2?|ttf)$/i.test(url.pathname);

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable().catch(() => {});
      }
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== CACHE && k !== STATIC_CACHE)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);

  // শুধু নিজের সাইটের GET অনুরোধ ক্যাশ হবে; Apps Script ও অন্য সাইটে হাত দেওয়া হবে না
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // HTML / Navigation অনুরোধ: Network-First (preload সাপোর্টসহ) + Offline Fallback
  if (request.mode === 'navigate') {
    e.respondWith(
      (async () => {
        try {
          const preload = await e.preloadResponse;
          const res = preload || (await fetch(request));
          if (res && res.ok) {
            const cache = await caches.open(CACHE);
            cache.put(request, res.clone());
          }
          return res;
        } catch {
          const cached = await caches.match(request);
          return cached || (await caches.match('./index.html'));
        }
      })()
    );
    return;
  }

  // স্ট্যাটিক অ্যাসেট (CSS/JS/ছবি/ফন্ট): Stale-While-Revalidate
  if (isStaticAsset(url)) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        const networkFetch = fetch(request)
          .then((res) => {
            if (res && res.ok) cache.put(request, res.clone());
            return res;
          })
          .catch(() => null);

        return cached || (await networkFetch) || (await caches.match(request));
      })()
    );
    return;
  }

  // বাকি GET অনুরোধ: Network-First with Cache Fallback
  e.respondWith(
    (async () => {
      try {
        const res = await fetch(request);
        if (res && res.ok) {
          const cache = await caches.open(CACHE);
          cache.put(request, res.clone());
        }
        return res;
      } catch {
        return (
          (await caches.match(request)) || (await caches.match('./index.html'))
        );
      }
    })()
  );
});
