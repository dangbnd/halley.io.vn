import { useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import { cdn } from "../lib/images.js";

// Cache loaded image URLs to avoid placeholder flashing when cards remount
const LOADED_SRC = new Set();

const FALLBACK =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'><rect width='100%' height='100%' fill='%23f3f4f6'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-size='16' fill='%239ca3af'>Không tải được ảnh</text></svg>";

// Simplified: Just use CDN proxy for all images
const getOptimizedUrl = (raw = "", w = 400, q = 60) => {
  if (!raw) return "";
  return cdn(raw, { w, q, fit: "cover" });
};

// Simpler srcSet with viewport-appropriate steps
const mkSrcSet = (raw, maxW = 480, q = 60) => {
  if (!raw) return undefined;
  // Steps optimized for common viewports: mobile 2-col, tablet 3-col, desktop 5-6 col
  const steps = [240, 360, 480];
  if (maxW > 480) steps.push(Math.min(maxW, 720));

  return steps
    .filter((w, i, arr) => arr.indexOf(w) === i) // dedupe
    .map((w) => `${cdn(raw, { w, q })} ${w}w`)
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
  w = 400,
  h = 0,
  q = 60,
  onNaturalSize,
}) {
  const urls = getImageUrls(product);
  const primaryRaw = urls[index] || urls[0] || "";

  const imgRef = useRef(null);

  // Simple: Check if already loaded from cache
  const [loaded, setLoaded] = useState(() => primaryRaw && LOADED_SRC.has(primaryRaw));

  // Optimized single URL (no candidate fallback)
  const src = useMemo(() => getOptimizedUrl(primaryRaw, w, q), [primaryRaw, w, q]);
  const srcset = useMemo(() => mkSrcSet(primaryRaw, w, q), [primaryRaw, w, q]);

  // Reset loaded state when image changes
  useEffect(() => {
    if (!primaryRaw) {
      setLoaded(false);
      return;
    }
    setLoaded(LOADED_SRC.has(primaryRaw));
  }, [primaryRaw]);

  // Check if browser already cached this image
  useLayoutEffect(() => {
    if (!src) return;

    const el = imgRef.current;
    if (LOADED_SRC.has(primaryRaw) || (el?.complete && el?.naturalWidth > 0)) {
      setLoaded(true);
      LOADED_SRC.add(primaryRaw);
    }
  }, [src, primaryRaw]);

  const handleLoad = (e) => {
    setLoaded(true);
    if (primaryRaw) LOADED_SRC.add(primaryRaw);

    // Report natural size for aspect ratio calculations
    try {
      const img = e?.currentTarget;
      const nw = img?.naturalWidth;
      const nh = img?.naturalHeight;
      if (nw && nh) onNaturalSize?.(nw, nh);
    } catch { }
  };

  const handleError = (e) => {
    // Simple fallback - just show placeholder
    e.currentTarget.onerror = null;
    e.currentTarget.src = FALLBACK;
    setLoaded(true);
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
    <div className="relative w-full h-full overflow-hidden">
      {/* Simple skeleton placeholder - no extra network request */}
      {!loaded && (
        <div
          className="absolute inset-0 bg-gray-100 animate-pulse"
          aria-hidden
        />
      )}

      <img
        ref={imgRef}
        src={src}
        srcSet={srcset}
        sizes="(max-width:640px) 48vw, (max-width:1024px) 32vw, 20vw"
        alt={product?.name || ""}
        className={className}
        style={{ opacity: loaded ? 1 : 0, transition: "opacity 0.2s ease-out" }}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={handleLoad}
        onError={handleError}
        width={w}
        height={h || w}
        draggable={false}
      />
    </div>
  );
}