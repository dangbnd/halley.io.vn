import { signToken, setCookie } from "../_lib/auth.js";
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

  // Burst protection against brute force
  const ip = getClientIp(req) || "unknown";
  if (!rateLimit(req, res, { key: `admin_login:${ip}`, limit: 8, windowMs: 60_000 })) return;

  let body = {};
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  } catch {
    body = {};
  }

  const { username, password } = body || {};
  const env = readAdminEnv();

  if (!env.user || !env.pass) {
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: false, error: "Missing ADMIN_USER/ADMIN_PASS on server" }));
    return;
  }

  if (!env.jwtSecret || String(env.jwtSecret).length < 16) {
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        ok: false,
        error: "Missing or weak ADMIN_JWT_SECRET (must be set, min 16 chars)",
      })
    );
    return;
  }

  const ok = String(username || "") === env.user && String(password || "") === env.pass;
  if (!ok) {
    res.statusCode = 401;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: false, error: "Sai tài khoản hoặc mật khẩu" }));
    return;
  }

  const token = signToken(
    { username: env.user, role: env.role },
    env.jwtSecret,
    { expiresInSeconds: 7 * 24 * 60 * 60 }
  );

  setCookie(res, COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAgeSeconds: 7 * 24 * 60 * 60,
  });

  res.statusCode = 200;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ ok: true, user: { username: env.user, role: env.role } }));
}
