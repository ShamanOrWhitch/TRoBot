/* The range after a blow (the owner, 02.01.2027: "сквизанет, мы хватаем… а дальше не торгует. Боковик должен сразу включаться после таких тем, 3 волны, хотя бы 2").
   The price is thrown by `hit` in an hour. When the end of the throw has stood an hour, the box is from that end to the highest place it has sprung back to. We stand `q` of the box inside its edges,
   always out of the end of the throw: bought at the bottom after a fall, sold at the top after a rise, three waves at the most, for a day. Both ways at once lose (docs/LAB.md, tools/after.mjs). */
export const AFTER = { hit: 0.06, calm: 4, q: 0.3, s: 0.7, hours: 24, waves: 3, min: 0.015 }, Q = 9e5;
/** All boxes of these quarters of an hour; i: the candle with which it is complete. */
export function boxes(ks, x = AFTER.hit, calm = AFTER.calm, whole = true) {
  const out = []; let last = -1e9;
  for (let i = 4; i < ks.length; i += 1) {
    if (i - last < 32) continue; const ref = ks[i - 4].c, down = 1 - ks[i].l / ref, up = ks[i].h / ref - 1, way = down >= x ? 1 : up >= x ? -1 : 0; if (!way) continue;
    let e = i, far = way > 0 ? ks[i].l : ks[i].h, j = i + 1, still = false; for (; j < Math.min(ks.length, i + 96); j += 1) { const p = way > 0 ? ks[j].l : ks[j].h; if ((far - p) * way > 0) { far = p; e = j; } else if (j - e >= calm) { still = true; break; } }
    if (!still && (j >= ks.length || !whole)) break;
    let near = far; for (let k = e; k <= j && k < ks.length; k += 1) { const p = way > 0 ? ks[k].h : ks[k].l; if ((p - near) * way > 0 && k !== i) near = p; } last = j; if (j < ks.length) out.push({ i: j, way, lo: Math.min(far, near), hi: Math.max(far, near), t: ks[j].t });
  }
  return out;
}
/** The box that is alive at the candle i, or null. */
export function afterAt(C, i, hit = AFTER.hit) {
  const l = C.slice(Math.max(0, i - 260), i + 1), b = boxes(l, hit).at(-1); if (!b) return null; const H = b.hi - b.lo, now = C[i].t + Q; if (H / b.lo < AFTER.min || now - b.t > AFTER.hours * 36e5) return null;
  return { t: b.t, way: b.way, lo: b.lo, hi: b.hi, in: b.way > 0 ? b.lo + H * AFTER.q : b.hi - H * AFTER.q, goal: b.way > 0 ? b.hi - H * AFTER.q : b.lo + H * AFTER.q, stop: b.way > 0 ? b.lo - H * AFTER.s : b.hi + H * AFTER.s, till: b.t + AFTER.hours * 36e5 };
}
