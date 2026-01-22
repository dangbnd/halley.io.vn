import { rateLimit } from "../_lib/rateLimit.js";
import { getClientIp } from "../_lib/admin.js";
import { json, handleIfNoneMatch, setPublicCache } from "../_lib/http.js";
import { getCatalog, projectProducts } from "./_lib/catalog.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { ok: false, error: "Method not allowed" });

  const ip = getClientIp(req) || "unknown";
  if (!rateLimit(req, res, { key: `public_products:${ip}`, limit: 120, windowMs: 60_000 })) return;

  const mode = String(req.query?.mode || "thin").toLowerCase();

  try {
    const cat = await getCatalog({ force: false });
    const etag = cat?.etag || "";
    setPublicCache(res, { sMaxage: 60, swr: 600 });
    if (etag && handleIfNoneMatch(req, res, etag)) return;
    res.setHeader("ETag", etag);
    return json(res, 200, { ok: true, ts: cat?.value?.ts || Date.now(), items: projectProducts(cat.value.products, mode) });
  } catch (e) {
    return json(res, 502, { ok: false, error: String(e?.message || e) });
  }
}
