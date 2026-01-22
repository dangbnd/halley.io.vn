export function readAdminEnv() {
  const user = process.env.ADMIN_USER || "";
  const pass = process.env.ADMIN_PASS || "";
  const role = process.env.ADMIN_ROLE || "owner";
  const jwtSecret = process.env.ADMIN_JWT_SECRET || "";
  return { user, pass, role, jwtSecret };
}

export function getClientIp(req) {
  const h = req.headers || {};
  const xf = String(h["x-forwarded-for"] || "");
  if (xf) return xf.split(",")[0].trim();
  const xr = String(h["x-real-ip"] || "").trim();
  if (xr) return xr;
  const ra = req.socket?.remoteAddress || "";
  return String(ra);
}
