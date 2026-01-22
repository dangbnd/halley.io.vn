import { parseCookies, verifyToken } from "../_lib/auth.js";
import { readAdminEnv, getClientIp } from "../_lib/admin.js";
import { rateLimit } from "../_lib/rateLimit.js";

const COOKIE = "hb_admin";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
    return;
  }

  // Basic burst protection
  const ip = getClientIp(req) || "unknown";
  if (!rateLimit(req, res, { key: `admin_gs:${ip}`, limit: 30, windowMs: 60_000 })) return;

  const cookies = parseCookies(req);
  const token = cookies[COOKIE] || "";

  const env = readAdminEnv();
  const secret = env.jwtSecret;
  if (!secret || String(secret).length < 16) {
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: false, error: "Missing or weak ADMIN_JWT_SECRET" }));
    return;
  }

  const payload = verifyToken(token, secret);
  if (!payload) {
    res.statusCode = 401;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: false, error: "UNAUTHORIZED" }));
    return;
  }

  const WEBAPP = process.env.GS_WEBAPP_URL || process.env.VITE_GS_WEBAPP_URL || "";
  if (!WEBAPP) {
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: false, error: "Missing GS_WEBAPP_URL" }));
    return;
  }

  let body = {};
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  } catch {
    body = {};
  }

  try {
    const r = await fetch(WEBAPP, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const txt = await r.text();
    res.statusCode = r.status;
    res.setHeader("content-type", r.headers.get("content-type") || "application/json");
    res.end(txt);
  } catch (e) {
    res.statusCode = 502;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: false, error: String(e?.message || e) }));
  }
}
