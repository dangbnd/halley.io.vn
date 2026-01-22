// src/components/VirtualMasonry.jsx
// Pinterest-like masonry layout with virtualization (no external deps)
// Supports optional multi-column spanning via getSpan / item.colSpan.

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

// Persist the last known good width across unmounts. This avoids a 0-width
// first frame when a parent temporarily remounts or when the element is
// measured one frame later.
let GLOBAL_LAST_NONZERO_W = 0;

function pickColumns(width) {
  // Pinterest-like density
  if (width < 640) return 2;
  if (width < 1024) return 3;
  if (width < 1280) return 4;
  if (width < 1536) return 5;
  return 6;
}

function useResizeObserver(ref, onSize) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const ro = new ResizeObserver((entries) => {
      const r = entries?.[0]?.contentRect;
      if (!r) return;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => onSize({ width: r.width, height: r.height }));
    });
    ro.observe(el);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [ref, onSize]);
}

function getScroller(scrollContainerRef) {
  const el = scrollContainerRef?.current;
  return el || window;
}

function useRafScroll(scrollContainerRef) {
  // NOTE:
  // scrollContainerRef.current is usually null during render and becomes available
  // only after commit. We must keep the chosen scroller in state so other effects
  // (e.g. containerTop measurement) use the SAME scroller as the scrollTop/vh.
  const [state, setState] = useState(() => ({ top: 0, vh: 0, scroller: window }));

  useEffect(() => {
    const scroller = getScroller(scrollContainerRef);
    let raf = 0;

    const update = () => {
      raf = 0;
      if (scroller === window) {
        setState({ top: window.scrollY || 0, vh: window.innerHeight || 0, scroller: window });
      } else {
        setState({ top: scroller.scrollTop || 0, vh: scroller.clientHeight || 0, scroller });
      }
    };

    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(update);
    };

    update();

    // Scroll events
    if (scroller === window) {
      window.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", schedule, { passive: true });
    } else {
      scroller.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", schedule, { passive: true });

      // Height of the scroller can change (mobile address bar, overlay resize, etc.)
      let ro;
      if (typeof ResizeObserver !== "undefined") {
        ro = new ResizeObserver(schedule);
        ro.observe(scroller);
      }

      return () => {
        if (raf) cancelAnimationFrame(raf);
        scroller.removeEventListener("scroll", schedule);
        window.removeEventListener("resize", schedule);
        if (ro) ro.disconnect();
      };
    }

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [scrollContainerRef]);

  return state;
}

function clampSpan(span, cols) {
  const s = Math.floor(Number(span) || 1);
  if (!Number.isFinite(s) || s <= 0) return 1;
  return Math.max(1, Math.min(cols, s));
}

/**
 * VirtualMasonry
 * - items: array
 * - getKey: (item) => string
 * - render: (item, meta, updateMeta) => ReactNode
 * - getSpan?: (item, cols) => number  (optional; enables item spanning)
 * - scrollContainerRef?: React ref to a scrolling element (defaults to window)
 */
