import { roundTo } from "./density.mjs";
/* A broker with play money. It is stricter than the exchange: a limit order is filled only when the price has gone through
   it, because nobody knows our place in the queue. Position: qty > 0 long, < 0 short; last - the price of the last entry,
   atr - the reach of a candle when it was opened, best - the best price since. */
export const FEES = { maker: 0.0002, taker: 0.00055, slip: 0.0005 };
export class PaperBroker {
  constructor(funds = 80, saved) { Object.assign(this, { funds, cash: 0, qty: 0, avg: 0, last: 0, atr: 0, calm: 0, best: 0, price: 0, fees: 0, paid: 0, tag: null, orders: [], fills: [], next: 1, keep: 500 }, saved); }
  get paper() { return true; }   // the real exchange opens at the market, its stop goes with the order
  place(o) { const order = { id: this.next++, type: "limit", reduce: false, ...o }; this.orders.push(order); return order; }
  cancel(filter = () => true) { const gone = this.orders.filter(filter); if (gone.length) this.orders = this.orders.filter((o) => !gone.includes(o)); return gone.length; }
  equity(price = this.price) { return this.funds + this.cash + this.qty * (price - this.avg); }
  // calm: the smallest reach of a candle since the entry. A stop measured by the storm of the first day stays too far for ever.
  watch(price, atr) { if (!this.qty) { this.calm = 0; return; } if (!this.atr) this.atr = atr; if (atr) this.calm = Math.min(this.calm || this.atr || atr, atr); this.best = this.best ? (this.qty > 0 ? Math.max(this.best, price) : Math.min(this.best, price)) : price; }
  /* How far the price may go against a position of this worth, before the loss limit of the owner is reached. With leverage
     it always lies before the place where the exchange would take the position away. */
  far(maxLoss, worth) { return Math.max(0.005, Math.min(maxLoss, (this.funds * maxLoss + this.cash) / worth, (this.funds + this.cash) / worth - 0.015)); }
  last_resort(maxLoss, tick) { return roundTo(this.avg * (1 - Math.sign(this.qty) * this.far(maxLoss, Math.abs(this.qty) * this.avg)), tick); }
  // The stop that lies at the exchange with every position; here it is only a price.
  guard(at, low, high, now) {
    if (this.qty && this.iso) {
      // An isolated deal: the exchange takes it away a little before its own money is over, and all of that money is gone.
      // What was paid for holding was paid out of the stake, so the end is nearer.
      const up = this.qty > 0, own = 1 / this.iso.lever - (this.iso.paid || 0) / (Math.abs(this.qty) * this.avg), p = this.avg * (1 - Math.sign(this.qty) * Math.max(0.0005, own - 0.005)); if (up ? low > p : high < p) return false;
      this.fill({ side: up ? "Sell" : "Buy", reduce: true, role: "ЛИКВИД", type: "market" }, this.avg * (1 - Math.sign(this.qty) * Math.max(0, own)), Math.abs(this.qty), false, now); this.cancel((x) => x.reduce); return true;
    }
    if (!this.qty || !this.limit) return false;
    const p = this.last_resort(this.limit, 1e-9), up = this.qty > 0; if (up ? low > p : high < p) return false;
    const o = { side: up ? "Sell" : "Buy", reduce: true, role: "СТОП", type: "market" }; this.fill(o, (up ? Math.min(p, at) : Math.max(p, at)) * (up ? 1 - FEES.slip : 1 + FEES.slip), Math.abs(this.qty), true, now); this.cancel((x) => x.reduce); return true;
  }
  // Every 8 hours the side with more money in it pays the other one.
  funding(rate, price) { const x = this.qty * price * rate; this.cash -= x; this.paid += x; if (this.iso && this.qty) this.iso.paid = (this.iso.paid || 0) + x; }
  fill(o, price, qty, taker, now) {
    const sign = o.side === "Buy" ? 1 : -1;
    if (o.reduce) qty = Math.min(qty, this.qty * sign < 0 ? Math.abs(this.qty) : 0);
    if (!(qty > 0)) return;
    const fee = price * qty * ((taker ? FEES.taker : FEES.maker) + (this.toll || 0)), close = this.qty * sign < 0 ? Math.min(qty, Math.abs(this.qty)) : 0;
    const profit = close * (price - this.avg) * -sign;
    this.cash += profit - fee; this.fees += fee;
    const open = qty - close, before = Math.abs(this.qty) - close;
    if (open > 0) { if (!before) { this.atr = 0; this.calm = 0; this.best = 0; this.since = now; this.aim = o.aim || null; } this.avg = (before * this.avg + open * price) / (before + open); if (!(before && o.hand)) this.tag = o.tag || null; this.last = price; }
    this.qty = Number((this.qty + sign * qty).toFixed(9));
    if (!this.qty) { this.avg = this.last = this.atr = this.best = 0; this.tag = null; this.aim = null; }
    if (o.level !== undefined) this.level = o.level;
    this.fills.push({ time: now, side: o.side, price, qty, fee, profit: close ? profit : null, role: o.role, type: o.type });
    if (this.fills.length > this.keep) this.fills.shift();
  }
  // A market order eats the book level by level.
  market(o, book, now) {
    let left = o.qty, paid = 0;
    for (const [p, s] of o.side === "Buy" ? book.a : book.b) { const x = Math.min(left, s); paid += x * p; left -= x; if (left <= 1e-12) break; }
    const got = o.qty - left;
    if (got > 0) this.fill(o, paid / got, got, true, now);
  }
  onMarket(book, trades, now) {
    if (!book.a.length || !book.b.length) return;
    const ask = book.a[0][0], bid = book.b[0][0], low = trades.reduce((x, t) => Math.min(x, t.price), ask), high = trades.reduce((x, t) => Math.max(x, t.price), bid);
    this.price = (ask + bid) / 2; this.guard(this.price, this.price, this.price, now);
    for (const o of [...this.orders]) {
      if (!this.orders.includes(o)) continue;
      const buy = o.side === "Buy";
      let done = false;
      if (o.type === "market") { this.market(o, book, now); done = true; }
      else if (o.type === "conditional") { if (o.above ? high >= o.price : low <= o.price) { this.market(o, book, now); done = true; } }
      // New and already through the market: it is taken at the market price, not at its own.
      else if (!o.old && (buy ? ask <= o.price : bid >= o.price)) { this.fill(o, buy ? ask : bid, o.qty, true, now); done = true; }
      else if (buy ? ask <= o.price || low < o.price : bid >= o.price || high > o.price) { this.fill(o, o.price, o.qty, false, now); done = true; }
      if (done) this.orders = this.orders.filter((x) => x !== o); else o.old = true;
    }
    if (!this.qty) this.cancel((o) => o.reduce);
  }
  /* A finished candle of the history. Nobody knows what came first inside it, so the worst for the open position does; a
     stop is filled worse than its price, and at the opening when the price has jumped over it. */
  onBar(k, now) {
    // Whoever takes from the market moves it: by the reach of the candle times the root of his share in its turnover. $100 in XRP is nothing, in a thin coin it is seen.
    const push = (o, p) => k.v > 0 ? Math.min(0.1, (k.h - k.l) / k.o * Math.sqrt(o.qty * p / (k.v * k.o))) : 0, slip = (o, p) => p * (1 + (o.side === "Buy" ? 1 : -1) * (FEES.slip + push(o, p))), done = (o) => { this.orders = this.orders.filter((x) => x !== o); if (!this.qty) this.cancel((x) => x.reduce); };
    for (const o of [...this.orders]) if (this.orders.includes(o) && (o.type === "market" || o.type === "conditional" && (o.above ? k.o >= o.price : k.o <= o.price) || o.type === "limit" && !o.old && (o.side === "Buy" ? k.o < o.price : k.o > o.price))) { this.fill(o, slip(o, k.o), o.qty, true, now); done(o); }
    this.guard(k.o, k.o, k.o, now);
    for (const o of this.orders) o.old = true;
    const down = this.qty ? this.qty > 0 : k.c > k.o, way = down ? [k.l, k.h, k.c] : [k.h, k.l, k.c];
    let at = k.o;
    for (const to of way) {
      const up = to > at;
      // On the way the orders are met one after another.
      for (;;) {
        const met = this.orders.filter((o) => o.type === "limit" ? (o.side === "Buy" ? to < o.price : to > o.price) : up === !!o.above && (up ? o.price > at && o.price <= to : o.price < at && o.price >= to));
        if (!met.length) break;
        const o = met.reduce((x, y) => (up ? y.price < x.price : y.price > x.price) ? y : x);
        this.fill(o, o.type === "limit" ? o.price : slip(o, o.price), o.qty, o.type !== "limit", now); done(o);
      }
      this.guard(at, to, to, now); at = to;
    }
    this.price = k.c;
  }
  save() { const { level, iso, born, since, calm, funds, cash, qty, avg, last, atr, best, price, fees, paid, tag, orders, fills, next, limit, aim, took } = this; return { level, iso, born, since, calm, limit, aim, took, funds, cash, qty, avg, last, atr, best, price, fees, paid, tag, orders, fills, next }; }
}
