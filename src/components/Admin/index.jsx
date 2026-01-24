import React, { useMemo, useState, useEffect, useRef } from "react";
import AuthGuard from "./core/AuthGuard.jsx";
import AdminSheetView from "./AdminSheetView.jsx";
import AiTaggingTool from "./AiTaggingTool.jsx";
import App from "../../App.jsx"; // Reuse the public app
import { listSheet } from "./shared/sheets.js";
import { readLS, writeLS } from "../../utils.js";
import { ensureStableIds } from "../../utils/sanitizeProducts.js";
import { fetchProductsFromTabs, clearProductCache } from "../../services/sheets.multi.js";

// Helper to normalized product data for Sheet View (similar to ProductsPanel)
const safe = (x) => (Array.isArray(x) ? x.filter((v) => v && typeof v === "object") : []);
const s = (v) => (v == null ? "" : String(v));
const parseMaybeJSON = (v) => {
  if (typeof v !== "string") return v;
  const t = v.trim();
  if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
    try { return JSON.parse(t); } catch { return v; }
  }
  return v;
};
const normImages = (v) => Array.isArray(v) ? v : s(v).split(/[\n,|]\s*/).filter(Boolean);

const normProduct = (row) => ({
  // CRITICAL: _id must be unique per product. Prefer the source _id (from sheets.multi.js)
  // which is already deduplicated as `id__gid` or `gid__row`. Fallback to row.id only if missing.
  _id: s(row._id) || s(row.id) || `fallback__${s(row.name)}__${s(row._tab_gid)}__${s(row._row)}`,
  id: s(row.id),
  name: s(row.name).trim(),
  category: s(row.category).trim(),
  type: s(row.type).trim(),
  active: String(row.active || "true").toLowerCase() !== "false",
  images: Array.isArray(row.images) ? row.images : normImages(parseMaybeJSON(row.images ?? row.image)),
  priceBySize: (row && typeof parseMaybeJSON(row.priceBySize) === "object") ? parseMaybeJSON(row.priceBySize) : {},
  description: s(row.description || row.desc || ""),
  banner: !!row.banner,
  tags: s(row.tags || ""),
  descriptionVisibility: row.descriptionVisibility, // Important field
  _tab_key: row._tab_key,
  _tab_gid: row._tab_gid,
});

const useCategories = (products) => useMemo(() => {
  const s = new Set();
  (products || []).forEach(p => {
    if (p.category) s.add(p.category);
  });
  return ["ALL", ...Array.from(s).sort()];
}, [products]);


function TopNav({ tab, setTab, searchTerm, setSearchTerm, filterCategory, setFilterCategory, categories, onManualSync, isSyncing }) {
  const logout = async () => {
    try {
      await fetch("/api/admin/logout", { method: "POST", credentials: "include" });
    } catch { }
    window.location.href = "/";
  };
  return (
    <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-gray-200 supports-[backdrop-filter]:bg-white/60">
      <div className="w-full px-6 flex items-center justify-between h-16 max-w-screen-2xl mx-auto">
        <div className="flex items-center gap-6">
          <div className="flex items-center bg-gray-100/80 p-1 rounded-lg">
            <button
              onClick={() => setTab("preview")}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all duration-200 ${tab === "preview"
                ? "bg-white text-gray-900 shadow-sm ring-1 ring-black/5"
                : "text-gray-500 hover:text-gray-900 hover:bg-gray-200/50"
                }`}
            >
              Xem như khách
            </button>
            <button
              onClick={() => setTab("sheet")}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all duration-200 ${tab === "sheet"
                ? "bg-white text-gray-900 shadow-sm ring-1 ring-black/5"
                : "text-gray-500 hover:text-gray-900 hover:bg-gray-200/50"
                }`}
            >
              Dữ liệu (Sheet)
            </button>
            <button
              onClick={() => setTab("magic")}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all duration-200 flex items-center gap-1.5 ${tab === "magic"
                ? "bg-white text-purple-700 shadow-sm ring-1 ring-black/5"
                : "text-gray-500 hover:text-purple-700 hover:bg-purple-50"
                }`}
            >
              <span>✨</span> Magic Tags
            </button>
          </div>

          {/* Search & Filter Toolbar (Only for Sheet view) */}
          {tab === "sheet" && (
            <div className="flex items-center gap-3 pl-6 border-l border-gray-200 h-8 animate-fadeIn">
              {/* Search */}
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <svg className="h-4 w-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <input
                  type="text"
                  placeholder="Search by ID or Name..."
                  className="pl-9 pr-4 py-1.5 w-64 border border-gray-200 rounded-full text-sm bg-gray-50/50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:bg-white transition-all placeholder-gray-400"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                />
              </div>

              {/* Filter */}
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <svg className="h-4 w-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
                  </svg>
                </div>
                <select
                  className="pl-9 pr-8 py-1.5 border border-gray-200 rounded-full text-sm outline-none bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all appearance-none cursor-pointer hover:bg-white hover:border-gray-300 min-w-[140px]"
                  value={filterCategory}
                  onChange={e => setFilterCategory(e.target.value)}
                >
                  {categories.map(c => {
                    let label = c;
                    if (c === "ALL") label = "All Categories";
                    else {
                      // Format: "banh-hoa" -> "Banh Hoa"
                      label = c.replace(/-/g, " ").replace(/\b\w/g, l => l.toUpperCase());
                    }
                    return <option key={c} value={c}>{label}</option>
                  })}
                </select>
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                  <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-4">
          {/* Manual Sync Button */}
          <button
            onClick={onManualSync}
            disabled={isSyncing}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${isSyncing
              ? 'bg-blue-100 text-blue-400 cursor-not-allowed'
              : 'bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200'
              }`}
            title="Đồng bộ dữ liệu từ Google Sheet"
          >
            <svg className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            {isSyncing ? 'Đang sync...' : 'Sync Sheet'}
          </button>

          <div className="flex flex-col items-end">
            <span className="text-xs font-semibold text-gray-700">Admin Mode</span>
            <span className="text-[10px] text-gray-500">v1.3.0</span>
          </div>
          <button
            onClick={logout}
            className="p-2 rounded-full hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors border border-transparent hover:border-red-100"
            title="Đăng xuất"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </div>
    </nav>
  );
}


