const BUCKETS = [0.7, 0.8, 0.94, 0.76, 0.85, 0.65, 0.9];
function stableHash(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

const names = [
  "Nam (1)", "Nam (2)", "Nam (3)", "Nam (4)", "Nam (5)", 
  "Nam (6)", "Nam (7)", "Nam (8)", "Nam (9)", "Nam (10)",
  "3D (1)", "3D (2)", "3D (3)", "3D (4)", "3D (5)"
];

names.forEach(n => {
  const h = stableHash(n);
  const idx = h % BUCKETS.length;
  console.log(n, "-> hash:", h, "idx:", idx, "bucket:", BUCKETS[idx]);
});
