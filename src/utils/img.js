// src/utils/img.js
// Backwards-compatible wrapper. Prefer importing from "../lib/images".

export { cdn, cdnCover, srcSetCover, prefetchImage } from "../lib/images.js";

export const firstImg = (p = {}) => {
  if (Array.isArray(p.images) && p.images.length) return p.images[0];
  if (typeof p.images === "string" && p.images) return p.images.split(/[\n,|]\s*/)[0].trim();
  return p.image || p.thumbnail || "";
};
