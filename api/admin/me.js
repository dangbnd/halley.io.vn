import { parseCookies, verifyToken } from "../_lib/auth.js";
import { readAdminEnv } from "../_lib/admin.js";

const COOKIE = "hb_admin";

export default async function handler(req, res) {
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

  res.statusCode = 200;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ ok: true, user: { username: payload.username, role: payload.role } }));
}
