import { rateLimit } from "../_lib/rateLimit.js";
import { getClientIp } from "../_lib/admin.js";
import { json, handleIfNoneMatch, setPublicCache, makeEtag } from "../_lib/http.js";
import { getCatalog } from "./_lib/catalog.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { ok: false, error: "Method not allowed" });

  const ip = getClientIp(req) || "unknown";
  if (!rateLimit(req, res, { key: `public_menu:${ip}`, limit: 120, windowMs: 60_000 })) return;

  try {
    const cat = await getCatalog({ force: false });
    // Menu can have its own etag even if products change.
    const menu = cat.value.menu || [];
    const etag = makeEtag(menu.map((x) => `${x.key}|${x.parent}|${x.label}|${x.order ?? ""}`));
    setPublicCache(res, { sMaxage: 120, swr: 1800 });
    if (etag && handleIfNoneMatch(req, res, etag)) return;
    res.setHeader("ETag", etag);
    return json(res, 200, { ok: true, ts: cat?.value?.ts || Date.now(), items: menu });
  } catch (e) {
    return json(res, 502, { ok: false, error: String(e?.message || e) });
  }
}
