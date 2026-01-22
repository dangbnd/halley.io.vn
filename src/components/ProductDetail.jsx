// src/components/ProductDetail.jsx
// Pinterest-like detail page:
// - Desktop uses ONE continuous masonry feed with 5 columns.
// - The main pin spans 3 columns (left) and related pins naturally fill the remaining 2 columns (right),
//   then continue below as a normal 5-column feed.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getImageUrls } from "./ProductImage.jsx";
import { cdn, cdnCover, prefetchImage, srcSetCover } from "../lib/images.js";
import { pidOf } from "../utils/pid.js";
import VirtualMasonry from "./VirtualMasonry.jsx";
import ProductCard from "./ProductCard.jsx";
import { normalizeTags } from "../lib/tags.js";
import { tagKey } from "../utils/tagKey.js";
import {
  adjustAspectRatio,
  getDisplayAr,
  setDisplayAr,
  setNaturalAr,
} from "../lib/aspect.js";

// Cache loaded main-image URLs to avoid flashing skeleton when opening/closing detail.
const MAIN_LOADED = new Set();

const VND = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

const onlyDigits = (s) => String(s || "").match(/\d+/)?.[0] || "";

function buildSizeRows(product = {}) {
  const rows = [];
  const table = Array.isArray(product?.pricing?.table) ? product.pricing.table : [];
  const pbs =
    product?.priceBySize && typeof product.priceBySize === "object" ? product.priceBySize : null;

  if (table.length) {
    for (const r of table) {
      const key = r.key ?? r.size ?? r.label ?? "";
      const label =
        r.label ?? r.size ?? (onlyDigits(key) ? `Size ${onlyDigits(key)}cm` : String(key));
      const price = Number(pbs?.[key] ?? r.price);
      if (Number.isFinite(price) && price > 0) rows.push({ key, label, price });
    }
  } else if (pbs) {
    for (const k of Object.keys(pbs)) {
      const price = Number(pbs[k]);
      if (Number.isFinite(price) && price > 0) {
        const label = onlyDigits(k) ? `Size ${onlyDigits(k)}cm` : `Size ${k}`;
        rows.push({ key: k, label, price });
      }
    }
  } else if (Number.isFinite(+product?.price) && +product.price > 0) {
    rows.push({ key: "base", label: "Giá", price: +product.price });
  }

  rows.sort(
    (a, b) => (parseFloat(onlyDigits(a.label)) || 0) - (parseFloat(onlyDigits(b.label)) || 0)
  );
  return rows;
}

function BackIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function useFixedDetailColumns() {
  const [cols, setCols] = useState(5);

  useLayoutEffect(() => {
    const calc = () => {
      const w = window.innerWidth || 0;
      if (w < 640) return 2;
      if (w < 1024) return 3;
      return 5; // per request: desktop = 5 cols
    };
    let raf = 0;
    const apply = () => {
      raf = 0;
      setCols(calc());
    };
    const onResize = () => {
      if (raf) return;
      raf = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return cols;
}

function MainPinCard({
  product,
  onBack,
  onPickTag,
  images,
  idx,
  setIdx,
  activeTag,
  onClearTag,
  onSearchTag,
  isAdmin,
}) {
  const tags = useMemo(() => normalizeTags(product?.tags), [product?.tags]);
  const sizeRows = useMemo(() => buildSizeRows(product), [product]);
  const pid = useMemo(() => pidOf(product), [product]);

  const stableKey = useMemo(() => String(pid || product?._id || product?.id || product?.name || ""), [
    pid,
    product?._id,
    product?.id,
    product?.name,
  ]);

  // Cấp 1: make the main image feel instant
  // - Show a "cached hero" first: same URL/size as cards (usually already in browser cache)
  // - Then load a larger hero in the background and swap in instantly when decoded
  const [shownSrc, setShownSrc] = useState(() => images?.[idx] || "");

  const lowUrl = useMemo(() => (shownSrc ? cdnCover(shownSrc, { w: 600, q: 70 }) : ""), [shownSrc]);
  const hiUrl = useMemo(() => (shownSrc ? cdnCover(shownSrc, { w: 1600, q: 62 }) : ""), [shownSrc]);

  const [lowLoaded, setLowLoaded] = useState(() => (lowUrl ? MAIN_LOADED.has(lowUrl) : false));
  const [hiLoaded, setHiLoaded] = useState(() => (hiUrl ? MAIN_LOADED.has(hiUrl) : false));

  // Prevent duplicate background loads per image.
  const hiLoadingRef = useRef(false);

  // Per request: the MAIN image frame is always 4/5.
  // We keep this fixed to avoid any layout shifts and to match the desired aesthetic.
  const reserveAr = 0.8;

  // When switching image, update current raw src and reset loaded flags.
  useEffect(() => {
    const next = images?.[idx] || images?.[0] || "";
    if (!next) return;
    setShownSrc(next);
    // Reset flags based on cache.
    const low = next ? cdnCover(next, { w: 600, q: 70 }) : "";
    const hi = next ? cdnCover(next, { w: 1600, q: 62 }) : "";
    setLowLoaded(low ? MAIN_LOADED.has(low) : false);
    setHiLoaded(hi ? MAIN_LOADED.has(hi) : false);
    hiLoadingRef.current = false;
  }, [idx, images]);

  // Load the large hero in the background, but avoid double-downloading on direct entry:
  // - If the low hero is already cached (common when coming from the grid) -> start hi immediately.
  // - Else wait until the low hero finishes loading, then start hi.
  useEffect(() => {
    if (!shownSrc) return;
    if (!hiUrl) return;
    if (hiLoaded) return;
    if (!lowLoaded) return; // wait for low
    if (hiLoadingRef.current) return;
    hiLoadingRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        const img = new Image();
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.src = hiUrl;
        if (img.decode) await img.decode();
        if (cancelled) return;
        try { MAIN_LOADED.add(hiUrl); } catch { }
        setHiLoaded(true);
      } catch {
        if (cancelled) return;
        // keep hiLoaded=false; the visible low hero is still fine.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [shownSrc, hiUrl, lowLoaded, hiLoaded]);

  // keyboard
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onBack?.();
      if (e.key === "ArrowRight" && images.length) setIdx((i) => (i + 1) % images.length);
      if (e.key === "ArrowLeft" && images.length)
        setIdx((i) => (i - 1 + images.length) % images.length);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [images.length, onBack, setIdx]);

  // prefetch nexts (small hero size is enough; detail will upgrade on open)
  useEffect(() => {
    if (!images.length) return;
    const nexts = [images[(idx + 1) % images.length], images[(idx + 2) % images.length]].filter(Boolean);
    for (const u of nexts) prefetchImage(cdnCover(u, { w: 600, q: 70 }));
  }, [idx, images]);

  // Ensure initial state is consistent when the product changes.
  useEffect(() => {
    const u0 = images?.[0] || "";
    setShownSrc(u0);
    const low = u0 ? cdnCover(u0, { w: 600, q: 70 }) : "";
    const hi = u0 ? cdnCover(u0, { w: 1600, q: 62 }) : "";
    setLowLoaded(low ? MAIN_LOADED.has(low) : false);
    setHiLoaded(hi ? MAIN_LOADED.has(hi) : false);
    hiLoadingRef.current = false;
  }, [pid]);

  const onAnyImageLoaded = (src, e) => {
    (async () => {
      try {
        if (e.currentTarget?.decode) await e.currentTarget.decode();
      } catch { }
      try {
        if (src) MAIN_LOADED.add(src);
      } catch { }
    })();

    // persist ratios (natural + display) to keep layout stable across routes/reloads.
    try {
      const w = e.currentTarget?.naturalWidth || 0;
      const h = e.currentTarget?.naturalHeight || 0;
      if (w > 0 && h > 0 && pid) {
        const natural = w / h;
        setNaturalAr(pid, natural);
        // Keep the Pinterest bucket as display ratio (avoid turning into a uniform grid after refresh).
        // Only set if missing.
        if (!getDisplayAr(pid)) {
          const bucket = adjustAspectRatio(1, stableKey);
          if (bucket) setDisplayAr(pid, bucket);
        }
      }
    } catch { }
  };

  const anyLoaded = lowLoaded || hiLoaded;

  return (
    <div className="bg-white rounded-2xl shadow-sm ring-1 ring-black/5 overflow-hidden">
      {/* Image area */}
      <div className="relative bg-gray-50" style={{ aspectRatio: "4 / 5" }}>
        {/* blurred LQIP backdrop (no shimmer) */}
        {!!shownSrc && (
          <div
            aria-hidden
            className={"absolute inset-0 " + (anyLoaded ? "opacity-0" : "opacity-100")}
            style={{
              backgroundImage: `url(${cdnCover(shownSrc, { w: 64, q: 28 })})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              filter: "blur(18px)",
              transform: "scale(1.08)",
            }}
          />
        )}

        <button
          type="button"
          onClick={onBack}
          aria-label="Quay lại"
          className="absolute z-10 top-3 left-3 h-10 w-10 rounded-full bg-white/90 backdrop-blur border border-black/5 shadow grid place-items-center"
        >
          <BackIcon className="h-5 w-5" />
        </button>

        {/* Low hero (same size/URL as cards) - always visible as base layer */}
        {!!shownSrc && !!lowUrl && (
          <img
            src={lowUrl}
            alt={product?.name || product?.title || ""}
            className="absolute inset-0 w-full h-full object-cover"
            loading="eager"
            fetchPriority="high"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              onAnyImageLoaded(lowUrl, e);
              try { MAIN_LOADED.add(lowUrl); } catch { }
              setLowLoaded(true);
            }}
          />
        )}

        {/* Hi-res hero swap-in (decoded in background; smooth fade-in) */}
        {!!shownSrc && !!hiUrl && (
          <img
            src={hiUrl}
            alt={product?.name || product?.title || ""}
            className={"absolute inset-0 w-full h-full object-cover transition-opacity duration-500 " + (hiLoaded ? "opacity-100" : "opacity-0")}
            loading="eager"
            fetchPriority="high"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              onAnyImageLoaded(hiUrl, e);
              try { MAIN_LOADED.add(hiUrl); } catch { }
              setHiLoaded(true);
            }}
          />
        )}

        {images.length > 1 && (
          <>
            <button
              className="absolute right-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-white/90 border border-black/5 shadow grid place-items-center"
              onClick={() => setIdx((i) => (i + 1) % images.length)}
              aria-label="Ảnh sau"
            >
              ›
            </button>
            <button
              className="absolute left-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-white/90 border border-black/5 shadow grid place-items-center"
              onClick={() => setIdx((i) => (i - 1 + images.length) % images.length)}
              aria-label="Ảnh trước"
            >
              ‹
            </button>
          </>
        )}
      </div>

      {/* Meta / info under the image */}
      <div className="p-4 md:p-5">
        <div className="text-xl font-semibold leading-snug">{product.name || product.title}</div>

        {product.category ? (
          <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gray-100 text-sm text-gray-700">
            {product.category}
          </div>
        ) : null}

        {/* Thumbnails */}
        {images.length > 1 && (
          <div className="mt-4 flex gap-2 overflow-auto pb-1">
            {images.map((u, i) => (
              <button
                key={i}
                className={
                  "relative h-16 w-16 flex-none rounded-lg overflow-hidden border " + (i === idx ? "ring-2 ring-rose-400" : "")
                }
                onClick={() => setIdx(i)}
                aria-label={`Ảnh ${i + 1}`}
              >
                <img
                  src={cdn(u, { w: 160, h: 160, q: 65 })}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover"
                  loading="lazy"
                  decoding="async"
                  width="64"
                  height="64"
                />
              </button>
            ))}
          </div>
        )}

        {/* Sizes */}
        {sizeRows.length > 0 && (
          <div className="mt-5">
            <div className="text-sm font-semibold text-gray-900">Thông tin</div>
            <div className="mt-2 space-y-2">
              {sizeRows.map(({ key, label, price }) => {
                const text = label || (/\d/.test(String(key)) ? `Size ${key}cm` : `Size ${key}`);
                return (
                  <div key={key} className="flex items-center justify-between rounded-xl border bg-white px-3 py-2">
                    <div className="text-sm text-gray-800">{text}</div>
                    <div className="text-sm font-semibold text-gray-900">{VND.format(price)}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tags */}
        {tags.length > 0 && (
          <div className="mt-5">
            <div className="text-sm font-semibold text-gray-900 mb-2">Tags</div>
            <div className="flex flex-wrap gap-2">
              {tags.map((t, i) => (
                <button
                  type="button"
                  key={i}
                  // User expectation: clicking a tag should jump to the full feed
                  // just like typing that key into the search bar.
                  onClick={() => onSearchTag?.({ raw: t, label: t, key: tagKey(t) })}
                  className="px-3 py-1 rounded-full border text-xs text-gray-700 bg-gray-50 hover:bg-gray-100"
                  title={`Lọc theo ${t}`}
                >
                  #{t}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Description */}
        {(product.desc || product.description) && (
          (product.descriptionVisibility === "public" || isAdmin)
        ) ? (
          <div className="mt-5">
            <div className="text-sm font-semibold text-gray-900 mb-1">Mô tả</div>
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{product.desc || product.description}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function ProductDetail({
  product,
  related = [],
  onBack,
  onPickTag,
  onOpen,
  scrollContainerRef,
  activeTag,
  onClearTag,
  onSearchTag,
  isAdmin,
}) {
  const cols = useFixedDetailColumns();
  const [idx, setIdx] = useState(0);
  const images = useMemo(() => getImageUrls(product), [product]);

  // Provide a stable ratio estimate synchronously for related pins.
  // Prevents the "shrink then expand" reflow on first render of a filtered set.
  const getEstimateRatio = useMemo(() => {
    return (it) => {
      if (it?.__kind === "main") {
        const pid = pidOf(it.product);
        const cached = pid ? getDisplayAr(pid) : null;
        if (cached) return cached;
        const stableKey = String(pid || it.product?._id || it.product?.id || it.product?.name || images?.[0] || "main");
        return adjustAspectRatio(1, stableKey) || 0.8;
      }
      const pid = pidOf(it);
      const cached = pid ? getDisplayAr(pid) : null;
      if (cached) return cached;
      const stableKey = String(pid || it?._id || it?.id || it?.pid || it?.name || getImageUrls(it)?.[0] || "");
      return adjustAspectRatio(1, stableKey) || 1;
    };
    // images is used for stableKey of main item
  }, [images]);

  useEffect(() => {
    setIdx(0);
  }, [product ? pidOf(product) : null]);

  if (!product) return null;

  const mainPid = pidOf(product);
  const rel0 = Array.isArray(related) ? related.filter((p) => pidOf(p) !== mainPid) : [];

  // If a tag is selected inside the detail view, filter ONLY the related pins,
  // keeping the main pin in place (Pinterest-like).
  const activeKey = String(activeTag?.key || "").trim();
  const rel = useMemo(() => {
    if (!activeKey) return rel0;
    return rel0.filter((p) => {
      const keys = normalizeTags(p?.tags).map(tagKey);
      return keys.includes(activeKey);
    });
  }, [rel0, activeKey]);

  const items = useMemo(() => [{ __kind: "main", product }, ...rel], [product, rel]);

  return (
    <div className="pb-16">
      <div className="pt-3" />

      {/* ONE continuous 5-col masonry */}
      <VirtualMasonry
        items={items}
        getKey={(it) => (it?.__kind === "main" ? `main:${pidOf(it.product)}` : pidOf(it))}
        getEstimateRatio={getEstimateRatio}
        columns={cols}
        gap={16}
        // Keep a few screens mounted (smooth) but avoid keeping hundreds of
        // pins alive forever (can crash big categories).
        overscan={4000}
        estimateMetaHeight={56}
        className="w-full"
        scrollContainerRef={scrollContainerRef}
        getSpan={(it, c) => {
          if (it?.__kind === "main") {
            // mobile/tablet: main spans full width
            if (c < 5) return c;
            return 3; // desktop
          }
          return 1;
        }}
        render={(it, meta, updateMeta) => {
          if (it?.__kind === "main") {
            return (
              <MainPinCard
                product={it.product}
                onBack={onBack}
                onPickTag={onPickTag}
                activeTag={activeTag}
                onClearTag={onClearTag}
                onSearchTag={onSearchTag}
                images={images}
                idx={idx}
                setIdx={setIdx}
                isAdmin={isAdmin}
              />
            );
          }

          // related pin
          return (
            <div data-card>
              <ProductCard
                p={it}
                onImageClick={onOpen}
                ratio={meta?.ratio}
                onRatio={(r) => updateMeta({ ratio: r })}
              />
            </div>
          );
        }}
      />
    </div>
  );
}
