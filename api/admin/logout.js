import { setCookie } from "../_lib/auth.js";

const COOKIE = "hb_admin";

export default async function handler(req, res) {
  setCookie(res, COOKIE, "", { maxAgeSeconds: 0, path: "/" });
  res.statusCode = 200;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ ok: true }));
}
