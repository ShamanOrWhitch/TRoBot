/* The owner's iceberg (26.12.2026): a small order stands at a price, it is bought up, and at once a new one is there, again
   and again, long and much. How big it is nobody sees. In the book it stands in one heap with the orders of others, so it is
   known not by its size but by this: the price is hit, and in a moment as much stands there as before.
   It is given every change of the book, ten a second, and the trades up to that change. */
export class RefillWatch {
  constructor({ back = 0.8, wait = 3, life = 300000 } = {}) { Object.assign(this, { back, wait, life }); this.clear(); }
  clear() { this.sizes = { b: new Map(), a: new Map() }; this.levels = new Map(); }
  piece(t, piece, trades, whole) {
    if (whole) this.clear();
    const hits = new Map();
    for (const x of trades) { const key = (x.side === "Sell" ? "b" : "a") + x.price, h = hits.get(key) || { size: 0, prints: [] }; h.size += x.size; h.prints.push(x.size); hits.set(key, h); }
    for (const [key, h] of hits) {
      const stood = this.sizes[key[0]].get(Number(key.slice(1))); if (!stood) continue;   // it was not there a moment ago: nothing can be said
      let L = this.levels.get(key); if (!L) this.levels.set(key, L = { from: t, back: 0, gone: 0, sum: 0, lost: 0, most: 0, open: [], same: new Map() });
      L.at = t; L.most = Math.max(L.most, stood); L.open.push({ need: stood - (1 - this.back) * h.size, size: h.size, left: this.wait });
      for (const s of h.prints) L.same.set(s, (L.same.get(s) || 0) + 1);
    }
    for (const side of ["b", "a"]) for (const [p, s] of piece[side] || []) { const n = Number(s); if (n) this.sizes[side].set(Number(p), n); else this.sizes[side].delete(Number(p)); }
    for (const [key, L] of this.levels) {
      const now = this.sizes[key[0]].get(Number(key.slice(1))) || 0;
      if (L.open.length) L.open = L.open.filter((o) => { if (now && now >= o.need) { L.back += 1; L.sum += o.size; return false; } if (!now || --o.left <= 0) { L.gone += 1; L.lost += o.size; return false; } return true; });
      if (!now || t - L.at > this.life) this.levels.delete(key);   // eaten to the end, or nobody comes any more
    }
  }
  /** Those that count: stood a minute, most of what was eaten came back. */
  icebergs(t, stood = 60000) { const f = this.found(t), good = (l) => l.filter((x) => x.stood >= stood); return { b: good(f.b), a: good(f.a) }; }
  /** What stands now: hits: how many times it came back, times: how often of all the strokes, by money; size: what it has eaten.
      chunk: the same piece again and again, { size, n }. */
  found(t) {
    const out = { b: [], a: [] };
    for (const [key, L] of this.levels) {
      let size = 0, n = 0; for (const [s, c] of L.same) if (c * s > n * size) { size = s; n = c; }
      out[key[0]].push({ price: Number(key.slice(1)), size: L.sum + L.lost, times: L.sum / (L.sum + L.lost || 1), hits: L.back, strokes: L.back + L.gone, stood: t - L.from, shown: L.most, chunk: { size, n } });
    }
    return out;
  }
}

/* On the live line a trade may come a little later than the change of the book it has made, so both wait half a second and
   are put in the order of the exchange's own clock. */
export class LiveRefill {
  constructor({ late = 500, ...watch } = {}) { this.late = late; this.watch = new RefillWatch(watch); this.clear(); }
  clear() { this.pieces = []; this.trades = []; this.last = 0; this.watch.clear(); }
  piece(t, piece, whole) { if (whole) this.clear(); this.pieces.push([t, piece, whole]); this.last = Math.max(this.last, t); }
  trade(list) { this.trades.push(...list); }
  /** Everything old enough goes to the watch; then what is found. */
  look() {
    let n = 0; const upTo = this.last - this.late; this.trades.sort((a, b) => a.time - b.time); let k = 0;
    while (n < this.pieces.length && this.pieces[n][0] <= upTo) { const [t, piece, whole] = this.pieces[n++], from = k; while (k < this.trades.length && this.trades[k].time <= t) k += 1; this.watch.piece(t, piece, whole ? [] : this.trades.slice(from, k), whole); }
    this.pieces.splice(0, n); this.trades.splice(0, k); return this.watch.icebergs(upTo);
  }
}
