import { useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import { cdn } from "../lib/images.js";

// Cache loaded image URLs to avoid placeholder flashing when cards remount
const LOADED_SRC = new Set();

// Remember the best-working candidate URL index per image source.
const BEST_CAND_IDX = new Map();

const FALLBACK =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'><rect width='100%' height='100%' fill='%23f3f4f6'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-size='16' fill='%239ca3af'>Không tải được ảnh</text></svg>";

const DRIVE_MAX_W = 1000;

const driveThumb = (id, w = 600) =>
  `https://drive.google.com/thumbnail?id=${id}&sz=w${Math.min(w, DRIVE_MAX_W)}`;

// FIXED: Use HTTPS to avoid mixed-content errors
const driveGUser = (id, w = 1200) =>
  `https://googleusercontent.com/profile/picture/0${id}=w${Math.min(w, 2000)}`;

const candidatesFor = (raw = "", w = 600, h = 0, q = 65) => {
  const out = [];
  if (!raw) return out;
  const https = String(raw).replace(/^http:\/\//i, "https://");

  // Extract Drive ID
  const driveIdFromFile = https.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)?.[1];
  const driveIdFromQuery = https.match(/[?&]id=([a-zA-Z0-9_-]+)/)?.[1];
  const driveId = driveIdFromFile || driveIdFromQuery || "";

  if (driveId) {
    // 1) Direct googleusercontent (Best: supports CORS, fast)
    out.push(driveGUser(driveId, w));

    // 2) Proxy via weserv (Reliable fallback for CORS issues on Drive links)
    // FIXED: Prioritize proxy over raw drive links
    out.push(cdn(https, { w, h, q }));

    // 3) Drive Thumbnail (Sometimes works, sometimes redirects/CORS fails)
    out.push(driveThumb(driveId, w));

    // 4) Original URL (Likely to fail CORS on production, last resort)
    out.push(https);
  } else {
    // Non-Drive ID logic
    const isGoogleUserContent = /(^|\.)googleusercontent\.com\b/i.test(https);

    if (isGoogleUserContent) {
      // Direct googleusercontent links (e.g. lh3...) usually support CORS.
      // Use DIRECTLY to avoid proxy 403s.
      out.push(https);
    } else {
      // Regular URLs or raw drive links without ID:
      // Use Proxy first for optimization & CORS handling.
      out.push(cdn(https, { w, h, q }));
      out.push(https);
    }
  }

  return [...new Set(out.filter(Boolean))];
};

const mkSrcSet = (raw, maxW = 960, h = 0, q = 65) => {
  if (!raw) return undefined;
  const https = String(raw).replace(/^http:\/\//i, "https://");

  // Extract ID
  const driveId = https.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)?.[1] || https.match(/[?&]id=([a-zA-Z0-9_-]+)/)?.[1] || "";

  // If it's a direct Google link but not Drive ID based, return undefined (no resize support easily)
  const isGoogle = /(^|\.)(drive\.google\.com|googleusercontent\.com)\b/i.test(https);
  if (isGoogle && !driveId) {
    return undefined;
  }

  const steps = [Math.min(480, maxW), Math.min(720, maxW), maxW].filter((x) => x > 0);

  // Drive: Use googleusercontent for srcset
  if (driveId) {
    return steps.map((w) => `${driveGUser(driveId, w)} ${w}w`).join(", ");
  }

  // Others: Use Proxy
  return steps
    .map((w) => {
      const hh = h ? Math.round((h * w) / maxW) : 0;
      return `${cdn(https, { w, h: hh, q })} ${w}w`;
    })
    .join(", ");
};

export const getImageUrls = (p) => {
  if (!p) return [];
  return Array.isArray(p?.images)
    ? p.images
    : String(p?.images || "").split(/\s*[\n,|]\s*/).filter(Boolean);
};
export const getImageUrl = (p, index = 0) => {
  const a = getImageUrls(p);
  return a[index] || a[0] || "";
};

export default function ProductImage({
  product,
  className = "",
  index = 0,
  priority = false,
  w = 960,
  h = 0,
  q = 65,
  lqip = true,
  onNaturalSize,
}) {
  const urls = getImageUrls(product);
  const primaryRaw = urls[index] || urls[0] || "";
  const [altIdx, setAltIdx] = useState(() => (primaryRaw ? BEST_CAND_IDX.get(primaryRaw) ?? 0 : 0));

  const imgRef = useRef(null);
  const loadedRef = useRef(false);

  // Initialize from cache
  const initialLoaded = (() => {
    try {
      if (!primaryRaw) return false;
      const cands0 = candidatesFor(primaryRaw, w, h, q);
      const preferredIdx = BEST_CAND_IDX.get(primaryRaw) ?? 0;
      const preferred = cands0[preferredIdx] || cands0[0] || "";
      return (preferred && LOADED_SRC.has(preferred)) || LOADED_SRC.has(primaryRaw);
    } catch {
      return false;
    }
  })();

  const [loaded, setLoaded] = useState(initialLoaded);

  const cands = useMemo(() => candidatesFor(primaryRaw, w, h, q), [primaryRaw, w, h, q]);
  const cur = cands[altIdx] || "";

  // Only provide srcset if we are on the primary candidate (usually the best quality/format).
  // If we fell back to a secondary candidate, srcset might cause the browser to retry the broken primary one.
  const srcset = useMemo(
    () => (primaryRaw && altIdx === 0 ? mkSrcSet(primaryRaw, w, h, q) : undefined),
    [primaryRaw, w, h, q, altIdx]
  );

  useEffect(() => {
    const preferred = primaryRaw ? BEST_CAND_IDX.get(primaryRaw) ?? 0 : 0;
    setAltIdx(preferred);
    loadedRef.current = false;
    try {
      if (!primaryRaw) {
        setLoaded(false);
        return;
      }
      const cands0 = candidatesFor(primaryRaw, w, h, q);
      const preferredUrl = cands0[preferred] || cands0[0] || "";
      const ok = (preferredUrl && LOADED_SRC.has(preferredUrl)) || LOADED_SRC.has(primaryRaw);
      setLoaded(ok);
      if (ok) loadedRef.current = true;
    } catch {
      setLoaded(false);
    }
  }, [primaryRaw, w, h, q]);

  useLayoutEffect(() => {
    if (!cur) {
      setLoaded(false);
      loadedRef.current = false;
      return;
    }

    const cacheHit = LOADED_SRC.has(cur) || LOADED_SRC.has(primaryRaw);
    const el = imgRef.current;
    const browserHit = !!(el && el.complete && el.naturalWidth > 0);

    if (cacheHit || browserHit) {
      loadedRef.current = true;
      setLoaded(true);
      try {
        LOADED_SRC.add(cur);
        if (primaryRaw) LOADED_SRC.add(primaryRaw);
      } catch { }
      return;
    }

    if (loadedRef.current) return;
  }, [cur, primaryRaw]);

  const handleLoad = async (e) => {
    if (loadedRef.current) return;
    const img = e?.currentTarget;
    try {
      if (img?.decode) await img.decode();
    } catch { }

    loadedRef.current = true;
    setLoaded(true);

    try {
      if (cur) LOADED_SRC.add(cur);
      if (primaryRaw) LOADED_SRC.add(primaryRaw);
      if (primaryRaw) BEST_CAND_IDX.set(primaryRaw, altIdx);
    } catch { }

    try {
      const nw = img?.naturalWidth;
      const nh = img?.naturalHeight;
      if (nw && nh) onNaturalSize?.(nw, nh);
    } catch { }
  };

  const onErr = (e) => {
    if (altIdx + 1 < cands.length) {
      const next = altIdx + 1;
      setAltIdx(next);
      try {
        if (primaryRaw) BEST_CAND_IDX.set(primaryRaw, next);
      } catch { }
    } else {
      e.currentTarget.onerror = null;
      e.currentTarget.removeAttribute("srcset");
      e.currentTarget.src = FALLBACK;
      loadedRef.current = true;
      setLoaded(true);
    }
  };

  if (!primaryRaw) {
    return (
      <img
        src={FALLBACK}
        alt={product?.name || ""}
        className={className}
        loading="lazy"
        decoding="async"
        draggable={false}
        width={w}
        height={h || w}
      />
    );
  }

  return (
    <div className="relative w-full h-full bg-gray-100 overflow-hidden">
      {lqip && (
        <div
          aria-hidden
          className={"absolute inset-0 " + (loaded ? "opacity-0" : "opacity-100")}
          style={{
            backgroundImage: `url(${cdn(primaryRaw, { w: 64, h: 64, q: 22 })})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            filter: "blur(14px)",
            transform: "scale(1.06)",
            transition: "opacity 0.4s ease-out"
          }}
        />
      )}

      <img
        src={cur}
        srcSet={srcset}
        sizes="(max-width:1024px) 90vw, 960px"
        alt={product?.name || ""}
        className={className}
        style={{
          visibility: loaded ? "visible" : "hidden",
        }}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "low"}
        decoding="async"
        referrerPolicy="no-referrer"
        data-next={cur}
        ref={imgRef}
        onLoad={handleLoad}
        onError={onErr}
        width={w}
        height={h || w}
      />
    </div>
  );
}