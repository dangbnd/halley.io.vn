// src/components/SideMenu.jsx
// Left drawer menu (Pinterest-like) built from the menu taxonomy sheet.

import React, { useEffect, useMemo, useRef, useState } from "react";

// Display labels:
// - If the category already contains non-ASCII chars (Vietnamese), keep it.
// - Otherwise, "humanize" slug-like keys (banh-hoa -> Banh Hoa, 100k -> 100K, ...).
function humanizeCategoryLabel(raw = "") {
  const s0 = String(raw || "").trim();
  if (!s0) return "";

  // Contains Vietnamese / non-ascii => keep original.
  if (/[\u0080-\uFFFF]/.test(s0)) return s0;

  // Common key -> nicer label mappings (best-effort).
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

  const tokens = k0
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const MAP = {
    banh: "Bánh",
    be: "Bé",
    trai: "trai",
    gai: "gái",
    nu: "nữ",
    nam: "nam",
    hoa: "hoa",
    qua: "quả",
    set: "Set",
    cong: "Công",
    ty: "ty",
    chua: "Chưa",
    phan: "phân",
    loai: "loại",
    tao: "Tạo",
    hinh: "hình",
    thuyen: "thuyền",
    tre: "trẻ",
    em: "em",
    noel: "Noel",
  };

  const out = tokens.map((t) => {
    if (MAP[t]) return MAP[t];
    // Keep numbers uppercase (e.g., 100k) and all-caps abbreviations.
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

function ArrowRight({ open }) {
  return (
    <span
      className={
        "inline-block text-gray-600 select-none " + (open ? "rotate-90" : "")
      }
      aria-hidden="true"
    >
      ›
    </span>
  );
}

function MenuRow({ active, children, onClick, right, indentPx = 0 }) {
  return (
    <div
      className={
        "flex items-center gap-2 rounded-2xl px-3 py-2.5 " + (active ? "bg-pink-50" : "hover:bg-black/5")
      }
      style={indentPx ? { paddingLeft: 12 + indentPx } : undefined}
    >
      <div aria-hidden className={"h-2.5 w-2.5 rounded-full " + (active ? "bg-pink-500" : "opacity-0")} />
      <button
        type="button"
        onClick={onClick}
        className="flex-1 text-left text-[15px] leading-5"
      >
        {children}
      </button>
      {right}
    </div>
  );
}

function Collapse({ open, children }) {
  return (
    <div
      className={
        "grid overflow-hidden " + (open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")
      }
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

function CategoryTree({ nodes, expandedSet, toggleExpand, selected, onPick, depth = 0 }) {
  if (!nodes || !nodes.length) return null;

  return (
    <div className={depth ? "pl-3 border-l border-black/10" : ""}>
      <div className="space-y-1">
        {nodes.map((n) => {
          const id = String(n.key || n.path || "");
          const hasChildren = Array.isArray(n.children) && n.children.length > 0;
          const open = expandedSet.has(id);
          const active = String(selected || "") === id;
          const rawLabel = String(n.label || n.name || "").trim();
          // If sheet does not provide a proper label (or label == key), humanize the key.
          const label = rawLabel && rawLabel !== id ? rawLabel : humanizeCategoryLabel(id);
          const indent = depth * 10;

          return (
            <div key={id}>
              <MenuRow
                active={active}
                onClick={() => onPick?.(id)}
                indentPx={indent}
                right={
                  hasChildren ? (
                    <button
                      type="button"
                      className={
                        "h-8 w-8 rounded-xl border border-black/10 grid place-items-center " +
                        (open ? "bg-black/5" : "hover:bg-black/5")
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(id);
                      }}
                      aria-label={open ? "Thu gọn" : "Mở rộng"}
                    >
                      <ArrowRight open={open} />
                    </button>
                  ) : null
                }
              >
                <span className="font-medium">{label}</span>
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

  // Per request: no mount/unmount animations. Drawer should appear/disappear instantly.

  // keep a set (stable) for expanded category nodes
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

  // (removed) animation timers

  // Auto-expand ancestors of the currently selected category so the highlight is visible.
  // This relies on the menu model (key -> { parent }). If not provided, we simply skip.
  useEffect(() => {
    if (!open) return;
    const sel = String(selectedCategory || "").trim();
    if (!sel) return;
    const byKey = menuByKey;
    if (!byKey || typeof byKey.get !== "function") return;

    const chain = [];
    let cur = byKey.get(sel);
    // Walk up until root.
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
      <div
        className={"absolute inset-0 bg-black/30"}
        onClick={onClose}
      />

      {/* Drawer */}
      <aside
        className={
          "absolute left-0 top-0 bottom-0 w-[360px] max-w-[90vw] bg-white rounded-r-3xl shadow-2xl overflow-y-auto " +
          "transform translate-x-0"
        }
      >
        <div className="sticky top-0 z-10 bg-white/85 backdrop-blur border-b border-black/5">
          <div className="px-4 py-3 flex items-center justify-between">
            <div className="text-lg font-semibold">Menu</div>
            <button
              type="button"
              onClick={onClose}
              className="h-9 w-9 rounded-xl border border-black/5 bg-white hover:bg-black/5 grid place-items-center"
              aria-label="Đóng"
            >
              <CloseIcon className="h-5 w-5 text-gray-700" />
            </button>
          </div>
        </div>

        <div className="p-3">
          <MenuRow active={!selectedCategory} onClick={onGoHome}>
            <span className="font-semibold text-pink-600">Trang chủ</span>
          </MenuRow>

          <div className="mt-2">
            <MenuRow
              active={false}
              onClick={() => setProductsOpen((v) => !v)}
              right={
                <div className="h-8 w-8 rounded-xl border border-black/5 bg-white grid place-items-center">
                  <ArrowRight open={productsOpen} />
                </div>
              }
            >
              <span className="font-semibold">Sản phẩm</span>
            </MenuRow>

            <div
              className={
                "grid " + (productsOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]")
              }
            >
              <div className="overflow-hidden">
                <div className="mt-2">
                  <CategoryTree
                    nodes={categories || []}
                    expandedSet={expandedSet}
                    toggleExpand={toggleExpand}
                    selected={selectedCategory}
                    onPick={(path) => onPickCategory?.(path)}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
