// src/components/ProductList.jsx
import React from "react";
import ProductCard from "./ProductCard.jsx";
import VirtualMasonry from "./VirtualMasonry.jsx";
import { pidOf } from "../utils/pid.js";
import { adjustAspectRatio, getDisplayAr } from "../lib/aspect.js";

export default function ProductList({ products = [], onImageClick, filter, columns, gap }) {
  const len = products?.length || 0;

  // Critical UX: provide a stable ratio estimate synchronously during render.
  // This prevents cards from being packed with a temporary 1:1 ratio then
  // "bung" when each card reports its ratio in effects.
  const getEstimateRatio = React.useCallback((p) => {
    const pid = pidOf(p);
    const cached = pid ? getDisplayAr(pid) : null;
    if (cached) return cached;
    const stableKey = String(pid || p?._id || p?.id || p?.pid || p?.name || p?.image || "");
    return adjustAspectRatio(1, stableKey) || 1;
  }, []);

  // UX: when search/filter returns only a few items (1-3), a masonry layout can feel "wrong"
  // (pins can look like they drift, or appear in odd places due to cached measurements).
  // For these edge cases, render a simple left-anchored grid.
  if (len > 0 && len <= 3) {
    return (
      <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 justify-items-start items-start">
        {products.map((p) => (
          <div key={pidOf(p)} className="w-full max-w-[340px]">
            <ProductCard p={p} onImageClick={onImageClick} filter={filter} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <VirtualMasonry
      items={products}
      getKey={(p) => pidOf(p)}
      getEstimateRatio={getEstimateRatio}
      gap={typeof gap === "number" ? gap : 16}
      // Performance note:
      // Overscan that is too large keeps *thousands* of cards mounted and can
      // crash the tab when catalogs are big (Chrome "Renderer process gone").
      // A few screens of overscan is enough to feel smooth while keeping memory
      // bounded. We rely on shared caches (image loaded + aspect) to avoid flash.
      overscan={4000}
      columns={columns}
      // estimate phần text/size dưới ảnh
      estimateMetaHeight={48}
      className="w-full"
      render={(p, meta, updateMeta) => (
        <div data-card>
          <ProductCard
            p={p}
            onImageClick={onImageClick}
            filter={filter}
            ratio={meta?.ratio}
            onRatio={(r) => updateMeta({ ratio: r })}
          />
        </div>
      )}
    />
  );
}

export { ProductList };
