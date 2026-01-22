import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import ProductImage, { getImageUrls } from "./ProductImage.jsx";
import { cdnCover, prefetchImage } from "../lib/images.js";
import { pidOf } from "../utils/pid.js";
import { adjustAspectRatio, getDisplayAr, setDisplayAr, setNaturalAr } from "../lib/aspect.js";

// (removed) Dots icon + hover overlay to avoid any fade/hover animations.

export default function ProductCard({ p, onImageClick, ratio, onRatio }) {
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

  const imgW = 600;
  const imgH = Math.max(1, Math.round(imgW / ar));

  // --- Detail open speed (Cấp 1): prefetch only the hovered/clicked item's hero ---
  // This is NOT an aggressive per-feed prefetch; it runs only on intent.
  const lowUrl = useMemo(() => (srcBase ? cdnCover(srcBase, { w: imgW, q: 70 }) : ""), [srcBase, imgW]);
  const hiUrl = useMemo(() => (srcBase ? cdnCover(srcBase, { w: 1600, q: 62 }) : ""), [srcBase]);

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
        onPointerEnter={() => {
          // Warm the low hero (usually already in cache, but safe for keyboard nav / direct opens).
          prefetchImage(lowUrl);
        }}
        onFocus={() => {
          prefetchImage(lowUrl);
        }}
        onPointerDown={() => {
          // Strong hint: user is about to open detail.
          // Preload the large hero in the background.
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
          q={70}
          // LQIP backdrop doubles requests (tiny + main). For big feeds this
          // can overwhelm the tab. Keep it off in the grid; detail can still use it.
          lqip={false}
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
      </button>

      {/* Caption */}
      <div className="px-3 pt-2 pb-3">
        <div className="text-[13px] font-medium leading-snug line-clamp-2 text-gray-900">
          {p?.name || p?.title || ""}
        </div>
      </div>
    </article>
  );
}
