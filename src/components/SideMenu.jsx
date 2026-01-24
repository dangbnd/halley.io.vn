// src/components/SideMenu.jsx
// Premium left drawer menu with glassmorphism, icons, and branding

import React, { useEffect, useMemo, useState } from "react";

// Category icons mapping
const CATEGORY_ICONS = {
  "100k": "💰",
  "basic": "🎂",
  "btm": "👶",
  "be-trai": "👦",
  "be-gai": "👧",
  "banh-nam": "🎩",
  "banh-nu": "👸",
  "banh-hoa": "🌸",
  "hoa-qua": "🍓",
  "banh-lanh": "❄️",
  "bong-lan": "🥮",
  "noel": "🎄",
  "love": "💕",
  "love-cake": "💕",
  "chu-nhat": "📅",
  "banh-tiec": "🎉",
  "2-tang": "🏰",
  "cong-ty": "🏢",
  "than-tai": "🧧",
  "doraemon": "🐱",
  "kuromi": "🖤",
  "melody": "🎀",
  "thu-noi": "🐻",
  "3d": "✨",
  "redvelvet": "❤️",
  "tiramisu": "☕",
  "set": "🎁",
  "default": "🍰",
};

function getCategoryIcon(key) {
  const k = String(key || "").toLowerCase().replace(/[_\s]+/g, "-");
  for (const [pattern, icon] of Object.entries(CATEGORY_ICONS)) {
    if (k.includes(pattern) || pattern.includes(k)) return icon;
  }
  return CATEGORY_ICONS.default;
}

function humanizeCategoryLabel(raw = "") {
  const s0 = String(raw || "").trim();
  if (!s0) return "";

  if (/[\u0080-\uFFFF]/.test(s0)) return s0;

  const HARD = {
    "100k": "100K",
    "3d": "3D",
    "basic": "Bánh Basic",
    "btm": "Bánh trẻ em",
    "be-trai": "Bánh bé trai",
    "be-gai": "Bánh bé gái",
    "doraemon": "Bánh Doraemon",
    "thu-noi": "Bánh thú nổi",
    "tao-hinh-3d": "Tạo hình 3D",
    "kuromi": "Kuromi & Melody & Cinna",
    "melody": "Kuromi & Melody & Cinna",
    "cinna": "Kuromi & Melody & Cinna",
    "among-us": "Among Us",
    "redvelvet": "Red Velvet",
    "love": "Love cake",
  };
  const k0 = s0.toLowerCase();
  if (HARD[k0]) return HARD[k0];

  const tokens = k0.replace(/[_-]+/g, " ").split(/\s+/).filter(Boolean);

  const MAP = {
    banh: "Bánh", be: "Bé", trai: "trai", gai: "gái", nu: "nữ", nam: "nam",
    hoa: "hoa", qua: "quả", set: "Set", cong: "Công", ty: "ty", chua: "Chưa",
    phan: "phân", loai: "loại", tao: "Tạo", hinh: "hình", thuyen: "thuyền",
    tre: "trẻ", em: "em", noel: "Noel",
  };

  const out = tokens.map((t) => {
    if (MAP[t]) return MAP[t];
    if (/^\d+[a-z]$/i.test(t)) return t.toUpperCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  });
  return out.join(" ");
}

function CloseIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path d="M7 7l10 10M17 7L7 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function ChevronIcon({ open, className = "" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} transition-transform duration-200 ${open ? "rotate-90" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function HomeIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 12l9-9 9 9M5 10v10a1 1 0 001 1h3a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1h3a1 1 0 001-1V10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MenuRow({ active, children, onClick, right, indentPx = 0, icon, isHome = false }) {
  return (
    <div
      className={
        "group flex items-center gap-3 rounded-2xl px-3 py-2.5 cursor-pointer transition-all duration-200 " +
        (active
          ? "bg-gradient-to-r from-pink-100 to-rose-50 shadow-sm ring-1 ring-pink-200/50"
          : "hover:bg-white/60 hover:shadow-sm")
      }
      style={{ paddingLeft: indentPx ? 12 + indentPx : undefined }}
      onClick={onClick}
    >
      {/* Icon box */}
      <div className={
        "flex-shrink-0 h-8 w-8 rounded-xl grid place-items-center text-base transition-all duration-200 " +
        (active
          ? "bg-gradient-to-br from-pink-500 to-rose-500 text-white shadow-md"
          : isHome
            ? "bg-gradient-to-br from-pink-100 to-rose-100 text-pink-600 group-hover:from-pink-200 group-hover:to-rose-200"
            : "bg-white/80 shadow-sm group-hover:shadow-md")
      }>
        {icon}
      </div>

      <div className="flex-1 text-left text-[15px] leading-5 font-medium">
        {children}
      </div>
      {right}
    </div>
  );
}

