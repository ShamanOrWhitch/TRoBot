import { walls } from "./density.mjs";
import { LATER } from "./ice.mjs";
/* The eye for walls: orders many times bigger than the small ones. It follows every wall that has stood `hold` seconds to
   its end and answers what the bot lives by: did the price come to it, was it taken away before that, and what did an order
   `before` ticks before it earn. For comparison an order is thought up at the same moment and the same distance on the
   other side, where there may be no wall: what a wall is worth is the difference between the two.
   after[m]: the move from the order's price to the middle of the book, the way of the order, a share of the price. */
const MINUTE = 60000, HOUR = 60 * MINUTE;
function later(o, t, mid) {
  if (!o.broken && (mid - o.wall) * o.side < 0) o.broken = t;
  for (const m of LATER) if (!(m in o.after) && t >= o.filled + m * MINUTE) o.after[m] = t - o.filled - m * MINUTE < 30000 ? o.side * (mid / o.price - 1) : null;
  return !LATER.every((m) => m in o.after);
}
// keep: the order stays when the wall is taken away.
export class WallEye {
  constructor(symbol, { on = () => {}, factor = 15, hold = 8, reach = 0.01, before = 2, tick, near = 5, keep = false } = {}) { Object.assign(this, { symbol, on, factor, hold, reach, before, tick, near, keep, stood: new Map(), past: new Map(), orders: [], filled: [] }); }
  second(t, book, seen) {
    const bid = book.b[0]?.[0], ask = book.a[0]?.[0]; if (!bid || !ask) return;
    const mid = (bid + ask) / 2, now = new Map(), span = { factor: this.factor, from: mid * (1 - this.reach), to: mid * (1 + this.reach) };
    for (const side of ["b", "a"]) for (const w of seen ? seen[side].filter((x) => x.times >= this.factor) : walls(book[side], span)) now.set(side + w.price, w);
    // A buying order is filled for certain when the best bid has gone below it.
    this.orders = this.orders.filter((o) => {
      // Taken away: less than half of it is left. A price that has only gone far from it is not that.
      const wall = !this.keep && !o.mirror && !now.has(o.key) && (book[o.side > 0 ? "b" : "a"].find((l) => l[0] === o.wall)?.[1] || 0) < o.size / 2, hit = o.side > 0 ? bid < o.price - this.tick / 2 : ask > o.price + this.tick / 2;
      if (hit) { o.filled = t; o.after = {}; this.filled.push(o); this.on("filled", o); return false; }
      if (wall) { o.pulled = t; this.on("pulled", o); return false; }
      if (t - o.t > HOUR) { this.on("old", o); return false; }
      return true;
    });
    this.filled = this.filled.filter((o) => later(o, t, mid));
    for (const key of this.stood.keys()) if (!now.has(key)) this.stood.delete(key);
    for (const [key, w] of now) {
      if (!this.stood.has(key)) this.stood.set(key, t);
      if (t - this.stood.get(key) < this.hold * 1000 || t - (this.past.get(key) ?? -Infinity) < HOUR / 2) continue;
      const side = key[0] === "b" ? 1 : -1, price = w.price + side * this.before * this.tick, away = (mid - price) * side;
      if (away < this.near * this.tick) continue;   // the price is at it already: there was no time to put an order
      this.past.set(key, t); const e = { symbol: this.symbol, t, key, side, wall: w.price, price, times: w.times, size: w.size, worth: w.size * w.price, away: away / mid, broken: 0 };
      this.orders.push(e, { ...e, mirror: true, side: -side, price: mid + side * away, wall: mid + side * (away + this.before * this.tick) }); this.on("new", e); this.on("new", this.orders.at(-1));
    }
    for (const [key, at] of this.past) if (t - at >= HOUR / 2) this.past.delete(key);
  }
}
/* An order that rides with the wall (the owner, 26.12.2026: "take the limit away and put it again, quickly"): each second it
   stands `before` ticks before the nearest wall of its side. It is filled when the price has jumped below it sooner than it
   could ride away. The mirror rides at the same distance on the other side. After a fill that side rests five minutes. */
export class WallFollow {
  constructor(symbol, { on = () => {}, factor = 15, before = 2, tick, rest = 5 } = {}) { Object.assign(this, { symbol, on, factor, before, tick, rest, orders: new Map(), quiet: new Map(), filled: [] }); }
  second(t, book, seen) {
    const bid = book.b[0]?.[0], ask = book.a[0]?.[0]; if (!bid || !ask) return; const mid = (bid + ask) / 2;
    for (const [key, o] of this.orders) if (o.side > 0 ? bid < o.price - this.tick / 2 : ask > o.price + this.tick / 2) { Object.assign(o, { t, filled: t, broken: 0, after: {} }); this.filled.push(o); this.orders.delete(key); this.quiet.set(key, t + this.rest * MINUTE); this.on("filled", o); }
    for (const k of ["b", "a"]) {
      const side = k === "b" ? 1 : -1, w = seen[k].find((x) => x.times >= this.factor && (mid - x.price) * side > (this.before + 1) * this.tick);
      if (!w) { this.orders.delete(k); this.orders.delete("m" + k); continue; }
      const price = w.price + side * this.before * this.tick, away = (mid - price) * side;
      if (!(this.quiet.get(k) > t)) this.orders.set(k, { symbol: this.symbol, side, price, wall: w.price });
      if (!(this.quiet.get("m" + k) > t)) this.orders.set("m" + k, { symbol: this.symbol, side: -side, price: mid + side * away, wall: mid + side * (away + this.before * this.tick), mirror: true });
    }
    this.filled = this.filled.filter((o) => later(o, t, mid));
  }
}
/* Levels made of walls: a wall comes and goes, but the prices where walls stood longest in the last hours are remembered. */
export class WallHeat {
  constructor({ tick, half = 2, factor = 15, least = 300, reach = 0.01 } = {}) { Object.assign(this, { tick, half: half * HOUR, factor, least, reach, heat: new Map(), top: { b: [], a: [] }, next: 0 }); }
  second(t, book, seen) {
    this.from ??= t; const w = 2 ** ((t - this.from) / this.half), n = (p) => Math.round(p / this.tick);
    for (const k of ["b", "a"]) for (const x of seen[k]) if (x.times >= this.factor) this.heat.set(n(x.price), (this.heat.get(n(x.price)) || 0) + w);
    if (t < this.next) return this.top; this.next = t + 10000;
    const mid = n((book.b[0][0] + book.a[0][0]) / 2), far = mid * this.reach, all = [];
    for (const [p, h] of this.heat) { if (h / w < 1) { this.heat.delete(p); continue; } if (Math.abs(p - mid) < far) { const sum = [-1, 0, 1].reduce((a, i) => a + (this.heat.get(p + i) || 0), 0) / w; if (sum >= this.least) all.push([p, sum]); } }
    all.sort((x, y) => y[1] - x[1]); this.top = { b: [], a: [] };
    for (const [p, sum] of all) { const l = this.top[p < mid ? "b" : "a"]; if (l.length < 3 && l.every((x) => Math.abs(n(x.price) - p) > 5)) l.push({ price: Number((p * this.tick).toPrecision(10)), size: sum, times: 1e9 }); }
    return this.top;
  }
}
