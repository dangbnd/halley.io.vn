// api/_lib/http.js
import crypto from "crypto";

export function json(res, statusCode, body, { headers = {} } = {}) {
  res.statusCode = statusCode;
  res.setHeader("content-type", "application/json; charset=utf-8");
  for (const [k, v] of Object.entries(headers || {})) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

export function makeEtag(data) {
  // weak etag is fine here (stable over identical payload)
  const h = crypto.createHash("sha1").update(JSON.stringify(data)).digest("base64url");
  return `W/\"${h}\"`;
}

export function handleIfNoneMatch(req, res, etag) {
  const inm = String(req.headers?.["if-none-match"] || "").trim();
  if (etag && inm && inm === etag) {
    res.statusCode = 304;
    res.setHeader("ETag", etag);
    res.end();
    return true;
  }
  return false;
}

export function setPublicCache(res, { sMaxage = 60, swr = 600 } = {}) {
  // Vercel/Edge: `s-maxage` caches at CDN, `stale-while-revalidate` gives instant responses.
  res.setHeader("Cache-Control", `public, max-age=0, s-maxage=${sMaxage}, stale-while-revalidate=${swr}`);
}
