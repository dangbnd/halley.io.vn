// src/services/sheets.multi.js

/* ---------- Parse env multi-tab ---------- */
export function readProductTabsFromEnv() {
  const raw0 = String(import.meta.env?.VITE_PRODUCT_TABS || "");
  const raw = raw0.trim().replace(/^['"]|['"]$/g, ""); // bỏ nháy bọc

  const tokens = raw
    .replace(/\r\n?/g, "\n")
    .split(/[\n,]+/)
    .map(s => s.trim())
    .filter(Boolean);

  const tabs = [];
  for (const tok of tokens) {
    const m = tok.match(/^(\d+)\s*:\s*(.+)$/); // <gid>:<label>
    if (!m) continue;
    tabs.push({ gid: m[1], key: m[2].trim() });
  }
  return tabs;
}

/* ---------- Ảnh Drive → thumbnail ---------- */
export function normalizeImageUrl(u, max = 700) {
  if (!u) return "";
  const s = String(u).trim();
  const m =
    s.match(/\/file\/d\/([A-Za-z0-9_-]+)/) ||
    s.match(/\/d\/([A-Za-z0-9_-]+)/) ||
    s.match(/[?&]id=([A-Za-z0-9_-]+)/) ||
    s.match(/uc\?[^#?]*id=([A-Za-z0-9_-]+)/);
  if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w${max}`;
  if (/^https?:\/\//i.test(s)) return s;
  const base = (import.meta.env.VITE_IMAGE_BASE || "/images/").replace(/\/+$/, "") + "/";
  return encodeURI(base + s.replace(/^\/+/, ""));
}

/* ---------- GViz fetch + chuẩn hoá cột ---------- */
async function fetchGViz({ sheetId, gid }) {
  // `headers=1` treats the first row as column labels (recommended for stable parsing).
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&headers=1&gid=${gid}&t=${Date.now()}`;
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutMs = Number(import.meta.env.VITE_GVIZ_TIMEOUT_MS || 12000);
  const t = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : 0;
  const txt = await fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined }).then(r => r.text());
  if (t) clearTimeout(t);

  let json;
  try {
    const m = txt.match(/google\.visualization\.Query\.setResponse\((.*)\);?$/s);
    const payload = m ? m[1] : txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1);
    json = JSON.parse(payload);
  } catch (e) {
    console.error("GViz parse fail for gid", gid, e);
    return [];
  }

  const rawCols = (json.table?.cols || []).map((c, i) => (c?.label || c?.id || `col_${i}`).toString());

  const normKey = (s = "") =>
    s.toString()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");

  const alias = {
    // ID column - safe aliases only (avoid conflicts with other columns)
    id: "id", stt: "id", product_id: "id",
    // Name
    ten: "name", name: "name", title: "name",
    gia: "price", price: "price",
    hinh: "images", hinhanh: "images", image: "images", images: "images", img: "images",
    size: "sizes", sizes: "sizes",
    price_by_size: "priceBySize", pricebysize: "priceBySize", price_by_sizes: "priceBySize",
    mo_ta: "description", mota: "description", desc: "description", description: "description",
    danh_muc: "category", category: "category",
    loai: "type", type: "type", typeid: "typeId", type_id: "typeId",
    banner: "banner",
    tag: "tags", tags: "tags",
    order: "order", sapxep: "order", thu_tu: "order", thutu: "order", sort: "order"
  };


  const cols = rawCols.map((c) => alias[normKey(c)] || normKey(c) || c);

  const rows = (json.table?.rows || []).map((r) => {
    const o = {};
    cols.forEach((key, i) => { o[key] = r.c?.[i]?.v ?? ""; });
    return o;
  });

  return rows;
}

/* ---------- util ---------- */
function slugify(s = "") {
  return s.toString()
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

/* ---------- Client cache (localStorage) ---------- */
function makeCacheKey(sheetId, tabs) {
  const sig = (Array.isArray(tabs) ? tabs : [])
    .map((t) => `${String(t.gid || "").trim()}:${String(t.key || "").trim()}`)
    .join("|");
  // Bump version to avoid reading older cache shapes that may miss _id/_tab fields
  // and cause masonry key collisions (blank gaps / drifting cards).
  return `hb_products_cache_v2__${sheetId}__${sig}`;
}

function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || !Array.isArray(obj.data) || typeof obj.ts !== "number") return null;
    return obj;
  } catch {
    return null;
  }
}

