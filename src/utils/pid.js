// pid = khóa duy nhất toàn cục cho sản phẩm
// Ưu tiên các trường đã duy nhất nếu có, cuối cùng fallback category:id
export const pidOf = (p = {}) =>
  // IMPORTANT:
  // _id is generated in sheets.multi.js as a stable unique key (row/tab scoped).
  // If we don't prefer _id, React keys can collide -> wrong cards shown, masonry drift,
  // and "search shows unrelated items" symptoms.
  (() => {
    const v = String(
      p._id ||
      p.uid ||
      p.code ||
      p.slug ||
      p.pid ||
      p.id ||
      ""
    ).trim();
    if (v) return v;

    // Last resort fallback: try to construct a stable key from sheet row/tab,
    // then from image/name. Never return ":" or empty string.
    const tab = String(p._tab_gid || "").trim();
    const row = String(p._row || "").trim();
    if (tab && row) return `${tab}__r${row}`;

    const cat = String(p.category || "").trim();
    const id0 = String(p.id || "").trim();

    // CRITICAL FIX: Only use "Category:ID" if we actually have a unique ID.
    // If ID is missing, we must NOT return just "Category" (or "3D:_"), 
    // because that makes all items in the category duplicates.
    if (cat && id0) return `${cat}:${id0}`;
    if (id0) return id0;

    const img = Array.isArray(p.images) ? String(p.images[0] || "") : String(p.image || "");
    const name = String(p.name || p.title || "");
    return `anon:${(img || name || "item").slice(0, 80)}`;
  })();
