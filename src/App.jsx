// src/App.jsx
// Home-only Pinterest-like feed + Pinterest-like detail page (route via ?pid=)

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Header from "./components/Header.jsx";
import { ProductList } from "./components/ProductList.jsx";
import ProductDetail from "./components/ProductDetail.jsx";

import { DATA } from "./data.js";
import { LS, readLS, writeLS } from "./utils.js";
import { pidOf } from "./utils/pid.js";
import { tagKey } from "./utils/tagKey.js";
// NOTE: We intentionally avoid debounced search / forced remounts to prevent
// "double render" flashes and the "white remount" frame in masonry.
import { readProductTabsFromEnv, fetchProductsFromTabs } from "./services/sheets.multi.js";
import { normalizeTags } from "./lib/tags.js";
import { normalizeSearchToken } from "./lib/tag-utils.js";
import SideMenu from "./components/SideMenu.jsx";
import { fetchMenuItems } from "./services/menu.sheet.js";
import { buildMenuTree, buildDescendantsIndex } from "./lib/menuTree.js";
import { fetchBootstrap, fetchProduct, readBootstrapPromise } from "./services/public.api.js";
import { ensureStableIds, looksValidForMasonry } from "./utils/sanitizeProducts.js";

/* ---------------- Category helpers ---------------- */
function splitCategoryPath(s = "") {
  const raw = String(s || "").trim();
  if (!raw) return [];
  // Common separators in Sheets: ">", "/", "|", "»", "›".
  return raw
    .split(/\s*(?:>|\/|\||»|›)\s*/g)
    .map((x) => x.trim())
    .filter(Boolean);
}

