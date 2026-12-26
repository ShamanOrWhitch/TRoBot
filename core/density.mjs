/* The owner's strategy of 07.04.2023: look for a number in the order book that is many times bigger than the small ones,
   on both sides, and stand 1-3 steps before it. The next big number gets a bigger order. */
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

// levels: [[price, size]], best first. from, to: the prices the bot may work between.
export function walls(levels, { factor = 15, from = 0, to = Infinity } = {}) {
  const inside = levels.filter(([p]) => p >= from && p <= to), small = median(inside.map((l) => l[1]));
  return small > 0 ? inside.filter((l) => l[1] >= small * factor).map(([price, size]) => ({ price, size, times: size / small })) : [];
}

// A wall that has just been put up may be a bluff: it counts after it has stood for `hold` milliseconds.
export class WallWatch {
  constructor(hold = 8000) { this.hold = hold; this.seen = new Map(); }
  update(side, list, now) {
    const live = new Set(list.map((w) => side + w.price));
    for (const key of this.seen.keys()) if (key.startsWith(side) && !live.has(key)) this.seen.delete(key);
    return list.map((w) => { const key = side + w.price; if (!this.seen.has(key)) this.seen.set(key, now); return { ...w, age: now - this.seen.get(key) }; });
  }
  proven(list) { return list.filter((w) => w.iceberg || w.age >= this.hold); }
}

/* An iceberg shows a small order and refills it: more has been traded into one price than was ever shown there, and the
   price still stands. bid: somebody big buys. What stood there before the first trade counts as shown: a big order that
   has been eaten nearly to its end is no iceberg. */
export class IcebergWatch {
  constructor({ times = 3, worth = 5000, life = 300000 } = {}) { Object.assign(this, { times, worth, life }); this.levels = new Map(); this.done = new Set(); this.from = 0; }
  // peak: { b, a }, what stood at the traded prices at most between two looks, when that is known.
  update(book, trades, now, peak) {
    if (!this.from) this.from = now;
    const shown = new Map([...book.b.map(([p, s]) => ["b" + p, s]), ...book.a.map(([p, s]) => ["a" + p, s])]);
    for (const t of trades) {
      // What was traded before the watch began had an unknown order standing there.
      if (t.time < this.from || this.done.has(t.id)) continue;
      this.done.add(t.id);
      const key = (t.side === "Sell" ? "b" : "a") + t.price, L = this.levels.get(key) || { eaten: 0, most: this.prior?.get(key) || 0, at: now, hits: 0, look: 0 };
      if (L.look !== now) { L.look = now; L.hits += 1; }
      L.eaten += t.size; L.at = now; this.levels.set(key, L);
    }
    if (this.done.size > 20000) this.done = new Set([...this.done].slice(-5000));
    for (const side of ["b", "a"]) for (const [p, s] of peak?.[side] || []) { const L = this.levels.get(side + p); if (L) L.most = Math.max(L.most, s); }
    this.prior = shown; const out = { b: [], a: [] };
    for (const [key, L] of this.levels) {
      const there = shown.get(key);
      if (there) L.most = Math.max(L.most, there);
      const price = Number(key.slice(1));
      if (now - L.at > this.life) this.levels.delete(key);
      else if (there && L.most && L.eaten >= L.most * this.times && L.eaten * price >= this.worth) out[key[0]].push({ price, size: L.eaten, times: L.eaten / L.most, hits: L.hits, iceberg: true, age: 0 });
    }
    return out;
  }
}

/* How the money is laid on the levels. "owner": 80 gives 8, 12, 16, 20 and 24 stay in reserve; when the exchange wants
   more than 8 for the first order, all grow and there are three of them, or fewer, so that the reserve stays.
   "double": 10, 20, 40, 80, and the rest goes to the last one when it is at least as big as the one before. */
export function ladder(funds, { min = 5, kind = "owner", steps = 4 } = {}) {
  if (!(funds > 0)) return [];
  if (kind === "double") {
    const out = []; let next = Math.max(min, funds / 15), left = funds;
    while (out.length < steps && left >= next) { out.push(next); left -= next; next *= 2; }
    if (out.length && out.length < steps && left >= out.at(-1)) out.push(left);
    return out;
  }
  const first = Math.max(min, funds * 0.1);
  for (let n = steps; n > 0; n -= 1) { const out = Array.from({ length: n }, (_, i) => first * (1 + i / 2)); if (out.reduce((a, x) => a + x, 0) <= funds * 0.7 + 1e-9) return out; }
  return [];
}

// Prices for the orders: `before` ticks before each wall (negative: behind it), walls no closer than `gap` to each other.
export function stands(list, side, { tick, before = 2, gap = 0.0015, count = 4 }) {
  const out = [];
  for (const w of [...list].sort((a, b) => side > 0 ? b.price - a.price : a.price - b.price)) {
    if (out.length >= count) break;
    if (out.length && Math.abs(out.at(-1).wall.price - w.price) / w.price < gap) continue;
    out.push({ price: roundTo(w.price + side * before * tick, tick), wall: w });
  }
  return out;
}
export function roundTo(x, step, how = Math.round) { const places = Math.max(0, -Math.floor(Math.log10(step) + 1e-9)); return Number((how(x / step + (how === Math.floor ? 1e-9 : how === Math.ceil ? -1e-9 : 0)) * step).toFixed(places)); }
