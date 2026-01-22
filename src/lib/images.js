// src/lib/images.js
// --- Drive-aware sizing (avoid weserv 403 for Google Drive images) ---
const DRIVE_HOST_RE = /(drive\.google\.com|lh3\.googleusercontent\.com|googleusercontent\.com)/i;

function extractDriveId(u = "") {
  const s = String(u);
  return (
    s.match(/\/file\/d\/([A-Za-z0-9_-]+)/)?.[1] ||
    s.match(/\/d\/([A-Za-z0-9_-]+)/)?.[1] ||
    s.match(/[?&]id=([A-Za-z0-9_-]+)/)?.[1] ||
    ""
  );
}

function driveThumb(id, w) {
  const ww = Math.max(64, Math.min(4096, Math.round(Number(w) || 600)));
  return `https://drive.google.com/thumbnail?id=${id}&sz=w${ww}`;
}

function driveGUser(id, w) {
  const ww = Math.max(64, Math.min(4096, Math.round(Number(w) || 600)));
  // Use "=w{n}" to request a resized image. Works well for public Drive files.
  return `https://lh3.googleusercontent.com/d/${id}=w${ww}`;
}

function driveSized(raw, { w = 600 } = {}) {
  const https = String(raw || "").replace(/^http:\/\//i, "https://");
  if (!DRIVE_HOST_RE.test(https)) return https;
  const id = extractDriveId(https);
  if (!id) return https;
  // Prefer googleusercontent sized URLs to avoid extra redirects (302) that
  // happen frequently on the Drive thumbnail endpoint.
  // NOTE: this requires the Drive file to be public.
  return driveGUser(id, w);
}


export function cdn(raw = "", { w = 600, h = 0, q = 65, fit = "cover" } = {}) {
  if (!raw) return "";
  const https = String(raw).replace(/^http:\/\//i, "https://");

  // Google Drive thumbnails often 403 through server-side proxies (weserv).
  // Bypass proxies and hit Drive directly with a sized URL.
  if (DRIVE_HOST_RE.test(https)) {
    return driveSized(https, { w });
  }

  const noProto = https.replace(/^https?:\/\//i, "");
  const url = encodeURIComponent(noProto);
  const wh = h ? `&w=${w}&h=${h}` : `&w=${w}`;
  return `https://images.weserv.nl/?url=${url}${wh}&fit=${fit}&output=webp&q=${q}`;
}


// Detail page: fill the frame like Pinterest (object-cover).
export function cdnCover(raw = "", { w = 1400, q = 62 } = {}) {
  return cdn(raw, { w, q, fit: "cover" });
}

export function srcSetCover(raw = "", q = 62) {
  if (!raw) return undefined;
  const https = String(raw).replace(/^http:\/\//i, "https://");
  const steps = [480, 720, 1200, 1600];

  // Drive: build srcset from direct sized URLs (avoid weserv proxy 403).
  if (DRIVE_HOST_RE.test(https)) {
    return steps.map((w) => `${driveSized(https, { w })} ${w}w`).join(", ");
  }

  return steps.map((w) => `${cdnCover(https, { w, q })} ${w}w`).join(", ");
}


export function prefetchImage(url) {
  if (!url) return;
  try {
    const img = new Image();
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.src = url;
    // decode() makes the result instantly paintable on swap.
    if (img.decode) img.decode().catch(() => {});
  } catch {}
}