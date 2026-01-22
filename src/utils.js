// src/utils.js
// Backwards-compatible re-export for legacy imports.
// Keep this file tiny to avoid dragging unused code into the bundle.

export { LS, readLS, writeLS, removeLS } from "./lib/storage.js";
