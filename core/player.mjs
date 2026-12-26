/* A big player who hides (the owner, 26.12.2026: "a hundred is bought up, and there is a new order, much and long"): the
   pieces are all of one size, in dollars or in coins, on one side only, for hours, wherever the price goes. The trades
   alone show it. He stands and is sold into, so his pieces come in the same moment with the pieces of others or one
   behind another; a robot that sells into the market itself comes alone.
   side 1: he buys. */
const HOUR = 3600000;
export class PlayerWatch {
  constructor(symbol, { on = () => {}, count = 40, least = 100, one = 5, among = 0.5, span = HOUR } = {}) { Object.assign(this, { symbol, on, count, least, one, among, span, pieces: new Map(), now: new Map(), last: [], at: 0, swept: 0, busy: new Set() }); }
  add(trades) {
    for (const x of trades) {
      const worth = x.price * x.size, side = x.side === "Sell" ? 1 : -1, before = this.last.filter((l) => x.time - l.time <= 5 && l.side === side);
      for (const l of before) if (l.time === x.time || l.keys.some((k) => k === "$" + Math.round(worth))) for (const o of l.marks) o.among = true;   // that one was not alone either
      const marks = [], keys = [];
      if (worth >= this.least) for (const key of ["$" + Math.round(worth), "#" + x.size]) {
        let l = this.pieces.get(key); if (!l) this.pieces.set(key, l = []);
        const o = { t: x.time, side, price: x.price, worth, among: before.some((q) => q.time === x.time || q.keys.includes(key)) }; l.push(o); if (l.length >= this.count) this.busy.add(key); marks.push(o); keys.push(key);
      }
      this.last.push({ time: x.time, side, marks, keys }); while (this.last.length && x.time - this.last[0].time > 5) this.last.shift();
    }
  }
  /** Once in a while: who is there now. A new one is said once and stays the same until he has been silent for an hour. */
  look(t) {
    if (t - this.at < 10000) return [...this.now.values()]; this.at = t;
    if (t - this.swept > this.span / 4) { this.swept = t; for (const [key, l] of this.pieces) if (l.at(-1).t < t - this.span && !this.now.has(key)) this.pieces.delete(key); }
    // Of the many thousands of sizes only those that have come often are looked at.
    for (const key of new Set([...this.busy, ...this.now.keys()])) {
      const l = this.pieces.get(key) || [];
      let i = 0; while (i < l.length && l[i].t < t - this.span) i += 1; if (i) l.splice(0, i);
      if (!l.length) { this.pieces.delete(key); this.busy.delete(key); if (this.now.has(key)) { const p = this.now.get(key); p.end = t; this.now.delete(key); this.on("end", p); } continue; }
      const old = this.now.get(key); if (!old && l.length < this.count) { this.busy.delete(key); continue; }
      const buys = l.filter((o) => o.side > 0), sells = l.filter((o) => o.side < 0), mine = buys.length > sells.length ? buys : sells, other = l.length - mine.length;
      if (!old) {
        if (mine.length < this.count || mine.length < this.one * other || mine.filter((o) => o.among).length < this.among * mine.length) continue;
        const sum = mine.reduce((a, o) => a + o.worth, 0); if ([...this.now.values()].some((p) => p.side === mine[0].side && Math.abs(p.piece - sum / mine.length) < 1)) continue;   // the same one, told in dollars and in coins
        const p = { id: `${this.symbol}-${t}-${key}`, symbol: this.symbol, t, side: mine[0].side, piece: sum / mine.length, key, n: mine.length, worth: sum, from: mine[0].t, seen: t, end: null }; this.now.set(key, p); this.on("new", p);
      } else for (const o of mine) if (o.t > old.seen && o.side === old.side) { old.n += 1; old.worth += o.worth; }
      if (old) old.seen = t;
    }
    return [...this.now.values()];
  }
}
