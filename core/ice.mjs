import { IcebergWatch } from "./density.mjs";
/* The eye for icebergs. It is given the market second by second, live or from the tape, and remembers of every iceberg
   when it was noticed, how much it has eaten, whether it was broken, and where the price was 1, 5, 15 and 60 minutes
   later. Big is measured by the coin itself: `part` of what is usually traded in a minute, and it must have stood `hits`
   seconds with trades in them. side 1: somebody big buys; after[m]: how far the price went the way of the iceberg, a share of the price. */
export const LATER = [1, 5, 15, 60];
const MINUTE = 60000, AGAIN = 30 * MINUTE;
export class IceEye {
  constructor(symbol, { on = () => {}, part = 0.25, hits = 5, warm = 5, times = 2, kind, ...watch } = {}) { Object.assign(this, { symbol, on, part, hits, warm, kind, minutes: [], watch: new IcebergWatch({ times, ...watch }), open: new Map(), past: new Map(), waiting: [] }); }
  /** Dollars traded in a usual minute: the mean of the last half an hour. */
  usual(t, trades) {
    const n = Math.floor(t / MINUTE), l = this.minutes; if (l.at(-1)?.n !== n) { l.push({ n, sum: 0 }); if (l.length > 31) l.shift(); }
    for (const x of trades) l.at(-1).sum += x.price * x.size;
    return l.length > this.warm ? l.slice(0, -1).reduce((a, x) => a + x.sum, 0) / (l.length - 1) : null;
  }
  // seen: what a watch shared by several eyes has found; each takes from it what is big enough for itself.
  second(t, book, trades, peak, seen) {
    if (!book.b.length || !book.a.length) return;
    const mid = (book.b[0][0] + book.a[0][0]) / 2, now = seen ? { b: seen.b.filter((x) => x.times >= this.watch.times), a: seen.a.filter((x) => x.times >= this.watch.times) } : this.watch.update(book, trades, t, peak), usual = this.usual(t, trades), live = new Set();
    for (const side of ["b", "a"]) for (const x of now[side]) {
      const key = side + x.price; live.add(key); let e = this.open.get(key);
      if (!e) {
        if (this.warm && usual === null || x.hits < this.hits || x.size * x.price < this.part * (usual || 0)) continue;
        if (t - (this.past.get(key) ?? -Infinity) < AGAIN) continue;   // the same one, seen a second time
        e = { id: `${this.symbol}-${t}-${key}${this.kind || ""}`, ...(this.kind ? { kind: this.kind } : {}), symbol: this.symbol, t, side: side === "b" ? 1 : -1, price: x.price, mid, worth: x.size * x.price, times: x.times, end: null, broken: false, after: {} };
        this.open.set(key, e); this.waiting.push(e); this.on("new", e);
      }
      e.hits = x.hits; e.worth = x.size * x.price; e.times = Math.max(e.times, x.times);
    }
    for (const [key, e] of this.open) if (!live.has(key)) { e.end = t; e.broken = (mid - e.price) * e.side < 0; this.open.delete(key); this.past.set(key, t); this.on("end", e); }
    for (const [key, at] of this.past) if (t - at >= AGAIN) this.past.delete(key);
    this.waiting = this.waiting.filter((e) => {
      // A hole in the tape: the price of that minute is not known, so nothing is said about it.
      for (const m of LATER) if (!(m in e.after) && t >= e.t + m * MINUTE) e.after[m] = t - e.t - m * MINUTE < 30000 ? e.side * (mid / e.mid - 1) : null;
      const done = LATER.every((m) => m in e.after); if (done) this.on("done", e); return !done;
    });
  }
}
/** The mean move after `m` minutes in per cent and its t: the mean against its own error. One hour of one coin is one
    case, for they come in flocks. Below 2 it may be luck. */
export function byHour(list, m) {
  const hours = new Map(); for (const e of list) if (Number.isFinite(e.after[m])) { const h = e.symbol + Math.floor(e.t / 36e5); if (!hours.has(h)) hours.set(h, []); hours.get(h).push(e.after[m] * 100); }
  const xs = [...hours.values()].map((l) => l.reduce((a, x) => a + x, 0) / l.length), n = xs.length; if (n < 3) return { n, mean: null, t: null };
  const mean = xs.reduce((a, x) => a + x, 0) / n, sd = Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1)); return { n, mean, t: mean / (sd / Math.sqrt(n) || 1) };
}
/** How often the price went the way of the icebergs after `m` minutes, and how far on the average. */
export function score(list, m) {
  const xs = list.map((e) => e.after[m]).filter(Number.isFinite);
  return { minutes: m, n: xs.length, up: xs.filter((x) => x > 0).length, down: xs.filter((x) => x < 0).length, mean: xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0 };
}