export default function VirtualMasonry({
  items = [],
  getKey,
  render,
  gap = 12,
  overscan = 900,
  estimateMetaHeight = 92,
  /** Force a fixed number of columns. Useful for Pinterest-like detail pages. */
  columns,
  className = "",
  getSpan,
  scrollContainerRef,
  /**
   * Optional: provide a stable estimate aspect ratio (width/height) for an item.
   * This is used BEFORE any image loads, to prevent the "co cụm rồi bung" effect
   * when filtering/switching categories.
   */
  getEstimateRatio,
}) {
  const containerRef = useRef(null);
  const [containerW, setContainerW] = useState(() => GLOBAL_LAST_NONZERO_W || 0);

  // IMPORTANT UX:
  // During UI transitions (opening/closing menu drawers), ResizeObserver can
  // report width = 0 for a frame. If we accept that, all pins collapse to
  // width/height ~0 then expand next frame => very annoying.
  // Keep the last non-zero width and use it as a fallback.
  const lastNonZeroWRef = useRef(0);
  useEffect(() => {
    if (containerW && containerW > 50) {
      lastNonZeroWRef.current = containerW;
      GLOBAL_LAST_NONZERO_W = containerW;
    }
  }, [containerW]);
  const effectiveW = containerW && containerW > 50 ? containerW : (lastNonZeroWRef.current || GLOBAL_LAST_NONZERO_W);

  // Measure synchronously on mount (before paint) so we don't render a "white"
  // frame with colW=0.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const w = el.getBoundingClientRect()?.width || 0;
    if (w && w > 50) setContainerW(w);
  }, []);

  const { top: scrollTop, vh, scroller } = useRafScroll(scrollContainerRef);

  // Virtualization window tuning:
  // If overscan is too small, items that have already been seen get unmounted.
  // When scrolling back up, they mount again and users perceive a "flash/reload".
  // Keep overscan at least ~2.5 view-heights to mount items early (offscreen)
  // before the user reaches them.
  const effectiveOverscan = useMemo(() => {
    const base = Number(overscan);
    const o = Number.isFinite(base) ? base : 0;
    const dyn = (Number(vh) || 0) * 2.5;
    return Math.max(o, dyn, 0);
  }, [overscan, vh]);

  // The container's top offset inside the scroller. This may change if
  // something above it reflows (fonts/images/ticker). We track it proactively
  // to keep virtualization calculations correct.
  const containerTopRef = useRef(0);
  const [containerTop, setContainerTop] = useState(0);

  // Meta cache: { [key]: { h?: number, ratio?: number } }
  const metaRef = useRef(new Map());
  const [metaTick, setMetaTick] = useState(0);
  const bumpMeta = useCallback(() => setMetaTick((x) => x + 1), []);

  const updateMeta = useCallback(
    (key, patch) => {
      if (!key) return;
      const cur = metaRef.current.get(key) || {};
      let changed = false;
      const next = { ...cur };
      if (typeof patch?.h === "number" && Number.isFinite(patch.h)) {
        const prev = cur.h || 0;
        if (Math.abs(prev - patch.h) > 2) {
          next.h = patch.h;
          changed = true;
        }
      }
      if (typeof patch?.ratio === "number" && Number.isFinite(patch.ratio) && patch.ratio > 0) {
        const prev = cur.ratio || 0;
        if (Math.abs(prev - patch.ratio) > 0.02) {
          next.ratio = patch.ratio;
          changed = true;
        }
      }
      if (changed) {
        metaRef.current.set(key, next);
        bumpMeta();
      }
    },
    [bumpMeta]
  );

  useResizeObserver(containerRef, ({ width }) => setContainerW(width));

  const cols = useMemo(() => {
    const n = Number(columns);

    // If columns is explicitly provided, respect it.
    if (Number.isFinite(n) && n > 0) return Math.max(1, Math.floor(n));

    // UX fix: when the feed has only 1 item (e.g. search result),
    // keeping 2+ columns can place the lone card in the "right" column
    // depending on prior measurements/layout. Force a single column.
    const len = Array.isArray(items) ? items.length : 0;
    if (len <= 1) return 1;

    return pickColumns(effectiveW || 0);
  }, [effectiveW, columns, items]);

  const colW = useMemo(() => {
    if (!effectiveW) return 0;
    return (effectiveW - gap * (cols - 1)) / cols;
  }, [effectiveW, cols, gap]);

  const layout = useMemo(() => {
    const keys = items.map((it) => getKey(it));
    const heights = new Array(cols).fill(0);
    const pos = new Map();

    const spanOf = (it) => {
      const raw =
        typeof getSpan === "function"
          ? getSpan(it, cols)
          : it?.colSpan ?? it?.span ?? it?.__span ?? 1;
      return clampSpan(raw, cols);
    };

    const widthOfSpan = (span) => {
      // span columns + internal gaps
      return colW ? colW * span + gap * (span - 1) : 0;
    };

    const estimate = (key, span, it) => {
      const m = metaRef.current.get(key) || {};
      // Prefer measured ratio, else caller-provided estimate, else fallback 1.
      const ratioFromCaller =
        typeof getEstimateRatio === "function" ? Number(getEstimateRatio(it, key)) : NaN;
      const ratio = m.ratio || (Number.isFinite(ratioFromCaller) && ratioFromCaller > 0 ? ratioFromCaller : 1);
      const w = widthOfSpan(span) || 320;
      const imgH = w / ratio;
      return imgH + estimateMetaHeight;
    };

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const key = keys[i];
      const span = spanOf(it);
      const m = metaRef.current.get(key) || {};
      const h = m.h || estimate(key, span, it);

      // Choose the best starting column for this span:
      // evaluate all contiguous spans and pick the placement with minimal resulting y.
      let bestStart = 0;
      let bestY = Infinity;

      const maxStart = cols - span;
      for (let start = 0; start <= maxStart; start++) {
        let y = 0;
        for (let c = start; c < start + span; c++) y = Math.max(y, heights[c]);
        if (y < bestY - 0.5) {
          bestY = y;
          bestStart = start;
        } else if (Math.abs(y - bestY) <= 0.5 && start < bestStart) {
          // tie-break to the left to keep the "main pin" anchored left
          bestStart = start;
        }
      }

      // Safety: keep the very first placed item anchored left.
      // (When filtering down to a single result, this prevents "lone card on the right".)
      if (i === 0) bestStart = 0;

      const x = bestStart * (colW + gap);
      const y = bestY;
      const w = widthOfSpan(span);
      pos.set(key, { x, y, w, h, col: bestStart, span });

      const nextH = y + h + gap;
      for (let c = bestStart; c < bestStart + span; c++) heights[c] = nextH;
    }

    const totalH = Math.max(...heights, 0);
    return { pos, totalH };
    // metaTick is required so measured heights/ratios recompute layout
  }, [items, getKey, cols, colW, gap, estimateMetaHeight, metaTick, getSpan, getEstimateRatio]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let raf = 0;

    const measure = () => {
      raf = 0;
      const r = el.getBoundingClientRect();

      let next;
      if (scroller === window) {
        next = (window.scrollY || 0) + r.top;
      } else {
        const sr = scroller.getBoundingClientRect();
        // offset of container inside scroller scroll content
        next = (scroller.scrollTop || 0) + (r.top - sr.top);
      }

      if (Math.abs(next - containerTopRef.current) > 1) {
        containerTopRef.current = next;
        setContainerTop(next);
      }
    };

    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(measure);
    };

    // initial
    schedule();

    // Listen to scroll/resize on the correct scroller
    if (scroller === window) {
      window.addEventListener("resize", schedule, { passive: true });
      window.addEventListener("scroll", schedule, { passive: true });

      // Layout shifts above can change our top without a resize; observing body
      // is a pragmatic way to keep the value fresh.
      let ro;
      if (typeof ResizeObserver !== "undefined") {
        ro = new ResizeObserver(schedule);
        ro.observe(document.body);
      }

      return () => {
        if (raf) cancelAnimationFrame(raf);
        window.removeEventListener("resize", schedule);
        window.removeEventListener("scroll", schedule);
        if (ro) ro.disconnect();
      };
    }

    scroller.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    let ro;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(schedule);
      ro.observe(scroller);
    }

    return () => {
      if (raf) cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (ro) ro.disconnect();
    };
  }, [containerW, cols, scroller]);

  const range = useMemo(() => {
    const viewTop = scrollTop - containerTop - effectiveOverscan;
    const viewBot = scrollTop - containerTop + vh + effectiveOverscan;
    return { viewTop, viewBot };
  }, [scrollTop, vh, containerTop, effectiveOverscan]);

  const visible = useMemo(() => {
    const out = [];
    for (const it of items) {
      const key = getKey(it);
      const p = layout.pos.get(key);
      if (!p) continue;
      if (p.y + p.h < range.viewTop) continue;
      if (p.y > range.viewBot) continue;
      out.push({ key, it, p, meta: metaRef.current.get(key) || {} });
    }
    return out;
  }, [items, getKey, layout, range]);

  return (
    <div ref={containerRef} className={className}>
      <div
        style={{
          position: "relative",
          height: layout.totalH || 0,
        }}
      >
        {visible.map(({ key, it, p, meta }) => (
          <MeasuredItem key={key} itemKey={key} x={p.x} y={p.y} w={p.w} h={p.h} onMeasure={(h) => updateMeta(key, { h })}>
            {render(it, meta, (patch) => updateMeta(key, patch))}
          </MeasuredItem>
        ))}
      </div>
    </div>
  );
}

function MeasuredItem({ itemKey, x, y, w, h, onMeasure, children }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      const nextH = el.getBoundingClientRect().height;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => onMeasure?.(nextH));
    });
    ro.observe(el);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [itemKey, onMeasure]);

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        width: w,
        minHeight: h, // Prevent collapse before content loads
        transform: `translate3d(${x}px, ${y}px, 0)`,
        willChange: "transform",
      }}
    >
      {children}
    </div>
  );
}
