// src/lib/menuTree.js

// Build an n-level tree from menu items of shape:
// { key, label, parent, order }

export function buildMenuTree(items = []) {
  const map = new Map();
  const children = new Map();

  for (const it of items || []) {
    if (!it || !it.key) continue;
    map.set(it.key, {
      key: String(it.key),
      label: String(it.label || it.key),
      parent: String(it.parent || "").trim(),
      // `order` is optional; when missing we keep sheet row order via `idx`.
      order: it.order === null || typeof it.order === "undefined" ? null : Number(it.order),
      idx: Number(it.idx ?? 0) || 0,
      children: [],
    });
  }

  // prepare buckets
  for (const n of map.values()) {
    const p = n.parent || "";
    if (!children.has(p)) children.set(p, []);
    children.get(p).push(n);
  }

  // link children
  for (const n of map.values()) {
    const arr = children.get(n.key) || [];
    n.children = arr;
  }

  const sortRec = (nodes) => {
    nodes.sort((a, b) => {
      const ao = a.order;
      const bo = b.order;

      // If both have explicit order => use it.
      if (ao !== null && bo !== null && typeof ao !== "undefined" && typeof bo !== "undefined") {
        if (ao !== bo) return ao - bo;
      } else if (ao !== null && typeof ao !== "undefined") {
        // Ordered items come before unordered items.
        return -1;
      } else if (bo !== null && typeof bo !== "undefined") {
        return 1;
      }

      // Otherwise preserve the original sheet order.
      const ai = Number(a.idx ?? 0) || 0;
      const bi = Number(b.idx ?? 0) || 0;
      if (ai !== bi) return ai - bi;

      // Last resort: stable label compare.
      return String(a.label || "").localeCompare(String(b.label || ""), "vi", { sensitivity: "base" });
    });
    for (const n of nodes) sortRec(n.children || []);
  };

  const roots = children.get("") || [];
  sortRec(roots);
  return { roots, byKey: map };
}

// Precompute descendants set for each key so selecting a parent includes all descendants.
export function buildDescendantsIndex(roots = []) {
  const out = new Map();

  const dfs = (node) => {
    const set = new Set([node.key]);
    for (const ch of node.children || []) {
      const sub = dfs(ch);
      for (const k of sub) set.add(k);
    }
    out.set(node.key, set);
    return set;
  };

  for (const r of roots || []) dfs(r);
  return out;
}

export function findNodeByKey(roots = [], key = "") {
  const k = String(key || "");
  if (!k) return null;
  const stack = [...(roots || [])];
  while (stack.length) {
    const n = stack.pop();
    if (!n) continue;
    if (String(n.key) === k) return n;
    for (const ch of n.children || []) stack.push(ch);
  }
  return null;
}
