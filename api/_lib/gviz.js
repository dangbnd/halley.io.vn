// api/_lib/gviz.js
// GViz fetch + parsing shared by public endpoints.

export async function fetchTextWithTimeout(url, { timeoutMs = 12_000 } = {}) {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const t = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : 0;
  try {
    const r = await fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
    const txt = await r.text();
    return { ok: r.ok, status: r.status, txt };
  } finally {
    if (t) clearTimeout(t);
  }
}

export function parseGVizText(txt = "") {
  const s = String(txt || "");
  const m = s.match(/google\.visualization\.Query\.setResponse\((.*)\);?$/s);
  const payload = m ? m[1] : s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1);
  return JSON.parse(payload);
}

function normKey(s = "") {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

export function rowsFromGViz(json, { alias = {} } = {}) {
  const rawCols = (json?.table?.cols || []).map((c, i) => (c?.label || c?.id || `col_${i}`).toString());
  const cols = rawCols.map((c) => alias[normKey(c)] || normKey(c) || c);
  const rows = (json?.table?.rows || []).map((r) => {
    const o = {};
    cols.forEach((key, i) => {
      o[key] = r.c?.[i]?.v ?? "";
    });
    return o;
  });
  return rows;
}

export function normalizeImageUrl(u, max = 700, { base = "/images/" } = {}) {
  if (!u) return "";
  const s = String(u).trim();
  const m =
    s.match(/\/file\/d\/([A-Za-z0-9_-]+)/) ||
    s.match(/\/d\/([A-Za-z0-9_-]+)/) ||
    s.match(/[?&]id=([A-Za-z0-9_-]+)/) ||
    s.match(/uc\?[^#?]*id=([A-Za-z0-9_-]+)/);
  if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w${max}`;
  if (/^https?:\/\//i.test(s)) return s;
  const b = String(base || "/images/").replace(/\/+$/, "") + "/";
  return encodeURI(b + s.replace(/^\/+/, ""));
}