function normKey(s = "") {
  // Turn a category label/slug into a stable comparable key.
  // Ex: "Bánh bé trai" -> "banh-be-trai", "be_trai" -> "be-trai".
  const x = String(s || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
  return x
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function canonicalLeafLabel(rawLeaf = "") {
  const s0 = String(rawLeaf || "").trim();
  if (!s0) return "";

  // If it already contains Vietnamese / non-ascii, keep it.
  if (/[\u0080-\uFFFF]/.test(s0)) return s0;

  const k = normKey(s0);
  const MAP = {
    "be-trai": "Bánh bé trai",
    "be-gai": "Bánh bé gái",
    "doraemon": "Bánh Doraemon",
    "thu-noi": "Bánh thú nổi",
    "tao-hinh-3d": "Tạo hình 3D",
    "tao-hinh": "Tạo hình 3D",
    "kuromi": "Kuromi & Melody & Cinna",
    "melody": "Kuromi & Melody & Cinna",
    "cinna": "Kuromi & Melody & Cinna",
    "among-us": "Among Us",
  };
  return MAP[k] || s0;
}

function isKidsLeaf(rawLeaf = "") {
  const k = normKey(rawLeaf);
  if (!k) return false;
  // "Bánh trẻ em" is parent of these (as requested).
  return (
    k === "be-trai" ||
    k === "be-gai" ||
    k === "doraemon" ||
    k === "thu-noi" ||
    k === "tao-hinh-3d" ||
    k === "tao-hinh" ||
    k === "kuromi" ||
    k === "melody" ||
    k === "cinna" ||
    k === "among-us"
  );
}

function deriveCategorySegs(p) {
  // Produce the same hierarchical category path used by the menu.
  // This is IMPORTANT so filtering by a parent category includes descendants,
  // even when the sheet only stores a leaf slug.
  let segs = splitCategoryPath(p?.category);

  const typeSegs = splitCategoryPath(p?.type);
  const tabSegs = splitCategoryPath(p?._tab_key);

  if (segs.length === 1) {
    const leafRaw = segs[0];
    const leaf = canonicalLeafLabel(leafRaw);

    // Special rule: "Bánh trẻ em" is parent of bé trai/bé gái/... (n-level menu).
    if (isKidsLeaf(leafRaw)) {
      segs = ["Bánh trẻ em", leaf];
    } else if (typeSegs.length === 1 && typeSegs[0] && typeSegs[0] !== leafRaw) {
      segs = leaf ? [typeSegs[0], leaf] : [typeSegs[0]];
    } else if (tabSegs.length === 1 && tabSegs[0] && tabSegs[0] !== leafRaw) {
      segs = leaf ? [tabSegs[0], leaf] : [tabSegs[0]];
    } else {
      segs = leaf ? [leaf] : [];
    }
  } else if (segs.length > 1) {
    // If it is already a path, still canonicalize the last segment label.
    const last = segs[segs.length - 1];
    segs = [...segs.slice(0, -1), canonicalLeafLabel(last)];
  } else {
    // No category: fall back to type or tab.
    if (typeSegs.length === 1) segs = [typeSegs[0]];
    else if (tabSegs.length === 1) segs = [tabSegs[0]];
  }

  // If the type itself says "Bánh trẻ em" and leaf is a kid leaf, keep that.
  if (segs.length === 1 && typeSegs.length === 1 && typeSegs[0]) {
    const kType = normKey(typeSegs[0]);
    if (kType === "banh-tre-em" && segs[0] && isKidsLeaf(segs[0])) {
      segs = ["Bánh trẻ em", canonicalLeafLabel(segs[0])];
    }
  }

  return segs.filter(Boolean);
}

function matchCategoryPath(product, selectedPath) {
  if (!selectedPath) return true;
  const want = splitCategoryPath(selectedPath);
  if (!want.length) return true;
  const have = deriveCategorySegs(product);
  if (!have.length) return false;
  // Selecting a parent should include all its descendants.
  if (have.length < want.length) return false;
  for (let i = 0; i < want.length; i++) {
    if (have[i] !== want[i]) return false;
  }
  return true;
}

function pickMenuKeyFromText(raw, { byKey, labelToKey } = {}) {
  const s = String(raw || "").trim();
  if (!s) return "";
  // Exact key match.
  if (byKey && byKey.has(s)) return s;
  const k = normKey(s);
  if (byKey && byKey.has(k)) return k;
  if (labelToKey && labelToKey.has(k)) return labelToKey.get(k) || "";
  return "";
}

function getProductMenuKey(p, model) {
  if (!p) return "";
  const m = model || {};

  // Prefer explicit category, then type, then tab key.
  const candidates = [p.category, p.type, p._tab_key];
  for (const raw of candidates) {
    const segs = splitCategoryPath(raw);
    if (segs.length) {
      // Use the most specific segment first (last segment).
      for (let i = segs.length - 1; i >= 0; i--) {
        const k = pickMenuKeyFromText(segs[i], m);
        if (k) return k;
      }
    } else {
      const k = pickMenuKeyFromText(raw, m);
      if (k) return k;
    }
  }
  return "";
}

/* ---------------- Search helpers (Vietnamese-friendly) ---------------- */

function matchQuery(q, p) {
  // Use our centralized normalizer so "hoa-qua" matches "hoa qua".
  const terms = normalizeSearchToken(q);
  if (!terms.length) return true;

  // Combine all searchable text into one big string
  const hayRaw = [
    p?.name,
    p?.title,
    p?.category,
    p?.type,
    p?.tags,
    p?.description,
    p?.desc,
  ]
    .filter(Boolean)
    .join(" ");

  // Normalize the haystack too (this splits "hoa-qua" in data into ["hoa", "qua"])
  const tokens = normalizeSearchToken(hayRaw);

  // all terms must match
  for (const t of terms) {
    let ok = false;
    for (const tok of tokens) {
      // Guard: very short terms (e.g. "em") should NOT do prefix-match 
      // if they are extremely short, but normally we want some flexibility.
      // Keeping original rule: allow prefix if term length >= 3.
      const allowPrefix = t.length >= 3;
      if (tok === t || (allowPrefix && tok.startsWith(t))) {
        ok = true;
        break;
      }
    }
    if (!ok) return false;
  }
  return true;
}

function scrollToTopOnce() {
  // One synchronous jump only (no raf/timeouts) to avoid visible "double jump".
  try {
    const se = document.scrollingElement || document.documentElement;
    if (se) se.scrollTop = 0;
    window.scrollTo(0, 0);
  } catch { }
}

// Fisher-Yates shuffle
function shuffle(array) {
  const arr = [...array]; // shallow copy to avoid mutating source if needed
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function App({ isAdmin: isAdminProp = false, isEmbedded = false }) {
  const [products, setProducts] = useState(() => {
    const cached = readLS(LS.PRODUCTS, DATA.products || []);
    const safe = ensureStableIds(Array.isArray(cached) ? cached : []);
    return shuffle(safe);
  });
  const [menuItems, setMenuItems] = useState(() => readLS(LS.MENU, []));
  const [q, setQ] = useState("");
  const [quick, setQuick] = useState(null);
  // Tag filter INSIDE detail view (filters ONLY related pins; does NOT leave the detail overlay).
  const [detailTag, setDetailTag] = useState(null); // { key, label }
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("");

  const [isAdminState, setIsAdminState] = useState(false);
  const isAdmin = isAdminProp || isAdminState;

  /* ---------------- Pinterest-level bootstrap ---------------- */
  // Start from:
  // 1) localStorage cache (instant after first visit)
  // 2) server-side cached bootstrap (fast first visit)
  // then keep syncing in background.
  useEffect(() => {
    fetchBootstrap().then((data) => {
      // Only update from bootstrap if we get significantly more data
      // This prevents fresh Admin updates from being overwritten by stale CDN cache
      if (data?.products) {
        const currentCount = Array.isArray(products) ? products.length : 0;
        const newCount = Array.isArray(data.products) ? data.products.length : 0;
        // Only update if bootstrap has more products OR if local is nearly empty
        if (newCount > currentCount || currentCount < 10) {
          setProducts(ensureStableIds(data.products));
          writeLS(LS.PRODUCTS, data.products);
        }
      }
      if (data?.menu) {
        setMenuItems(data.menu);
        writeLS(LS.MENU, data.menu);
      }
    });

    // Also check for ?admin=true
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      if (p.get("admin") === "true") {
        setIsAdminState(true);
      }
    }

    let cancelled = false;

    async function hydrate() {
      try {
        // If we already have a decent local cache, don't override it.
        // If a legacy cache is present but missing stable _id keys, masonry can
        // show huge blank gaps / drifting cards. Only trust cache if it looks valid.
        const hasProducts = looksValidForMasonry(products) && products.length > 20;
        const hasMenu = Array.isArray(menuItems) && menuItems.length > 0;
        if (hasProducts && hasMenu) return;

        const p0 = readBootstrapPromise();
        const j = p0 ? await p0 : await fetchBootstrap({ limit: 240, mode: "thin" });
        if (cancelled) return;
        const items = Array.isArray(j?.items) ? j.items : [];
        const menu = Array.isArray(j?.menu) ? j.menu : [];
        if (!hasProducts && items.length) {
          const thin = ensureStableIds(items.map((x) => ({ ...x, _full: false })));
          setProducts(thin);
          writeLS(LS.PRODUCTS, thin);
        }
        if (!hasMenu && menu.length) {
          setMenuItems(menu);
          writeLS(LS.MENU, menu);
        }
      } catch {
        // ignore
      }
    }

    hydrate();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep search/category state in the URL so users can copy/F5 without losing context.
  // Query params:
  // - q   : search keyword
  // - cat : menu key
  const setURLState = useCallback((next, { replace = false } = {}) => {
    try {
      const u = new URL(location.href);

      if (next && Object.prototype.hasOwnProperty.call(next, "q")) {
        const v = String(next.q || "").trim();
        if (v) u.searchParams.set("q", v);
        else u.searchParams.delete("q");
      }

      if (next && Object.prototype.hasOwnProperty.call(next, "cat")) {
        const v = String(next.cat || "").trim();
        if (v) u.searchParams.set("cat", v);
        else u.searchParams.delete("cat");
      }

      if (replace) window.history.replaceState(null, "", u);
      else window.history.pushState(null, "", u);
    } catch { }
  }, []);

  // Per request: keep Home feed in sync with Detail page (desktop = 5 cols).
  // Also prevents "few results drift" when the grid suddenly switches columns.
  const [homeCols, setHomeCols] = useState(5);
  useLayoutEffect(() => {
    const calc = () => {
      const w = window.innerWidth || 0;
      if (w < 640) return 2;
      if (w < 1024) return 3;
      return 5;
    };
    let raf = 0;
    const apply = () => {
      raf = 0;
      setHomeCols(calc());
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


  // If opened directly with ?pid=..., closing should just remove pid (not history.back out of site)
  const quickInitFromURLRef = useRef(false);

  // Keep the feed mounted and show detail as an overlay.
  // This preserves scroll position automatically when closing/back.
  const overlayRef = useRef(null);

  // Cache per-product full payload so opening pins feels instant.
  const fullProductCacheRef = useRef(new Map());

  /* ---------------- Data sync (multi-tab GViz) ---------------- */
  useEffect(() => {
    let cancelled = false;
    const syncMs = Number(import.meta.env.VITE_SYNC_INTERVAL_MS || 600000);

    // Let first paint happen before doing heavier parsing/network work,
    // especially when we already have a cached catalog in localStorage.
    const scheduleOnce = (fn) => {
      const hasCache = (() => {
        try {
          const cached = readLS(LS.PRODUCTS, null);
          return Array.isArray(cached) && cached.length > 0;
        } catch {
          return false;
        }
      })();

      // If we have cache, prefer idle time; otherwise start right after first paint.
      if (hasCache && typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(() => fn(), { timeout: 1500 });
        return () => window.cancelIdleCallback?.(id);
      }
      const raf = requestAnimationFrame(() => fn());
      return () => cancelAnimationFrame(raf);
    };

    async function sync() {
      try {
        const list = await fetchProductsFromTabs({});
        if (cancelled) return;
        // IMPORTANT: Never wipe existing data with an empty fetch.
        // When env vars are missing (VITE_SHEET_ID / VITE_PRODUCT_TABS) or
        // network is temporarily blocked, fetchProductsFromTabs() can return [].
        // If we write that to localStorage, the whole site looks like "mất hết".
        if (Array.isArray(list) && list.length > 0) {
          const safe = ensureStableIds(list);
          // If the cached shape is invalid (e.g. legacy cache), this also heals it.
          if (!looksValidForMasonry(safe)) {
            console.warn("sync produced invalid keys; forcing stable ids");
          }

          // STABLE UPDATE:
          // Do NOT re-shuffle here. The user already saw a random order on mount 
          // (from useState init). If we shuffle again now, the screen "jumps".
          // Instead, we merge the new data into the EXISTING order.
          setProducts(prev => {
            const newMap = new Map(safe.map(p => [pidOf(p), p]));
            const nextList = [];

            // 1. Keep existing items in their current random order (updating data)
            for (const oldP of prev) {
              const id = pidOf(oldP);
              if (newMap.has(id)) {
                nextList.push(newMap.get(id));
                newMap.delete(id);
              }
            }

            // 2. Append truly new items (if any) at the end
            // (These we can shuffle or just append; appending is safer for layout stability)
            if (newMap.size > 0) {
              nextList.push(...newMap.values());
            }

            // Optimization: if list is identical, return prev to skip render
            // (But object refs changed, so React might re-render anyway. 
            // The key is the ORDER stays the same).

            // Side effect: Update cache with THIS stable order
            // (So next F5 uses this order? No, F5 re-shuffles anyway. 
            // Writing to LS here just ensures we have the latest data).
            writeLS(LS.PRODUCTS, nextList);
            return nextList;
          });
        } else {
          // Keep previous cache (localStorage/DATA.products) intact.
          console.warn(
            "sync skipped: empty product list (check VITE_SHEET_ID/VITE_PRODUCT_TABS or network)"
          );
        }
      } catch (e) {
        console.error("sync products fail:", e);
      }
    }

    const cancelInitial = scheduleOnce(sync);
    const t = setInterval(sync, syncMs);
    return () => {
      cancelled = true;
      cancelInitial?.();
      clearInterval(t);
    };
  }, []);

  /* ---------------- Menu taxonomy sync (GViz) ---------------- */
  useEffect(() => {
    let cancelled = false;
    const syncMs = Number(import.meta.env.VITE_MENU_SYNC_INTERVAL_MS || 600000);

    const scheduleOnce = (fn) => {
      const hasCache = (() => {
        try {
          const cached = readLS(LS.MENU, null);
          return Array.isArray(cached) && cached.length > 0;
        } catch {
          return false;
        }
      })();

      if (hasCache && typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(() => fn(), { timeout: 1500 });
        return () => window.cancelIdleCallback?.(id);
      }
      const raf = requestAnimationFrame(() => fn());
      return () => cancelAnimationFrame(raf);
    };

    async function syncMenu() {
      try {
        const list = await fetchMenuItems({});
        if (cancelled) return;
        // Never wipe existing taxonomy with an empty fetch.
        if (Array.isArray(list) && list.length > 0) {
          setMenuItems(list);
          writeLS(LS.MENU, list);
        } else {
          console.warn("menu sync skipped: empty list (check VITE_MENU_GID)");
        }
      } catch (e) {
        console.error("sync menu fail:", e);
      }
    }

    const cancelInitial = scheduleOnce(syncMenu);
    const t = setInterval(syncMenu, syncMs);
    return () => {
      cancelled = true;
      cancelInitial?.();
      clearInterval(t);
    };
  }, []);

  /* ---------------- Detail deep-link ---------------- */
  const openQuick = useCallback((p) => {
    if (!p) return;
    setDetailTag(null);
    setQuick(p);
    const u = new URL(location.href);
    u.searchParams.set("pid", pidOf(p));
    // Main image frame is fixed 4/5, so no need to persist any `ar` param.
    u.searchParams.delete("ar");
    window.history.pushState(null, "", u);

    // Hydrate full product fields in background (description, price tables, etc.).
    // Do NOT block opening: main image is already prefetched by ProductCard.
    try {
      const pid = pidOf(p);
      if (!pid) return;
      const cached = fullProductCacheRef.current.get(pid);
      if (cached) {
        setQuick((cur) => (cur && pidOf(cur) === pid ? cached : cur));
        // Also update the list so subsequent related calculations use full data.
        setProducts((prev) => {
          if (!Array.isArray(prev)) return prev;
          const next = prev.map((x) => (x && pidOf(x) === pid ? cached : x));
          writeLS(LS.PRODUCTS, next);
          return next;
        });
        return;
      }
      if (p._full) return;

      (async () => {
        try {
          const j = await fetchProduct(pid);
          const full = j?.item;
          if (!full) return;
          const merged = { ...p, ...full, _full: true };
          fullProductCacheRef.current.set(pid, merged);
          setQuick((cur) => (cur && pidOf(cur) === pid ? merged : cur));
          setProducts((prev) => {
            if (!Array.isArray(prev)) return prev;
            const next = prev.map((x) => (x && pidOf(x) === pid ? merged : x));
            writeLS(LS.PRODUCTS, next);
            return next;
          });
        } catch {
          // ignore
        }
      })();
    } catch {
      // ignore
    }
  }, []);

  // When opening the detail overlay, ensure its own scroller starts at top.
  useEffect(() => {
    if (!quick) return;
    const el = overlayRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      try {
        el.scrollTop = 0;
      } catch { }
    });
  }, [quick, menuOpen]);

  const closeQuick = useCallback(() => {
    setDetailTag(null);
    setQuick(null);
    const u = new URL(location.href);
    u.searchParams.delete("pid");
    u.searchParams.delete("ar");

    if (quickInitFromURLRef.current) {
      // opened directly from URL, stay on the page
      window.history.replaceState(null, "", u);
      quickInitFromURLRef.current = false;
    } else {
      // normal open from feed
      window.history.back();
    }
  }, []);

  // Close detail overlay without navigating history back (used for search/logo actions).
  const closeQuickSoft = useCallback(() => {
    setDetailTag(null);
    setQuick(null);
    const u = new URL(location.href);
    u.searchParams.delete("pid");
    u.searchParams.delete("ar");
    window.history.replaceState(null, "", u);
    quickInitFromURLRef.current = false;
  }, []);

  /* ---------------- Header actions ---------------- */
  const handleLogoClick = useCallback(() => {
    // Per latest requirement: clicking the logo opens the side menu.
    setMenuOpen((v) => !v);
  }, []);

  const handleGoHome = useCallback(() => {
    setMenuOpen(false);
    closeQuickSoft();
    setQ("");
    setSelectedCategory("");
    // Keep URL clean for copy/F5.
    setURLState({ q: "", cat: "" }, { replace: true });
    scrollToTopOnce();
  }, [closeQuickSoft, setURLState]);

  const handlePickCategory = useCallback(
    (path) => {
      setMenuOpen(false);
      closeQuickSoft();
      setQ("");
      const cat = String(path || "").trim();
      setSelectedCategory(cat);
      // Persist category in URL for share/F5.
      setURLState({ q: "", cat }, { replace: false });
      scrollToTopOnce();
    },
    [closeQuickSoft, setURLState]
  );

  const handleSearchChange = useCallback(
    (val) => {
      // Searching from ANY view should behave like the Home search.
      // If a detail overlay is open, close it immediately.
      if (quick) closeQuickSoft();
      if (menuOpen) setMenuOpen(false);
      // Search overrides category browse.
      if (String(val || "").trim()) setSelectedCategory("");
      setQ(val);
      // While typing, replace URL (avoid flooding history).
      setURLState({ q: String(val || ""), cat: "" }, { replace: true });
      // Do NOT auto-scroll while typing; it causes visible flashes.
    },
    [quick, menuOpen, closeQuickSoft, setURLState]
  );

  const handleSearchSubmit = useCallback(() => {
    const qq = String(q || "").trim();
    // On submit, push a history entry so back/forward feels natural.
    setURLState({ q: qq, cat: "" }, { replace: false });
    scrollToTopOnce();
  }, [q, setURLState]);



  useEffect(() => {
    const applyFromURL = () => {
      const u = new URL(location.href);

      // Restore browse/search state
      const qUrl = String(u.searchParams.get("q") || "");
      const catUrl = String(u.searchParams.get("cat") || "");
      // Only set when different to avoid re-renders
      setQ((prev) => (prev === qUrl ? prev : qUrl));
      setSelectedCategory((prev) => {
        // Search overrides category
        const nextCat = qUrl.trim() ? "" : catUrl;
        return prev === nextCat ? prev : nextCat;
      });

      const pid = u.searchParams.get("pid");
      if (!pid) {
        setQuick(null);
        // restore scroll when coming back to feed
        return;
      }

      if (!quick) quickInitFromURLRef.current = true;

      // IMPORTANT: avoid swapping the `quick` object when products finish syncing.
      // Replacing the object causes ProductDetail (and the main image) to rerender
      // and can look like an image "nháy" once after the feed finishes loading.
      const curPid = quick ? pidOf(quick) : "";
      if (curPid && curPid === pid) return;

      const found = (products || []).find((p) => pidOf(p) === pid || String(p?._id || "") === pid);
      if (found) setQuick(found);
    };

    applyFromURL();
    window.addEventListener("popstate", applyFromURL);
    return () => window.removeEventListener("popstate", applyFromURL);
  }, [products, quick]);

  // Lock body scroll while a modal overlay is open (detail or menu).
  useEffect(() => {
    if (typeof document === "undefined") return;
    const body = document.body;
    const prevOverflow = body.style.overflow;
    const prevPaddingRight = body.style.paddingRight;

    const lock = quick || menuOpen;
    if (lock) {
      // Prevent layout shift when the right scrollbar disappears.
      // (Drawer open/close was causing the whole page to "nhảy".)
      const scrollbarW = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
      body.style.overflow = "hidden";
      if (scrollbarW) body.style.paddingRight = `${scrollbarW}px`;
    }

    return () => {
      body.style.overflow = prevOverflow;
      body.style.paddingRight = prevPaddingRight;
    };
  }, [quick, menuOpen]);

  /* ---------------- Menu model (tree + descendants + label map) ---------------- */
  const menuModel = useMemo(() => {
    const { roots, byKey } = buildMenuTree(menuItems || []);
    const descendants = buildDescendantsIndex(roots);
    const labelToKey = new Map();
    for (const it of menuItems || []) {
      const k = String(it?.key || "").trim();
      const lbl = String(it?.label || "").trim();
      if (k) {
        labelToKey.set(normKey(k), k);
      }
      if (lbl) {
        labelToKey.set(normKey(lbl), k || lbl);
      }
    }
    // convenience: children of "product" key are the "Sản phẩm" categories
    const productNode = byKey.get("product");
    const productChildren = productNode?.children || [];
    return { roots, byKey, descendants, labelToKey, productChildren };
  }, [menuItems]);

  /* ---------------- Search + feed ---------------- */
  const list = useMemo(() => {
    const qq = String(q || "").trim();
    // Search mode
    if (qq) return (products || []).filter((p) => matchQuery(qq, p));

    // Browse by category (when not searching)
    const catKey = String(selectedCategory || "").trim();
    if (catKey) {
      const set =
        menuModel?.descendants?.get(catKey) ||
        new Set([catKey]);
      return (products || []).filter((p) => {
        const pk = getProductMenuKey(p, menuModel);
        return pk ? set.has(pk) : false;
      });
    }

    return products || [];
  }, [products, q, selectedCategory, menuModel]);

  /* ---------------- Related for detail ---------------- */
  const related = useMemo(() => {
    if (!quick) return [];

    // User requirement: "Related" must be the NEXT items in the SAME category (circular).
    // It should NOT jump to a different category, even if the user is viewing "All".

    // 1. Determine local context (Category > Tab > All)
    const catSegs = deriveCategorySegs(quick);
    const catPath = catSegs.join(" > ");
    const quickPid = pidOf(quick);

    let pool = [];

    if (catPath) {
      // Strict category siblings
      pool = (products || []).filter(p => deriveCategorySegs(p).join(" > ") === catPath);
    }

    // Fallback: if no category (or pool is just self), try grouping by Tab/Sheet
    if (pool.length < 2) {
      const tabKey = quick._tab_key || quick.type;
      if (tabKey) {
        pool = (products || []).filter(p => (p._tab_key || p.type) === tabKey);
      }
    }

    // Final fallback: if completely uncategorized, use full list
    if (pool.length < 2) {
      pool = [...(products || [])];
    } else {
      pool = [...pool];
    }

    // IMPORTANT: Sort naturally so "3D (1)" is followed by "3D (2)" not random DB order.
    pool.sort((a, b) => {
      const na = String(a?.name || "").trim();
      const nb = String(b?.name || "").trim();
      return na.localeCompare(nb, undefined, { numeric: true, sensitivity: "base" });
    });

    if (pool.length < 2) return [];

    // 2. Find position in the sorted pool
    const currentIndex = pool.findIndex((p) => pidOf(p) === quickPid);

    if (currentIndex === -1) {
      // Fallback if not found (e.g. data sync lag)
      return pool.slice(0, 20);
    }

    // 3. Circular Slice: Get NEXT items, wrapping around.
    // User wants "to the end" -> show essentially all siblings (limit 200).
    const result = [];
    const limit = Math.min(pool.length - 1, 200);

    for (let i = 1; i <= limit; i++) {
      const idx = (currentIndex + i) % pool.length;
      const p = pool[idx];
      if (pidOf(p) !== quickPid) {
        result.push(p);
      }
    }

    return result;
  }, [quick, products]);

  /* ---------------- Click tag in Detail ---------------- */
  // Pinterest behavior we want:
  // - Tap a tag: filter RELATED pins in-place (keep the main pin on screen, no "go home").
  // - Provide an explicit "Xem tất cả" action to jump to full search results.
  const handlePickTagFromQuickView = useCallback((tag) => {
    const raw = typeof tag === "object" && tag ? String(tag.raw || tag.label || "") : String(tag || "");
    const key = typeof tag === "object" && tag ? String(tag.key || "") : tagKey(raw);
    const kk = String(key || tagKey(raw)).trim();
    const lbl = String(raw || "").trim();
    if (!kk) return;
    setDetailTag({ key: kk, label: lbl || kk });
  }, []);

  const handleClearDetailTag = useCallback(() => {
    setDetailTag(null);
  }, []);

  const handleSearchTagFromQuickView = useCallback(
    (tag) => {
      const raw = String(tag?.label || tag?.raw || tag?.key || "").trim();
      if (!raw) return;
      // Search overrides category browse.
      setSelectedCategory("");
      setQ(raw);
      closeQuickSoft();
      setURLState({ q: raw, cat: "" }, { replace: false });
      scrollToTopOnce();
    },
    [closeQuickSoft, setURLState]
  );

  // Menu categories are defined in the menu sheet under parent key "product".
  const categoryTree = useMemo(() => menuModel.productChildren || [], [menuModel]);

  return (
    <div className="min-h-screen bg-[#f5f5f5]">
      <Header
        brandText={(DATA?.logoText || "H").slice(0, 1).toUpperCase()}
        searchQuery={q}
        onLogoClick={handleLogoClick}
        onSearchChange={handleSearchChange}
        onSearchSubmit={handleSearchSubmit}
        isEmbedded={isEmbedded}
      />

      <SideMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onGoHome={handleGoHome}
        categories={categoryTree}
        menuByKey={menuModel?.byKey}
        selectedCategory={selectedCategory}
        onPickCategory={handlePickCategory}
        isEmbedded={isEmbedded}
      />

      {/* Offset for the fixed header (h-16). If embedded, we might need extra offset or handle it in main. */}
      {/* If embedded, Header is pushed down by 56px (h-14). Main padding needs adjustment. */}
      {/* Actually Header handles its own 'top' position. Main just needs clean pt. */}
      <main
        className={[
          "max-w-[1600px] mx-auto px-4 pb-10",
          "pt-16", // Always 4rem (16) to clear the Header (which is 64px height)
        ].join(" ")}
      >
        <div className="pt-2" />

        {/* Keep feed mounted so back returns to exact scroll position */}
        <ProductList products={list} onImageClick={openQuick} columns={homeCols} />
        {list.length === 0 && !quick && (
          <div className="py-12 text-center text-gray-600">Không có kết quả phù hợp.</div>
        )}

        {/* Detail overlay */}
        {quick && (
          <div
            ref={overlayRef}
            className={["fixed left-0 right-0 bottom-0 z-50 overflow-y-auto bg-[#f5f5f5]", isEmbedded ? "top-32" : "top-16"].join(" ")}
            role="dialog"
            aria-modal="true"
          >
            <div className="max-w-[1600px] mx-auto px-4 pb-10">
              <div className="pt-2" />
              <ProductDetail
                product={quick}
                related={related}
                onBack={closeQuick}
                onPickTag={handlePickTagFromQuickView}
                activeTag={detailTag}
                onClearTag={handleClearDetailTag}
                onSearchTag={handleSearchTagFromQuickView}
                onOpen={openQuick}
                scrollContainerRef={overlayRef}
                isAdmin={isAdmin}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