function writeCache(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // ignore (private mode / storage full)
  }
}

export function clearProductCache() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("hb_products_cache_v2__")) {
        keys.push(k);
      }
    }
    keys.forEach(k => localStorage.removeItem(k));
    console.log("Cleared product cache", keys);
  } catch (e) {
    console.warn("Failed to clear cache", e);
  }
}

/* ---------- Load nhiều tab sản phẩm ---------- */
export async function fetchProductsFromTabs({ sheetId, tabs, normalize } = {}) {
  // Prefer PUBLIC API (server-side cached) for Pinterest-level speed.
  // Fallback to client-side GViz when API is not available (local dev).
  const preferApi = String(import.meta.env.VITE_PREFER_PUBLIC_API ?? "1") !== "0";
  if (preferApi) {
    try {
      const { fetchProducts } = await import("./public.api.js");
      const j = await fetchProducts({ mode: "full" });
      const items = Array.isArray(j?.items) ? j.items : [];
      if (items.length) {
        // Mark full so detail view knows it can skip per-item fetch
        return items.map((p) => ({ ...p, _full: true }));
      }
    } catch {
      // ignore and fallback to GViz
    }
  }

  // Back to client-side GViz fetch (same behavior as 11_Ver1.zip) so local Vite demo works
  // and images continue to come directly from Google Drive.
  const sid = sheetId || String(import.meta.env?.VITE_SHEET_ID || "").trim();
  const tbs = Array.isArray(tabs) && tabs.length ? tabs : readProductTabsFromEnv();

  if (!sid || !Array.isArray(tbs) || !tbs.length) return [];

  // Speed: cache products in localStorage with TTL (default = 10 minutes).
  // This dramatically reduces "first load" time after the first visit.
  const ttl = Number(import.meta.env.VITE_PRODUCTS_CACHE_TTL_MS || 600000);
  const cacheKey = typeof window !== "undefined" ? makeCacheKey(sid, tbs) : "";
  if (cacheKey && ttl > 0) {
    const cached = readCache(cacheKey);
    if (cached && Date.now() - cached.ts < ttl) {
      return cached.data;
    }
  }

  // tải song song các tab (resilient: keep partial data if a tab fails)
  const settled = await Promise.allSettled(
    tbs.map(async (t) => {
      const rows = await fetchGViz({ sheetId: sid, gid: t.gid });
      return rows.map((r, rowIndex) => {
        const _row = rowIndex + 1;
        // chuẩn hoá ảnh NGAY tại đây nếu muốn nhỏ hơn
        // NOTE: split by pipe, comma, or newline (same as original 11_Ver1.zip)
        // Keep the regex on ONE LINE to avoid esbuild "Unterminated regular expression".
        const images = String(r.images || r.image || "")
          .split(/[|,\n]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((u) => normalizeImageUrl(u, 700));

        const base = {
          ...r,
          images,
          image: images[0] || normalizeImageUrl(r.image || "", 700),
          _tab_gid: String(t.gid),
          _tab_key: String(t.key || ""),
          _row,
        };

        // optional external normalize hook
        return typeof normalize === "function" ? normalize(base) : base;
      });
    })
  );

  const lists = settled
    .map((r, i) => {
      if (r.status === "fulfilled") return r.value;
      console.warn("GViz tab fetch failed", { tab: tbs[i], error: String(r.reason || "") });
      return [];
    });

  const flat = lists.flat();

  // dedupe theo "id + tab", nếu không có id thì fallback theo (gid + row).
  // NOTE: Đây là nơi tạo khóa ổn định. Tránh dùng name/slug vì name có thể thay đổi.
  const seen = new Set();
  const out = [];

  for (const p of flat) {
    const rawId = p.id ?? p.ID ?? p.sku ?? p.SKU ?? p.code ?? p.slug ?? "";
    const hasId = String(rawId).trim();

    const k = hasId
      ? `${String(rawId).trim()}__${p._tab_gid}`
      : `${p._tab_gid}__r${Number(p._row || 0) || 0}`;

    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ ...p, _id: k, _full: true });
  }
  if (cacheKey && ttl > 0) writeCache(cacheKey, out);
  return out;
}