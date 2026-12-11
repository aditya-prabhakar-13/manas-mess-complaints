// ============================================================
// SERVICE WORKER — Manas Hostel Mess Complaint Portal PWA
// Strategy: Network-first with offline fallback
// ============================================================

const CACHE_NAME = "smc-complaint-v2";

// Shell assets to pre-cache on install
const PRECACHE_URLS = [
  "/",
  "/feedback",
  "/login",
  "/offline",
  "/icon-512.png",
];

// ── Install: pre-cache shell ────────────────────────────────
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

// ── Activate: clean up old caches ───────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ── Fetch: network-first, fallback to cache ─────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Skip non-GET requests (form submissions, API calls)
  if (request.method !== "GET") return;

  // Skip Next.js internals and API routes
  const url = new URL(request.url);
  if (
    url.pathname.startsWith("/_next/") ||
    url.pathname.startsWith("/api/")
  ) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        // Cache successful responses for offline use
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, clone);
          });
        }
        return response;
      })
      .catch(() => {
        // Network failed → try cache
        return caches.match(request).then((cached) => {
          if (cached) return cached;

          // For navigation requests, show offline page
          if (request.mode === "navigate") {
            return caches.match("/offline");
          }

          return new Response("Offline", {
            status: 503,
            statusText: "Service Unavailable",
          });
        });
      })
  );
});
