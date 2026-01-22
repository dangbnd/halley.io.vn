// src/services/menu.sheet.js
// Fetch menu taxonomy from a dedicated Google Sheet tab (GViz).

// Expected columns:
// - key
// - label
// - parent
// - order

function normKey(s = "") {
  return String(s || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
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
    // ignore
  }
}

async function fetchGViz({ sheetId, gid }) {
  // IMPORTANT: `headers=1` makes GViz treat the first row as column labels.
  // Without it, cols often come back as A/B/C... and the parser won't find key/label/parent/order.
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&headers=1&gid=${gid}&t=${Date.now()}`;
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutMs = Number(import.meta.env.VITE_GVIZ_TIMEOUT_MS || 12000);
  const t = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : 0;
  const txt = await fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined }).then((r) => r.text());
  if (t) clearTimeout(t);

  // When the sheet/tab is not shared publicly, Google often returns an HTML login page.
  // In that case, parsing will fail and we should NOT cache an empty menu.
  if (!txt.includes("google.visualization.Query.setResponse")) {
    console.warn(
      "Menu GViz response does not look like JSON. Make sure the Google Sheet is shared as 'Anyone with the link can view' or published to web.",
      { gid }
    );
    return [];
  }

  let json;
  try {
    const m = txt.match(/google\.visualization\.Query\.setResponse\((.*)\);?$/s);
    const payload = m ? m[1] : txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1);
    json = JSON.parse(payload);
  } catch (e) {
    console.error("GViz parse fail for menu gid", gid, e);
    return [];
  }

  const rawCols = (json.table?.cols || []).map((c, i) => (c?.label || c?.id || `col_${i}`).toString());

  const alias = {
    key: "key",
    ma: "key",
    code: "key",
    label: "label",
    ten: "label",
    name: "label",
    parent: "parent",
    cha: "parent",
    order: "order",
    thu_tu: "order",
    thutu: "order",
    sort: "order",
  };

  const cols = rawCols.map((c) => alias[normKey(c)] || normKey(c) || c);
  // Preserve row order from the sheet so the UI can match the sheet ordering.
  // GViz returns rows in-sheet order, so we attach a stable index.
  const rows = (json.table?.rows || []).map((r, idx) => {
    const o = { _i: idx };
    cols.forEach((k, i) => {
      o[k] = r.c?.[i]?.v ?? "";
    });
    return o;
  });
  return rows;
}

function makeCacheKey(sheetId, gid) {
  return `hb_menu_cache_v1__${sheetId}__${gid}`;
}

export function readMenuGidFromEnv() {
  const raw0 = String(import.meta.env?.VITE_MENU_GID || "");
  const raw = raw0.trim().replace(/^['"]|['"]$/g, "");
  return raw;
}

export async function fetchMenuItems({ sheetId, gid } = {}) {
  // Prefer server-side cached API in production.
  const preferApi = String(import.meta.env.VITE_PREFER_PUBLIC_API ?? "1") !== "0";
  if (preferApi) {
    try {
      const { fetchMenu } = await import("./public.api.js");
      const j = await fetchMenu();
      const items = Array.isArray(j?.items) ? j.items : [];
      if (items.length) return items;
    } catch {
      // ignore and fallback
    }
  }

  const sid = sheetId || String(import.meta.env?.VITE_SHEET_ID || "").trim();
  const g = String(gid || readMenuGidFromEnv() || "").trim();
  if (!sid || !g) return [];

  const ttl = Number(import.meta.env.VITE_MENU_CACHE_TTL_MS || 600000);
  const cacheKey = typeof window !== "undefined" ? makeCacheKey(sid, g) : "";

  let cached = null;
  if (cacheKey && ttl > 0) {
    cached = readCache(cacheKey);
    // IMPORTANT: Do NOT trust an empty cached taxonomy.
    // This happens when the sheet is not public yet (GViz returns HTML/login)
    // or when network is temporarily blocked.
    // If we keep returning an empty cache, the menu will look "mất hết" until TTL expires.
    if (cached && Array.isArray(cached.data) && cached.data.length > 0 && Date.now() - cached.ts < ttl) {
      return cached.data;
    }
  }

  const rows = await fetchGViz({ sheetId: sid, gid: g });
  const out = rows
    .map((r) => {
      const key = String(r.key || r.code || "").trim();
      const label = String(r.label || r.name || "").trim();
      const parent = String(r.parent || "").trim();
      const orderRaw = r.order;
      const hasOrder = String(orderRaw ?? "").trim() !== "";
      const order = hasOrder ? Number(orderRaw) : null;
      const idx = Number(r._i ?? 0) || 0;
      if (!key) return null;
      return { key, label: label || key, parent, order, idx };
    })
    .filter(Boolean);

  // Only cache when we actually got something.
  if (cacheKey && ttl > 0 && out.length > 0) {
    writeCache(cacheKey, out);
    return out;
  }

  // If fetch failed (out is empty) but we have a previous non-empty cache, keep it.
  if (cached && Array.isArray(cached.data) && cached.data.length > 0) return cached.data;
  return out;
}