export default function AdminIndex() {
  // Persist tab selection
  const [tab, setTab] = useState(() => {
    if (typeof window !== "undefined") return localStorage.getItem("admin.view_tab") || "preview";
    return "preview";
  });

  useEffect(() => {
    if (typeof window !== "undefined") localStorage.setItem("admin.view_tab", tab);
  }, [tab]);

  // Data fetching for Sheet view
  const [products, setProducts] = useState(() => safe(readLS("products") || []));
  const [isSyncing, setIsSyncing] = useState(false);

  // Filter state
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("ALL");
  const categories = useCategories(products);

  const verP = useRef("");
  const syncRef = useRef(null); // Reference to sync function

  // Manual sync function
  const handleManualSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);

    try {
      // Clear cache first
      clearProductCache();

      // Force fetch fresh data
      const list = await fetchProductsFromTabs({});

      if (Array.isArray(list) && list.length > 0) {
        const rows = safe(ensureStableIds(list)).map(normProduct);
        setProducts(rows);
        writeLS("products", rows);
        console.log(`✅ Synced ${rows.length} products from Sheet`);
      } else {
        // Fallback
        const data = await import("../../services/public.api.js").then(m => m.fetchBootstrap());
        if (data?.products) {
          const rows = safe(ensureStableIds(data.products)).map(normProduct);
          setProducts(rows);
          writeLS("products", rows);
        }
      }
    } catch (e) {
      console.error("Manual sync failed", e);
      alert("Sync thất bại: " + e.message);
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    // Sync logic mirrored from App.jsx to fetch full product list (Google Sheets/API)
    let cancelled = false;
    let t;

    const sync = async () => {
      if (typeof document !== "undefined" && document.hidden) {
        if (!cancelled) t = setTimeout(sync, 25000);
        return;
      }

      try {
        const list = await fetchProductsFromTabs({});
        if (cancelled) return;

        if (Array.isArray(list) && list.length > 0) {
          const rows = safe(ensureStableIds(list)).map(normProduct);
          setProducts(rows);
          writeLS("products", rows);
        } else {
          // Try bootstrap if tabs fail (fallback to static data)
          const data = await import("../../services/public.api.js").then(m => m.fetchBootstrap());
          if (data?.products && !cancelled) {
            const rows = safe(ensureStableIds(data.products)).map(normProduct);
            setProducts(rows);
            writeLS("products", rows);
          }
        }
      } catch (e) {
        console.error("Admin data sync failed", e);
      }

      if (!cancelled) t = setTimeout(sync, 15000);
    };

    sync();
    return () => { cancelled = true; clearTimeout(t); };
  }, []);

  return (
    <AuthGuard minRole="editor">
      <div className="flex flex-col min-h-screen bg-gray-50">
        <TopNav
          tab={tab} setTab={setTab}
          searchTerm={searchTerm} setSearchTerm={setSearchTerm}
          filterCategory={filterCategory} setFilterCategory={setFilterCategory}
          categories={categories}
          onManualSync={handleManualSync}
          isSyncing={isSyncing}
        />

        <div className="flex-1 relative">
          {tab === "preview" && (
            <div className="absolute inset-0 bg-white">
              {/* Render the public App with forced Admin mode */}
              <App isAdmin={true} isEmbedded={true} />
            </div>
          )}
          {tab === "sheet" && (
            <div className="absolute inset-0 p-4 overflow-hidden">
              <AdminSheetView
                products={products}
                searchTerm={searchTerm}
                filterCategory={filterCategory}
              />
            </div>
          )}
          {tab === "magic" && (
            <div className="absolute inset-0 overflow-y-auto">
              <AiTaggingTool
                products={products}
                onUpdateProduct={(id, patch) => {
                  setProducts(prev => {
                    const next = prev.map(p => {
                      // match either _id or id
                      if (p._id === id || p.id === id) return { ...p, ...patch };
                      return p;
                    });
                    writeLS("products", next);
                    return next;
                  });
                }}
              />
            </div>
          )}
        </div>
      </div>
    </AuthGuard>
  );
}
