/* Three charts, one under another (the owner, 31.12.2026: "on the day chart I see we come to some levels, I go to the 4 hours, nearer there, and then to the 15 minutes, and there are
   the final points of entry"). The day gives the prices where the market has turned, and the side; a candle of 4 hours pricks such a level and closes back; then a limit waits on the way back
   to the level, and the 15 minutes fill it. The stop is behind the wick, the goal is three times as far. Measured on 22 coins (docs/LAB.md): 2022 to mid 2025 it earned, after that it did not.
   touch: how many times the level has turned the price; deep: which part of the way back the limit waits at; pad: the stop behind the wick, in the reach of 4 hours. */
const Q = 9e5, F = 16 * Q, DAY = 864e5;
export const THREE = { touch: 3, deep: 0.6, pad: 0.5, goal: 3, wait: 48, hours: 168, near: 0.35, back: 180, share: 5 };
const reach = (b, n = 14) => { let e = b[0].h - b[0].l; b.forEach((k, i) => { const p = i ? b[i - 1].c : k.o; e += (Math.max(k.h, p) - Math.min(k.l, p) - e) * 2 / (n + 1); }); return e; }, known = new WeakMap();
/** The levels of the finished days: a high or a low that three days on each side have not passed; near ones are one level. */
export function levelsOfDays(days) {
  if (known.has(days)) return known.get(days); const D = days.slice(-THREE.back - 3), out = [], a = D.length > 20 ? reach(D) : 0; let mean = 0; if (a) { const L = days.slice(-200); mean = L[0].c; for (const k of L) mean += (k.c - mean) * 2 / 33; }
  if (a) for (let i = 3; i < D.length - 3; i++) for (const p of [D[i].h, D[i].l]) { const w = D.slice(i - 3, i + 4); if (!(p === D[i].h ? w.every((k) => k.h <= p) : w.every((k) => k.l >= p))) continue; const g = out.find((z) => Math.abs(z.p - p) < a * THREE.near); if (g) { g.p = (g.p * g.n + p) / (g.n + 1); g.n += 1; } else out.push({ p, n: 1 }); }
  const x = { levels: out, mean }; known.set(days, x); return x;
}
/** One closed candle of 4 hours, that ends with the quarter of an hour number j: did it prick a level and close back? */
function chance(C, j, days) {
  const bar = (e) => { let h = 0, l = Infinity; for (let q = e - 15; q <= e; q++) { h = Math.max(h, C[q].h); l = Math.min(l, C[q].l); } return { o: C[e - 15].o, h, l, c: C[e].c }; }, k = bar(j), up = Math.min(k.o, k.c) - k.l, down = k.h - Math.max(k.o, k.c); if (Math.max(up, down) < (k.h - k.l) * 0.4) return null;
  const b = []; for (let e = j - 16 * 20; e <= j; e += 16) b.push(bar(e)); const a = reach(b); if (k.h - k.l < a * 0.7) return null;
  const end = C[j].t + Q, { levels, mean } = levelsOfDays(days.at(-1).t + DAY > end ? days.filter((d) => d.t + DAY <= end) : days), side = k.c > mean ? 1 : -1, tip = side > 0 ? k.l : k.h; if ((side > 0 ? up : down) < (k.h - k.l) * 0.4) return null;
  const l = levels.filter((z) => (side > 0 ? tip <= z.p + a * 0.15 && tip >= z.p - a * 1.2 && k.c > z.p : tip >= z.p - a * 0.15 && tip <= z.p + a * 1.2 && k.c < z.p)).sort((p, q) => q.n - p.n)[0]; if (!l || l.n < THREE.touch) return null;
  const price = tip + (k.c - tip) * THREE.deep, stop = tip - side * a * THREE.pad, risk = (price - stop) * side; if (!(risk > price * 0.004) || risk > price * 0.10) return null;
  return { t: C[j].t, side, price, stop, goal: price + side * risk * THREE.goal, level: l.p, times: l.n, c: k.c, risk };
}
const seen = new WeakMap();
/** The youngest chance that is still alive. C: finished candles of 15 minutes, i: the last of them; days: finished days. */
export function threeAt(C, i, days) {
  if (!C[i] || !(days?.length > 40)) return null; let j = i - ((C[i].t + Q) % F) / Q, memo = seen.get(C); if (!memo) seen.set(C, memo = new Map());
  for (let back = 0; back < 3; back++, j -= 16) {
    if (j < 336 || i - j >= THREE.wait) return null; if (!memo.has(j)) { if (memo.size > 40) memo.clear(); memo.set(j, chance(C, j, days)); } const x = memo.get(j); if (!x) continue;
    // It has run away without us, or gone through the stop: this chance is over.
    let gone = false; for (let q = j + 1; q <= i; q++) if ((C[q].c - x.c) * x.side > x.risk * 1.5 || (x.side > 0 ? C[q].l <= x.stop : C[q].h >= x.stop)) { gone = true; break; } if (!gone) return x;
  }
  return null;
}
