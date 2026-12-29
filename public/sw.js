/* EasyPips AI service worker — installable Windows/desktop PWA.
 *
 * Offline shell + static-asset cache ONLY. Live data is never cached:
 * cross-origin requests (signal API, live prices/SSE, Supabase) and
 * same-origin /api/ requests always go straight to the network, so the
 * installed app can never show stale signals or prices from cache.
 * Bump VERSION when the precache list or strategy changes. */
const VERSION = "v1";
const STATIC_CACHE = `easypips-static-${VERSION}`;
const PAGE_CACHE = `easypips-pages-${VERSION}`;
const PRECACHE = [
  "/offline.html",
  "/manifest.webmanifest",
  "/easypips-bull-logo.svg",
  "/icons/icon-192.webp",
  "/icons/icon-512.webp",
  "/icons/icon-maskable-512.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE && key !== PAGE_CACHE)
          .map((key) => caches.delete(key))
      );
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  /* Live data: never intercept. Signal API, price stream and auth live
     on other origins; /api/ is same-origin but still live. */
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  /* Page navigations: network first so a new deploy is picked up
     immediately; fall back to the cached app shell, then offline page. */
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preload = await event.preloadResponse;
          const response = preload || (await fetch(request));
          if (response.ok && url.pathname === "/") {
            const cache = await caches.open(PAGE_CACHE);
            cache.put("/", response.clone());
          }
          return response;
        } catch {
          const cache = await caches.open(PAGE_CACHE);
          return (
            (await cache.match("/")) ||
            (await caches.match("/offline.html")) ||
            Response.error()
          );
        }
      })()
    );
    return;
  }

  /* Hashed build assets are immutable: cache first. */
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  /* Icons, logo, fonts and other static files: stale-while-revalidate. */
  if (["image", "font", "style", "script"].includes(request.destination)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
  }
  /* Everything else: network only. */
});
