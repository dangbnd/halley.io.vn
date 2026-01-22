// src/lib/aspect.js

// Legacy (v1) keys stored one localStorage entry per product.
// This can easily bloat storage and slow down the browser when the catalog is large.
const KEY_DISPLAY = "hb_ar_d_"; // display (bucketized) aspect ratio
const KEY_NATURAL = "hb_ar_n_"; // natural aspect ratio

// New (v4) store: one JSON blob with simple LRU pruning.
// Additionally, we include a buckets signature so changing the buckets array
// automatically invalidates cached display ratios (no need to manually clear storage).
const STORE_KEY = "hb_ar_v9";
const STORE_V = 9;

// Buckets used for near-square images to add Pinterest-like variety.
// Changing this array will automatically bust cached display ratios.
// Updated to be more distinct/vertical (avoiding too many near-0.8 values that look alike).
export const BUCKETS = [0.72, 0.63, 0.85, 0.74, 0.93, 0.77, 0.69, 0.86, 0.84];
const BUCKETS_SIG = BUCKETS.join(",");

const MAX_ITEMS = 1500;
const PRUNE_TO = 1200;

function readStore() {
  try {
    if (typeof window === "undefined") return null;
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return { v: STORE_V, b: BUCKETS_SIG, items: {} };
    const obj = JSON.parse(raw);
    if (!obj || obj.v !== STORE_V || obj.b !== BUCKETS_SIG || typeof obj.items !== "object") {
      return { v: STORE_V, b: BUCKETS_SIG, items: {} };
    }
    return obj;
  } catch {
    return { v: STORE_V, b: BUCKETS_SIG, items: {} };
  }
}

function writeStore(obj) {
  try {
    if (typeof window === "undefined") return;
    localStorage.setItem(STORE_KEY, JSON.stringify(obj));
  } catch {
    // ignore (quota/private mode)
  }
}

function pruneStore(obj) {
  try {
    const items = obj?.items || {};
    const keys = Object.keys(items);
    if (keys.length <= MAX_ITEMS) return obj;

    // Keep newest by `at` timestamp.
    keys.sort((a, b) => (Number(items[b]?.at || 0) - Number(items[a]?.at || 0)));
    const keep = keys.slice(0, PRUNE_TO);
    const next = {};
    for (const k of keep) next[k] = items[k];
    return { v: STORE_V, b: BUCKETS_SIG, items: next };
  } catch {
    return obj;
  }
}

function getV3(pid) {
  const store = readStore();
  const it = store?.items?.[pid];
  if (!it) return null;
  // Touch LRU only occasionally to avoid excessive writes.
  return it;
}

function setV3(pid, patch) {
  if (!pid) return;
  const store = readStore();
  const cur = store.items[pid] || {};
  const at = Date.now();
  store.items[pid] = { ...cur, ...patch, at };
  writeStore(pruneStore(store));
  // Best-effort cleanup of legacy keys for this pid.
  try {
    localStorage.removeItem(`${KEY_DISPLAY}${pid}`);
    localStorage.removeItem(`${KEY_NATURAL}${pid}`);
  } catch { }
}

function safeGet(key) {
  try {
    if (typeof window === "undefined") return null;
    const v = localStorage.getItem(key);
    const n = parseFloat(v || "");
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function safeSet(key, n) {
  try {
    if (typeof window === "undefined") return;
    if (!Number.isFinite(n) || n <= 0) return;
    localStorage.setItem(key, String(n));
  } catch { }
}

export function getDisplayAr(pid) {
  if (!pid) return null;
  const v3 = getV3(pid);
  const d2 = v3 ? parseFloat(v3.d) : NaN;
  if (Number.isFinite(d2) && d2 > 0) return d2;
  // Fallback to legacy key for backward compatibility.
  return safeGet(`${KEY_DISPLAY}${pid}`);
}

export function setDisplayAr(pid, ar) {
  if (!pid) return;
  if (!Number.isFinite(ar) || ar <= 0) return;
  setV3(pid, { d: ar });
}

export function getNaturalAr(pid) {
  if (!pid) return null;
  const v3 = getV3(pid);
  const n2 = v3 ? parseFloat(v3.n) : NaN;
  if (Number.isFinite(n2) && n2 > 0) return n2;
  return safeGet(`${KEY_NATURAL}${pid}`);
}

export function setNaturalAr(pid, ar) {
  if (!pid) return;
  if (!Number.isFinite(ar) || ar <= 0) return;
  setV3(pid, { n: ar });
}

function stableHash(str = "") {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  // Use sin to scatter bits more chaotically for similar strings (like "Nam (1)", "Nam (2)")
  const x = Math.sin(h) * 10000;
  return Math.floor((x - Math.floor(x)) * 1000);
}

// Make pins feel like Pinterest even when the source images are mostly square/uniform.
// We only "vary" the display aspect ratio when the natural ratio is somewhat standard (square/portrait/landscape).
// Extreme panoramas or tall infographics are left alone.
export function adjustAspectRatio(naturalRatio, stableKey) {
  const r = Number(naturalRatio);
  const val = (!Number.isFinite(r) || r <= 0) ? 1 : r;

  // Widen the range to include almost ALL standard images (0.5 to 1.5 covers 1:2 to 3:2)
  // This forces "boring" grids to become staggered.
  if (val > 0.5 && val < 1.5) {
    // Use hash-based randomization for all items.
    // This ensures proper distribution even when PIDs have shared suffixes.
    const keyStr = String(stableKey || "");
    const h = stableHash(keyStr);
    const idx = h % BUCKETS.length;
    return BUCKETS[idx];
  }

  return val;
}
