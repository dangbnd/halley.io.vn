// src/lib/storage.js
// Tiny localStorage helpers (safe in private mode / SSR).

export const LS = {
  // Versioned keys to avoid UI bugs when older builds stored a different shape
  // (missing _id/_tab_gid, etc.) which can break masonry keys + virtualization.
  PRODUCTS: "hb_products_v3",
  MENU: "hb_menu_taxonomy_v2",
  ANNOUNCEMENTS: "halley_announcements",
};

// Legacy keys (older builds)
const LEGACY = {
  PRODUCTS: "products",
  MENU: "menu_taxonomy",
};

const hasLS = () =>
  typeof window !== "undefined" && typeof window.localStorage !== "undefined";

export function readLS(key, fallback = null) {
  try {
    if (!hasLS()) return fallback;
    let v = window.localStorage.getItem(key);

    // One-time migration from legacy keys.
    if (!v && key === LS.PRODUCTS) v = window.localStorage.getItem(LEGACY.PRODUCTS);
    if (!v && key === LS.MENU) v = window.localStorage.getItem(LEGACY.MENU);

    const parsed = v ? JSON.parse(v) : null;
    if (parsed == null) return fallback;

    // If we read from legacy, persist into the new key for next loads.
    if (v && !window.localStorage.getItem(key)) {
      try {
        window.localStorage.setItem(key, JSON.stringify(parsed));
      } catch {}
    }

    return parsed;
  } catch {
    return fallback;
  }
}

export function writeLS(key, value) {
  try {
    if (!hasLS()) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function removeLS(key) {
  try {
    if (!hasLS()) return;
    window.localStorage.removeItem(key);
  } catch {}
}
