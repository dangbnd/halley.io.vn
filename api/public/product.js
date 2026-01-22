import { rateLimit } from "../_lib/rateLimit.js";
import { getClientIp } from "../_lib/admin.js";
import { json, handleIfNoneMatch, setPublicCache, makeEtag } from "../_lib/http.js";
import { getCatalog, findByPid } from "./_lib/catalog.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { ok: false, error: "Method not allowed" });

  const ip = getClientIp(req) || "unknown";
  if (!rateLimit(req, res, { key: `public_product:${ip}`, limit: 240, windowMs: 60_000 })) return;

  const pid = String(req.query?.pid || "").trim();
  if (!pid) return json(res, 400, { ok: false, error: "Missing pid" });

  try {
    const cat = await getCatalog({ force: false });
    const p = findByPid(cat.value.products || [], pid);
    if (!p) return json(res, 404, { ok: false, error: "Not found" });

    const etag = makeEtag({ pid, p });
    setPublicCache(res, { sMaxage: 300, swr: 3600 });
    if (etag && handleIfNoneMatch(req, res, etag)) return;
    res.setHeader("ETag", etag);
    return json(res, 200, { ok: true, item: p });
  } catch (e) {
    return json(res, 502, { ok: false, error: String(e?.message || e) });
  }
}
