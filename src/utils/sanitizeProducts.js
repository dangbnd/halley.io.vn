// src/utils/sanitizeProducts.js
// Ensure every product has a stable unique _id so masonry keys never collide.
// This protects against legacy caches and partially-loaded bootstrap payloads.

function safeStr(v) {
  return String(v ?? "").trim();
}

function hash32(s) {
  // tiny deterministic hash (non-crypto)
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // unsigned
  return (h >>> 0).toString(36);
}

export function ensureStableIds(items = []) {
  const arr = Array.isArray(items) ? items : [];
  const seen = new Set();
  const out = [];

  for (let i = 0; i < arr.length; i++) {
    const p0 = arr[i] || {};
    let id = safeStr(p0._id);

    // Prefer existing _id (new builds)
    if (!id) {
      // Try to reconstruct from sheet provenance
      const tab = safeStr(p0._tab_gid);
      const row = safeStr(p0._row);
      if (tab && row) id = `${tab}__r${row}`;
    }

    if (!id) {
      // Try stable business IDs
      const raw = safeStr(p0.uid || p0.code || p0.slug || p0.pid || p0.id);
      const tab = safeStr(p0._tab_gid);
      if (raw && tab) id = `${raw}__${tab}`;
      else if (raw) id = raw;
    }

    if (!id) {
      // Ultimate fallback: derive from image/name + index (prevents collisions)
      const img = Array.isArray(p0.images) ? safeStr(p0.images[0]) : safeStr(p0.image);
      const name = safeStr(p0.name || p0.title);
      id = `anon_${hash32(`${img}|${name}`)}__i${i}`;
    }

    // Guard: de-dup if something still collides
    let finalId = id;
    if (seen.has(finalId)) {
      finalId = `${id}__dup${i}`;
    }
    seen.add(finalId);

    out.push({ ...p0, _id: finalId });
  }

  return out;
}

export function looksValidForMasonry(items = []) {
  if (!Array.isArray(items) || items.length < 5) return false;
  let ok = 0;
  const seen = new Set();
  for (let i = 0; i < Math.min(items.length, 80); i++) {
    const id = safeStr(items[i]?._id);
    if (!id) return false;
    if (seen.has(id)) return false;
    seen.add(id);
    ok++;
  }
  return ok >= 5;
}