function Collapse({ open, children }) {
  return (
    <div className={"grid transition-all duration-200 " + (open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

function CategoryTree({ nodes, expandedSet, toggleExpand, selected, onPick, depth = 0 }) {
  if (!nodes || !nodes.length) return null;

  return (
    <div className={depth ? "pl-3 ml-4 border-l-2 border-pink-100" : ""}>
      <div className="space-y-1">
        {nodes.map((n) => {
          const id = String(n.key || n.path || "");
          const hasChildren = Array.isArray(n.children) && n.children.length > 0;
          const open = expandedSet.has(id);
          const active = String(selected || "") === id;
          const rawLabel = String(n.label || n.name || "").trim();
          const label = rawLabel && rawLabel !== id ? rawLabel : humanizeCategoryLabel(id);
          const indent = depth * 12;
          const icon = getCategoryIcon(id);

          return (
            <div key={id}>
              <MenuRow
                active={active}
                onClick={() => onPick?.(id)}
                indentPx={indent}
                icon={icon}
                right={
                  hasChildren ? (
                    <button
                      type="button"
                      className={
                        "h-8 w-8 rounded-xl grid place-items-center transition-all duration-200 " +
                        (open
                          ? "bg-pink-100 text-pink-600"
                          : "bg-white/60 hover:bg-white text-gray-400 hover:text-gray-600 shadow-sm")
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(id);
                      }}
                      aria-label={open ? "Thu gọn" : "Mở rộng"}
                    >
                      <ChevronIcon open={open} className="h-4 w-4" />
                    </button>
                  ) : null
                }
              >
                <span className={active ? "text-pink-700" : "text-gray-700"}>{label}</span>
              </MenuRow>

              {hasChildren && (
                <div className="mt-1">
                  <Collapse open={open}>
                    <CategoryTree
                      nodes={n.children}
                      expandedSet={expandedSet}
                      toggleExpand={toggleExpand}
                      selected={selected}
                      onPick={onPick}
                      depth={depth + 1}
                    />
                  </Collapse>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function SideMenu({
  open,
  onClose,
  onGoHome,
  categories,
  menuByKey,
  selectedCategory,
  onPickCategory,
}) {
  const [productsOpen, setProductsOpen] = useState(true);
  const [expanded, setExpanded] = useState(() => new Set());

  const expandedSet = useMemo(() => expanded, [expanded]);

  const toggleExpand = (path) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  // Auto-expand ancestors of selected category
  useEffect(() => {
    if (!open) return;
    const sel = String(selectedCategory || "").trim();
    if (!sel) return;
    const byKey = menuByKey;
    if (!byKey || typeof byKey.get !== "function") return;

    const chain = [];
    let cur = byKey.get(sel);
    while (cur && cur.parent) {
      const p = String(cur.parent || "").trim();
      if (!p) break;
      chain.push(p);
      cur = byKey.get(p);
    }
    if (!chain.length) return;

    setExpanded((prev) => {
      const next = new Set(prev);
      for (const k of chain) next.add(k);
      return next;
    });
  }, [open, selectedCategory, menuByKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70]">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      {/* Premium Drawer */}
      <aside
        className={
          "absolute left-0 top-0 bottom-0 w-[320px] max-w-[85vw] " +
          "bg-gradient-to-b from-white/95 via-white/90 to-pink-50/90 " +
          "backdrop-blur-xl rounded-r-[2rem] shadow-2xl " +
          "border-r border-white/50 overflow-hidden"
        }
      >
        {/* Decorative gradient orbs */}
        <div className="absolute -top-20 -right-20 w-40 h-40 bg-gradient-to-br from-pink-300/30 to-rose-300/30 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-1/2 -left-10 w-32 h-32 bg-gradient-to-br from-pink-200/20 to-orange-200/20 rounded-full blur-2xl pointer-events-none" />

        {/* Header with branding */}
        <div className="relative z-10 sticky top-0 bg-gradient-to-b from-white/95 to-white/80 backdrop-blur-xl border-b border-pink-100/50">
          <div className="px-5 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {/* Logo */}
                <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-pink-500 to-rose-500 shadow-lg shadow-pink-500/30 grid place-items-center">
                  <span className="text-white text-lg font-bold">H</span>
                </div>
                <div>
                  <div className="text-lg font-bold bg-gradient-to-r from-pink-600 to-rose-500 bg-clip-text text-transparent">
                    HALLEY
                  </div>
                  <div className="text-[10px] uppercase tracking-widest text-gray-400 -mt-0.5">Bakery</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-10 w-10 rounded-2xl bg-white/80 hover:bg-white border border-gray-100 shadow-sm hover:shadow-md grid place-items-center transition-all duration-200"
                aria-label="Đóng"
              >
                <CloseIcon className="h-5 w-5 text-gray-500" />
              </button>
            </div>
          </div>
        </div>

        {/* Menu content */}
        <div className="relative z-10 p-4 overflow-y-auto" style={{ maxHeight: "calc(100vh - 80px)" }}>
          {/* Home link */}
          <MenuRow
            active={!selectedCategory}
            onClick={onGoHome}
            icon={<HomeIcon className="h-4 w-4" />}
            isHome
          >
            <span className={!selectedCategory ? "text-pink-600 font-semibold" : "text-gray-700"}>
              Trang chủ
            </span>
          </MenuRow>

          {/* Products section */}
          <div className="mt-3">
            <MenuRow
              active={false}
              onClick={() => setProductsOpen((v) => !v)}
              icon="🛍️"
              right={
                <div className={
                  "h-8 w-8 rounded-xl grid place-items-center transition-all duration-200 " +
                  (productsOpen ? "bg-pink-100 text-pink-600" : "bg-white/60 text-gray-400 shadow-sm")
                }>
                  <ChevronIcon open={productsOpen} className="h-4 w-4" />
                </div>
              }
            >
              <span className="text-gray-700">Sản phẩm</span>
            </MenuRow>

            <Collapse open={productsOpen}>
              <div className="mt-2 space-y-1">
                <CategoryTree
                  nodes={categories || []}
                  expandedSet={expandedSet}
                  toggleExpand={toggleExpand}
                  selected={selectedCategory}
                  onPick={(path) => onPickCategory?.(path)}
                />
              </div>
            </Collapse>
          </div>
        </div>

        {/* Footer gradient */}
        <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-pink-100/50 to-transparent pointer-events-none" />
      </aside>
    </div>
  );
}
