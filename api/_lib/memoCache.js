// api/_lib/memoCache.js
// Best-effort in-memory cache for serverless (survives warm invocations).

const store = new Map();

export function getMemo(key) {
  const it = store.get(key);
  if (!it) return null;
  if (typeof it.expiresAt === "number" && Date.now() > it.expiresAt) {
    store.delete(key);
    return null;
  }
  return it;
}

export function setMemo(key, value, { ttlMs = 60_000, etag = "" } = {}) {
  const expiresAt = Date.now() + (Number(ttlMs) || 0);
  store.set(key, { value, etag, expiresAt, ts: Date.now() });
  return { value, etag, expiresAt };
}

export async function getOrSetMemo(key, fn, { ttlMs = 60_000 } = {}) {
  const hit = getMemo(key);
  if (hit) return hit;
  const value = await fn();
  return setMemo(key, value, { ttlMs });
}
