import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import ProductImage, { getImageUrls } from "./ProductImage.jsx";
import { cdnCover, prefetchImage } from "../lib/images.js";
import { pidOf } from "../utils/pid.js";
import { adjustAspectRatio, getDisplayAr, setDisplayAr, setNaturalAr } from "../lib/aspect.js";

// (removed) Dots icon + hover overlay to avoid any fade/hover animations.

const ProductCard = React.memo(function ProductCard({ p, onImageClick, ratio, onRatio }) {
  // ... (keep existing implementation)
  const urls = getImageUrls(p);
  const srcBase = urls[0] || "";

  const pid = useMemo(() => (p ? pidOf(p) : ""), [p]);

  // Stable key for bucketization. Prefer a stable id if present.
  const stableKey = useMemo(() => {
    return String(pid || p?._id || p?.id || p?.pid || p?.name || srcBase || "");
  }, [pid, p?._id, p?.id, p?.pid, p?.name, srcBase]);

  // Persisted display aspect ratio (bucketized) to avoid layout jumps between routes / reloads.
  const cachedDisplayAr = useMemo(() => (pid ? getDisplayAr(pid) : null), [pid]);

  // IMPORTANT PERF:
  // Do NOT prefetch images aggressively per-card.
  // With large catalogs this creates hundreds/thousands of in-flight requests
  // (often via Service Worker), which can crash Chrome's renderer.

  /**
   * IMPORTANT UX:
   * We intentionally "lock" the card aspect ratio for the current session.
   * 
   * Why?
   * When switching categories (or first-time view), the natural image ratio is unknown.
   * If we let the ratio update when the image finishes loading, the masonry will reflow and
   * cards look like they "shrink" then "expand". The user dislikes this.
   * 
   * Strategy:
   * - Pick a stable display ratio immediately (cached if available, else deterministic bucket).
   * - Use that ratio for layout and keep it unchanged for this render session.
   * - Still store the true display ratio for the *next* visit, but do NOT reflow now.
   * - Still store the true display ratio for the *next* visit, but do NOT reflow now.
   */
  const initialAr = useMemo(() => {
    // Prefer persisted bucket.
    if (cachedDisplayAr) return cachedDisplayAr;

    // Deterministic placeholder (stable per item).
    return adjustAspectRatio(1, stableKey);
  }, [cachedDisplayAr, stableKey]);

  const [lockedAr] = useState(() => {
    const r = Number(initialAr);
    return Number.isFinite(r) && r > 0 ? r : 1;
  });

  // For masonry estimate: feed the locked ratio ASAP (before paint) to prevent initial packing jitter.
  useLayoutEffect(() => {
    if (Number.isFinite(lockedAr) && lockedAr > 0) onRatio?.(lockedAr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedAr]);

  // Also re-assert after mount in case the parent render path changes (safe no-op due to diff threshold).
  useEffect(() => {
    if (Number.isFinite(lockedAr) && lockedAr > 0) onRatio?.(lockedAr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedAr]);

  const ar = lockedAr;

  // OPTIMIZED: Reduced from 600 to 400px (saves ~40% bandwidth)
  const imgW = 400;
  const imgH = Math.max(1, Math.round(imgW / ar));

  // --- Detail open speed: prefetch only on strong intent (pointerDown) ---
  const hiUrl = useMemo(() => (srcBase ? cdnCover(srcBase, { w: 1200, q: 60 }) : ""), [srcBase]);

  return (
    <article
      id={`prod-${pid || p?._id || p?.id || ""}`}
      className="rounded-2xl bg-white overflow-hidden shadow-sm"
      data-card
    >
      <button
        type="button"
        className="relative block w-full overflow-hidden"
        style={{ aspectRatio: String(ar) }}
        onClick={() => onImageClick?.(p, ar)}
        onPointerDown={() => {
          // Only prefetch on strong intent (about to click)
          prefetchImage(hiUrl);
        }}
        aria-label={p?.name}
      >
        <ProductImage
          product={p}
          className="absolute inset-0 w-full h-full object-cover"
          index={0}
          w={imgW}
          h={imgH}
          q={60}
          onNaturalSize={(w0, h0) => {
            if (!w0 || !h0) return;
            const natural = w0 / h0;
            // IMPORTANT UX:
            // We keep the *Pinterest bucket* as the display ratio permanently.
            // Some catalogs have near-identical natural ratios; if we store the
            // natural ratio as display ratio, the feed becomes a uniform grid
            // after refresh ("mất bucket").
            //
            // So:
            // - Always store natural ratio (useful for future smart features)
            // - NEVER overwrite display ratio with natural ratio.
            // - If display ratio is missing, set it to the deterministic bucket.
            if (pid) {
              setNaturalAr(pid, natural);
              if (!getDisplayAr(pid)) {
                const bucket = adjustAspectRatio(1, stableKey);
                if (bucket) setDisplayAr(pid, bucket);
              }
            }
          }}
        />
        <div className="absolute bottom-2 left-2 right-2 max-w-full pointer-events-none">
          <div className="text-left text-[13px] font-bold leading-snug line-clamp-2 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
            {p?.name || p?.title || ""}
          </div>
        </div>
      </button>
    </article>
  );
});

export default ProductCard;
