// src/lib/tags.js

export function normalizeTags(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input.map(String).map((s) => s.trim()).filter(Boolean);
  if (typeof input === "string") {
    // Support: "a, b", "a\n b", "#a #b".
    return input
      .replace(/#/g, ",")
      .split(/[\n,]+/g)
      .map((s) => String(s).trim().replace(/^#+/g, ""))
      .filter(Boolean);
  }
  return [];
}
