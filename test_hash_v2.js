const BUCKETS = [0.72, 0.62, 0.85, 1.0, 0.68, 0.92, 0.78];
function stableHash(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

const keys = [
  "3D:1", "3D:2", "3D:3", "3D:4", "3D:5", 
  "3D:6", "3D:7", "3D:8", "3D:9", "3D:10",
  "Nam:1", "Nam:2", "Nam:3", "Nam:4", "Nam:5"
];

keys.forEach(n => {
  const h = stableHash(n);
  const idx = h % BUCKETS.length;
  console.log(n, "-> idx:", idx, "bucket:", BUCKETS[idx]);
});
