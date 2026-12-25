/* A broker with play money on the real market. It is stricter than the exchange: a limit order is filled only when the
   price has gone through it, because nobody knows our place in the queue. Position: qty > 0 long, < 0 short. */
export const FEES = { maker: 0.0002, taker: 0.00055 };
export class PaperBroker {
  constructor(funds = 80, saved) { Object.assign(this, { funds, cash: 0, qty: 0, avg: 0, fees: 0, tag: null, orders: [], fills: [], next: 1, last: 0 }, saved); }
  place(o) { const order = { id: this.next++, type: "limit", reduce: false, ...o }; this.orders.push(order); return order; }
  cancel(filter = () => true) { const gone = this.orders.filter(filter); this.orders = this.orders.filter((o) => !gone.includes(o)); return gone.length; }
  equity(price = this.last) { return this.funds + this.cash + this.qty * (price - this.avg); }
  fill(o, price, qty, taker, now) {
    const sign = o.side === "Buy" ? 1 : -1;
    if (o.reduce) qty = Math.min(qty, this.qty * sign < 0 ? Math.abs(this.qty) : 0);
    if (!(qty > 0)) return;
    const fee = price * qty * (taker ? FEES.taker : FEES.maker), close = this.qty * sign < 0 ? Math.min(qty, Math.abs(this.qty)) : 0;
    const profit = close * (price - this.avg) * -sign;
    this.cash += profit - fee; this.fees += fee;
    const open = qty - close, before = Math.abs(this.qty) - close;
    if (open > 0) { this.avg = (before * this.avg + open * price) / (before + open); this.tag = o.tag || null; }
    this.qty = Number((this.qty + sign * qty).toFixed(12));
    if (!this.qty) { this.avg = 0; this.tag = null; }
    this.fills.push({ time: now, side: o.side, price, qty, fee, profit: close ? profit : null, role: o.role, type: o.type });
    if (this.fills.length > 500) this.fills.shift();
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
    const ask = book.a[0][0], bid = book.b[0][0], low = Math.min(ask, ...trades.map((t) => t.price)), high = Math.max(bid, ...trades.map((t) => t.price));
    this.last = (ask + bid) / 2;
    for (const o of [...this.orders]) {
      if (!this.orders.includes(o)) continue;
      const buy = o.side === "Buy";
      let done = false;
      if (o.type === "market") { this.market(o, book, now); done = true; }
      else if (o.type === "conditional") { if (o.above ? high >= o.price : low <= o.price) { this.market(o, book, now); done = true; } }
      else if (buy ? ask <= o.price || low < o.price : bid >= o.price || high > o.price) { this.fill(o, o.price, o.qty, false, now); done = true; }
      if (done) this.orders = this.orders.filter((x) => x !== o);
    }
    if (!this.qty) this.cancel((o) => o.reduce);
  }
  save() { const { funds, cash, qty, avg, fees, tag, orders, fills, next, last } = this; return { funds, cash, qty, avg, fees, tag, orders, fills, next, last }; }
}
