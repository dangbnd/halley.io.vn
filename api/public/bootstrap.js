import { rateLimit } from "../_lib/rateLimit.js";
import { getClientIp } from "../_lib/admin.js";
import { json, handleIfNoneMatch, setPublicCache, makeEtag } from "../_lib/http.js";
import { getCatalog, projectProducts } from "./_lib/catalog.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { ok: false, error: "Method not allowed" });

  const ip = getClientIp(req) || "unknown";
  if (!rateLimit(req, res, { key: `public_bootstrap:${ip}`, limit: 120, windowMs: 60_000 })) return;

  const mode = String(req.query?.mode || "thin").toLowerCase();
  const limit = Math.max(0, Math.min(800, Number(req.query?.limit || 240) || 240));

  try {
    const cat = await getCatalog({ force: false });
    const itemsAll = projectProducts(cat.value.products || [], mode);
    const items = limit ? itemsAll.slice(0, limit) : itemsAll;
    const menu = cat.value.menu || [];

    const etag = makeEtag({
      // Make it stable: only hash pids of the slice + menu keys
      p: items.map((p) => p.pid || p._id || p.id),
      m: menu.map((x) => `${x.key}|${x.parent}|${x.label}|${x.order ?? ""}`),
      mode,
      limit,
    });

    setPublicCache(res, { sMaxage: 300, swr: 3600 });
    if (etag && handleIfNoneMatch(req, res, etag)) return;
    res.setHeader("ETag", etag);
    return json(res, 200, {
      ok: true,
      ts: cat.value.ts || Date.now(),
      mode,
      limit,
      items,
      menu,
    });
  } catch (e) {
    return json(res, 502, { ok: false, error: String(e?.message || e) });
  }
}
