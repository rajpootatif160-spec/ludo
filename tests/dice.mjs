import * as E from '../src/engine.js';
const N = 6000;
const c = [0, 0, 0, 0, 0, 0, 0];
let streak = 1, maxStreak = 1, last = 0, streakVal = 0;
for (let i = 0; i < N; i++) {
  const v = E.rollDie();
  if (v < 1 || v > 6 || v !== Math.floor(v)) { console.log('FAIL non-face value', v); process.exit(1); }
  c[v]++;
  if (v === last) { streak++; if (streak > maxStreak) { maxStreak = streak; streakVal = v; } } else streak = 1;
  last = v;
}
const lo = 850, hi = 1150; // ~5σ for n=6000, p=1/6
let ok = true;
const counts = [1, 2, 3, 4, 5, 6].map((f) => { const n = c[f]; const pass = n >= lo && n <= hi; if (!pass) ok = false; return `${f}:${n}${pass ? '' : ' !!'}`; });
if (maxStreak > 12) ok = false;
console.log(`6000 rolls via rollDie (crypto rejection sampling)`);
console.log(`counts  ${counts.join('  ')}  (expect ~1000 each, accept ${lo}-${hi})`);
console.log(`longest same-value streak: ${maxStreak} (value ${streakVal}; fail if > 12)`);
console.log(ok ? 'PASS distribution and streak checks' : 'FAIL distribution or streak');
process.exit(ok ? 0 : 1);
