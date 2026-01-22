// api/_lib/env.public.js
// Server-side env reader for PUBLIC catalog endpoints.

function stripQuotes(s = "") {
  const x = String(s || "").trim();
  return x.replace(/^['"]|['"]$/g, "");
}

export function readPublicEnv() {
  const sheetId =
    stripQuotes(process.env.SHEET_ID || "") ||
    stripQuotes(process.env.VITE_SHEET_ID || "");

  const productTabsRaw =
    stripQuotes(process.env.PRODUCT_TABS || "") ||
    stripQuotes(process.env.VITE_PRODUCT_TABS || "");

  const menuGid =
    stripQuotes(process.env.MENU_GID || "") ||
    stripQuotes(process.env.VITE_MENU_GID || "");

  // Caching knobs (server-only override)
  const cacheMs = Number(process.env.PUBLIC_CACHE_MS || 5 * 60_000);
  const timeoutMs = Number(process.env.PUBLIC_GVIZ_TIMEOUT_MS || 12_000);

  return {
    sheetId,
    productTabsRaw,
    menuGid,
    cacheMs: Number.isFinite(cacheMs) ? cacheMs : 5 * 60_000,
    timeoutMs: Number.isFinite(timeoutMs) ? timeoutMs : 12_000,
  };
}

export function parseTabs(raw = "") {
  const tokens = String(raw || "")
    .trim()
    .replace(/\r\n?/g, "\n")
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const tabs = [];
  for (const tok of tokens) {
    const m = tok.match(/^(\d+)\s*:\s*(.+)$/); // <gid>:<label>
    if (!m) continue;
    tabs.push({ gid: m[1], key: m[2].trim() });
  }
  return tabs;
}
