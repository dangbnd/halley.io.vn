// public/sw.js
// Image cache for weserv with basic TTL + max entries eviction.
// (No Workbox deps)

const CACHE = "img-v2";
const META = "img-meta-v2";

// Cache for public API JSON (bootstrap/products/menu/product)
const API_CACHE = "api-v1";
const API_META = "api-meta-v1";

const MAX_ENTRIES = 350;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const API_MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes

function metaKey(url) {
  return `https://meta.local/ts?u=${encodeURIComponent(url)}`;
}

function metaKeyApi(url) {
  return `https://meta.local/api-ts?u=${encodeURIComponent(url)}`;
}

async function getTs(url) {
  try {
    const meta = await caches.open(META);
    const res = await meta.match(metaKey(url));
    if (!res) return 0;
    const t = parseInt(await res.text(), 10);
    return Number.isFinite(t) ? t : 0;
  } catch {
    return 0;
  }
}

async function getTsApi(url) {
  try {
    const meta = await caches.open(API_META);
    const res = await meta.match(metaKeyApi(url));
    if (!res) return 0;
    const t = parseInt(await res.text(), 10);
    return Number.isFinite(t) ? t : 0;
  } catch {
    return 0;
  }
}

async function setTs(url, ts) {
  try {
    const meta = await caches.open(META);
    await meta.put(metaKey(url), new Response(String(ts), { headers: { "content-type": "text/plain" } }));
  } catch {
    // ignore
  }
}

async function setTsApi(url, ts) {
  try {
    const meta = await caches.open(API_META);
    await meta.put(metaKeyApi(url), new Response(String(ts), { headers: { "content-type": "text/plain" } }));
  } catch {
    // ignore
  }
}

async function cleanup(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_ENTRIES) return;

    // Oldest-first eviction based on our META timestamps.
    const scored = [];
    for (const req of keys) {
      const url = req.url;
      // Skip meta.local keys if they somehow ended up here.
      if (url.startsWith("https://meta.local/")) continue;
      const ts = await getTs(url);
      scored.push({ req, ts: ts || 0 });
    }

    scored.sort((a, b) => a.ts - b.ts);
    const over = Math.max(0, scored.length - MAX_ENTRIES);
    for (let i = 0; i < over; i++) {
      const it = scored[i];
      await cache.delete(it.req);
    }
  } catch {
    // ignore
  }
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // 1) Weserv image caching
  if (url.hostname === "images.weserv.nl") {
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(e.request);

      const now = Date.now();
      const ts = await getTs(e.request.url);
      const fresh = ts && now - ts < MAX_AGE_MS;

      // Fresh cache hit
      if (hit && fresh) return hit;

      // Stale-while-revalidate: return cache (even stale) but update in background.
      const fetchAndUpdate = fetch(e.request)
        .then(async (res) => {
          if (res && res.ok) {
            await cache.put(e.request, res.clone());
            await setTs(e.request.url, Date.now());
            cleanup(cache);
          }
          return res;
        })
        .catch(() => hit);

        return hit || fetchAndUpdate;
      })()
    );
    return;
  }

  // 2) Public API caching (same-origin)
  if (e.request.method === "GET" && url.origin === self.location.origin && url.pathname.startsWith("/api/public/")) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(API_CACHE);
        const hit = await cache.match(e.request);

        const now = Date.now();
        const ts = await getTsApi(e.request.url);
        const fresh = ts && now - ts < API_MAX_AGE_MS;

        if (hit && fresh) return hit;

        const fetchAndUpdate = fetch(e.request)
          .then(async (res) => {
            if (res && res.ok) {
              await cache.put(e.request, res.clone());
              await setTsApi(e.request.url, Date.now());
            }
            return res;
          })
          .catch(() => hit);

        return hit || fetchAndUpdate;
      })()
    );
    return;
  }
});
