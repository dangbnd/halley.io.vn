// src/components/Admin/shared/sheets.js
// Admin sheet operations go through a server-side proxy (/api/admin/gs)
// so credentials / write-capable endpoints are never exposed to the client.

async function call(action, payload = {}) {
  const res = await fetch("/api/admin/gs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload }),
    credentials: "include",
  });

  if (res.status === 401) {
    throw new Error("UNAUTHORIZED");
  }
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`GS proxy error ${res.status}${t ? `: ${t}` : ""}`);
  }
  return res.json();
}

// Simple API
export const listSheet = (sheet) => call("list", { sheet });
export const insertToSheet = (sheet, row) => call("insert", { sheet, row });
export const updateToSheet = (sheet, row) => call("update", { sheet, row });
export const deleteFromSheet = (sheet, id) => call("delete", { sheet, id });
