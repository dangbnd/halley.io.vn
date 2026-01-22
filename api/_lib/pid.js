// api/_lib/pid.js
// Keep pid logic consistent with src/utils/pid.js

export function pidOf(p = {}) {
  const v = String(p._id || p.uid || p.code || p.slug || p.pid || p.id || "").trim();
  if (v) return v;

  const tab = String(p._tab_gid || "").trim();
  const row = String(p._row || "").trim();
  if (tab && row) return `${tab}__r${row}`;

  const cat = String(p.category || "").trim();
  const id0 = String(p.id || "").trim();
  if (cat || id0) return `${cat}:${id0 || "_"}`;

  const img = Array.isArray(p.images) ? String(p.images[0] || "") : String(p.image || "");
  const name = String(p.name || p.title || "");
  return `anon:${(img || name || "item").slice(0, 80)}`;
}
