import { adjustAspectRatio, BUCKETS } from './src/lib/aspect.js';

const keys = [
  "Nam (1)", "Nam (2)", "Nam (3)", "Nam (4)", "Nam (5)", 
  "New (6)", "New (7)", "New (8)", "New (9)", "New (10)",
  "NoNumber", "AnotherNoNumber"
];

keys.forEach(k => {
  const r = adjustAspectRatio(1.0, k);
  const idx = BUCKETS.indexOf(r);
  console.log(k, "-> bucket idx:", idx, "value:", r);
});
