// api/public/_lib/catalog.js
import { readPublicEnv, parseTabs } from "../../_lib/env.public.js";
import { getMemo, setMemo } from "../../_lib/memoCache.js";
import { fetchTextWithTimeout, parseGVizText, rowsFromGViz, normalizeImageUrl } from "../../_lib/gviz.js";
import { pidOf } from "../../_lib/pid.js";
import { makeEtag } from "../../_lib/http.js";

const PRODUCT_ALIAS = {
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
  order: "order", sapxep: "order", thu_tu: "order", thutu: "order", sort: "order",
};


const MENU_ALIAS = {
  key: "key", ma: "key", code: "key",
  label: "label", ten: "label", name: "label",
  parent: "parent", cha: "parent",
  order: "order", thu_tu: "order", thutu: "order", sort: "order",
};

function splitImages(v) {
  return String(v || "")
    .split(/[|,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function fetchProductsNoCache({ sheetId, tabs, timeoutMs } = {}) {
  const sid = String(sheetId || "").trim();
  const tbs = Array.isArray(tabs) ? tabs : [];
  if (!sid || !tbs.length) return [];

  const base = process.env.VITE_IMAGE_BASE || "/images/";

  const settled = await Promise.allSettled(
    tbs.map(async (t) => {
      const url = `https://docs.google.com/spreadsheets/d/${sid}/gviz/tq?tqx=out:json&headers=1&gid=${t.gid}&t=${Date.now()}`;
      const { ok, txt } = await fetchTextWithTimeout(url, { timeoutMs });
      if (!ok || !txt.includes("google.visualization.Query.setResponse")) return [];
      const json = parseGVizText(txt);
      const rows = rowsFromGViz(json, { alias: PRODUCT_ALIAS });
      return rows.map((r, rowIndex) => {
        const _row = rowIndex + 1;
        const images = splitImages(r.images || r.image || "")
          .map((u) => normalizeImageUrl(u, 700, { base }));
        const p = {
          ...r,
          images,
          image: images[0] || normalizeImageUrl(r.image || "", 700, { base }),
          _tab_gid: String(t.gid),
          _tab_key: String(t.key || ""),
          _row,
        };
        // Create stable _id similar to client
        const rawId = p.id ?? p.ID ?? p.sku ?? p.SKU ?? p.code ?? p.slug ?? "";
        const hasId = String(rawId).trim();
        const k = hasId ? `${String(rawId).trim()}__${p._tab_gid}` : `${p._tab_gid}__r${Number(p._row || 0) || 0}`;
        return { ...p, _id: k };
      });
    })
  );

  const flat = settled.flatMap((r) => (r.status === "fulfilled" ? r.value : []));

  // Deduplicate by pid
  const seen = new Set();
  const out = [];
  for (const p of flat) {
    const pid = pidOf(p);
    if (!pid) continue;
    if (seen.has(pid)) continue;
    seen.add(pid);
    out.push(p);
  }
  return out;
}

async function fetchMenuNoCache({ sheetId, gid, timeoutMs } = {}) {
  const sid = String(sheetId || "").trim();
  const g = String(gid || "").trim();
  if (!sid || !g) return [];

  const url = `https://docs.google.com/spreadsheets/d/${sid}/gviz/tq?tqx=out:json&headers=1&gid=${g}&t=${Date.now()}`;
  const { ok, txt } = await fetchTextWithTimeout(url, { timeoutMs });
  if (!ok || !txt.includes("google.visualization.Query.setResponse")) return [];
  const json = parseGVizText(txt);
  const rows = rowsFromGViz(json, { alias: MENU_ALIAS });
  return rows
    .map((r, idx) => {
      const key = String(r.key || r.code || "").trim();
      if (!key) return null;
      const label = String(r.label || r.name || key).trim();
      const parent = String(r.parent || "").trim();
      const orderRaw = r.order;
      const hasOrder = String(orderRaw ?? "").trim() !== "";
      const order = hasOrder ? Number(orderRaw) : null;
      return { key, label: label || key, parent, order, idx };
    })
    .filter(Boolean);
}

export async function getCatalog({ force = false } = {}) {
  const env = readPublicEnv();
  const tabs = parseTabs(env.productTabsRaw);
  const cacheKey = `catalog:v1:${env.sheetId}:${tabs.map((t) => `${t.gid}:${t.key}`).join("|")}:${env.menuGid}`;

  if (!force) {
    const hit = getMemo(cacheKey);
    if (hit && hit.value && hit.value.products?.length) return hit;
  }

  const products = await fetchProductsNoCache({ sheetId: env.sheetId, tabs, timeoutMs: env.timeoutMs });
  const menu = await fetchMenuNoCache({ sheetId: env.sheetId, gid: env.menuGid, timeoutMs: env.timeoutMs });
  const value = { products, menu, ts: Date.now() };
  const etag = makeEtag({
    // keep hash stable: only depend on pids + menu keys + counts
    p: products.map((p) => pidOf(p)),
    m: menu.map((x) => `${x.key}|${x.parent}|${x.label}|${x.order ?? ""}`),
  });

  return setMemo(cacheKey, value, { ttlMs: env.cacheMs, etag });
}

export function projectProducts(products = [], mode = "full") {
  const isThin = mode === "thin";
  if (!isThin) return products;
  return products.map((p) => ({
    // identity
    _id: p._id,
    id: p.id,
    pid: pidOf(p),
    // listing
    name: p.name || p.title || "",
    images: Array.isArray(p.images) ? p.images : splitImages(p.images || p.image || ""),
    image: p.image || (Array.isArray(p.images) ? p.images[0] : ""),
    category: p.category || "",
    type: p.type || "",
    tags: p.tags || "",
    banner: p.banner || "",
    order: p.order ?? null,
    price: p.price ?? null,
    priceBySize: p.priceBySize ?? null,
    sizes: p.sizes ?? null,
    // sheet provenance
    _tab_gid: p._tab_gid,
    _tab_key: p._tab_key,
    _row: p._row,
  }));
}

export function findByPid(products = [], pid = "") {
  const want = String(pid || "").trim();
  if (!want) return null;
  return products.find((p) => pidOf(p) === want || String(p._id || "") === want) || null;
}
