import crypto from "crypto";

function b64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function b64urlJson(obj) {
  return b64url(JSON.stringify(obj));
}

function signHmac(data, secret) {
  return b64url(crypto.createHmac("sha256", secret).update(data).digest());
}

export function signToken(payload, secret, { expiresInSeconds = 7 * 24 * 60 * 60 } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const body = { ...payload, iat: now, exp: now + expiresInSeconds };
  const p1 = b64urlJson(header);
  const p2 = b64urlJson(body);
  const data = `${p1}.${p2}`;
  const sig = signHmac(data, secret);
  return `${data}.${sig}`;
}

export function verifyToken(token, secret) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [p1, p2, sig] = parts;
  const data = `${p1}.${p2}`;
  const expected = signHmac(data, secret);
  // constant time compare
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  let payload;
  try {
    payload = JSON.parse(Buffer.from(p2.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload?.exp && now > payload.exp) return null;
  return payload;
}

export function parseCookies(req) {
  const h = req.headers?.cookie || "";
  const out = {};
  h.split(";").forEach((p) => {
    const idx = p.indexOf("=");
    if (idx < 0) return;
    const k = p.slice(0, idx).trim();
    const v = p.slice(idx + 1).trim();
    if (!k) return;
    out[k] = decodeURIComponent(v);
  });
  return out;
}

export function setCookie(res, name, value, opts = {}) {
  const {
    httpOnly = true,
    // Local dev is usually http://localhost => Secure cookie would be dropped.
    // In production (Vercel), NODE_ENV is 'production' so Secure will be enabled.
    secure = process.env.NODE_ENV === "production",
    sameSite = "Lax",
    path = "/",
    maxAgeSeconds,
  } = opts;

  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (path) parts.push(`Path=${path}`);
  if (maxAgeSeconds != null) parts.push(`Max-Age=${maxAgeSeconds}`);
  if (httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure");
  if (sameSite) parts.push(`SameSite=${sameSite}`);

  // Vercel: multiple set-cookie must be array or comma-separated; we keep it single.
  res.setHeader("Set-Cookie", parts.join("; "));
}
