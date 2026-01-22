import { BUCKETS } from './src/lib/aspect.js';

// Re-implement the exact hash function currently in aspect.js
function stableHash(str = "") {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  const x = Math.sin(h) * 10000;
  return Math.floor((x - Math.floor(x)) * 1000);
}

const suffix = "__541884820";
const keys = [
  "Hong (1)", "Hong (2)", "Hong (3)", "Hong (4)", "Hong (5)",
  "Meme (1)", "Meme (2)", "Meme (3)"
].map(k => k + suffix);

console.log("Testing keys with suffix:", suffix);

keys.forEach(k => {
  const h = stableHash(k);
  const idx = Math.abs(h) % BUCKETS.length;
  console.log(k, "-> h:", h, "idx:", idx, "Bucket:", BUCKETS[idx]);
});
