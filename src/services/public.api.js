// src/services/public.api.js

function apiBase() {
  const b = String(import.meta.env?.VITE_API_BASE || "/api").trim();
  return b.startsWith("/") ? b.replace(/\/+$/g, "") : `/${b.replace(/\/+$/g, "")}`;
}

async function fetchJson(url) {
  const r = await fetch(url, {
    method: "GET",
    credentials: "omit",
    // Let HTTP caching (s-maxage) work; do not force no-store.
    cache: "default",
    headers: { "Accept": "application/json" },
  });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json();
}

export async function fetchBootstrap({ limit = 240, mode = "thin" } = {}) {
  const url = `${apiBase()}/public/bootstrap?mode=${encodeURIComponent(mode)}&limit=${encodeURIComponent(String(limit))}`;
  return fetchJson(url);
}

export async function fetchProducts({ mode = "full" } = {}) {
  const url = `${apiBase()}/public/products?mode=${encodeURIComponent(mode)}`;
  return fetchJson(url);
}

export async function fetchMenu() {
  const url = `${apiBase()}/public/menu`;
  return fetchJson(url);
}

export async function fetchProduct(pid) {
  const url = `${apiBase()}/public/product?pid=${encodeURIComponent(String(pid || ""))}`;
  return fetchJson(url);
}

export function readBootstrapPromise() {
  try {
    const p = window.__HB_BOOTSTRAP_PROMISE;
    return p && typeof p.then === "function" ? p : null;
  } catch {
    return null;
  }
}
