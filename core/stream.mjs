/* The live market by WebSocket: the order book changes ten times a second, and every trade arrives. No key is needed.
   Nothing here places an order. */
export const STREAMS = { live: "wss://stream.bybit.com/v5/public/linear", testnet: "wss://stream-testnet.bybit.com/v5/public/linear" };
export const DEPTH = 200;

/** The order book put together from its pieces. A missed piece makes the whole book false, so it asks to begin anew. */
export class Book {
  constructor() { this.clear(); }
  clear() { this.sides = { b: new Map(), a: new Map() }; this.u = 0; this.ready = false; }
  apply(type, d) {
    if (type === "snapshot" || d.u === 1) { this.clear(); this.ready = true; }
    else if (!this.ready || d.u !== this.u + 1) { this.clear(); return false; }
    for (const side of ["b", "a"]) for (const [p, s] of d[side] || []) { const size = Number(s); if (size) this.sides[side].set(Number(p), size); else this.sides[side].delete(Number(p)); }
    this.u = d.u; return true;
  }
  view() { return { b: [...this.sides.b].sort((x, y) => y[0] - x[0]), a: [...this.sides.a].sort((x, y) => x[0] - y[0]) }; }
}

/** Keeps the line open: a ping every 20 seconds, a new line after a break or 15 seconds of silence.
    on.book(symbol, book, time, fresh), on.trades(symbol, list), on.state(text). */
export class Stream {
  constructor(symbols, on, { url = STREAMS.live, socket = WebSocket, quiet = 15000 } = {}) { Object.assign(this, { symbols, on, url, socket, quiet, tries: 0, breaks: 0, books: new Map(symbols.map((s) => [s, new Book()])) }); }
  start() { this.over = false; this.open(); this.watch = setInterval(() => this.look(), 1000); }
  stop() { this.over = true; clearInterval(this.watch); clearTimeout(this.wait); this.drop(); }
  drop() { const w = this.ws; this.ws = null; try { w?.close(); } catch { /* it is closed */ } }
  open() {
    const w = this.ws = new this.socket(this.url); this.heard = this.pinged = Date.now();
    w.onopen = () => { if (this.ws === w) w.send(JSON.stringify({ op: "subscribe", args: this.symbols.flatMap((s) => [`orderbook.${DEPTH}.${s}`, "publicTrade." + s]) })); };
    w.onmessage = (e) => { if (this.ws === w) this.take(JSON.parse(e.data)); };
    w.onclose = w.onerror = () => { if (this.ws === w) this.again("связь оборвалась"); };
  }
  again(why) {
    this.drop(); if (this.over) return;
    this.breaks += 1; for (const b of this.books.values()) b.clear();
    const ms = Math.min(30000, 1000 * 2 ** this.tries++); this.on.state?.(`${why}, снова через ${ms / 1000} с`);
    clearTimeout(this.wait); this.wait = setTimeout(() => this.open(), ms);
  }
  look(now = Date.now()) {
    if (!this.ws) return;
    if (now - this.heard > this.quiet) return this.again("биржа молчит");
    if (now - this.pinged > 20000 && this.ws.readyState === 1) { this.pinged = now; this.ws.send('{"op":"ping"}'); }
  }
  take(m) {
    if (m.op === "subscribe") { if (m.success === false) this.on.state?.("Биржа отказала: " + m.ret_msg); return; }
    const [kind, ...rest] = (m.topic || "").split("."), symbol = rest.at(-1);
    if (!this.books.has(symbol)) return;
    this.heard = Date.now();   // the answer to a ping is not the market
    if (kind === "publicTrade") this.on.trades?.(symbol, m.data.map((t) => ({ id: t.i, price: +t.p, size: +t.v, side: t.S, time: t.T })));
    else if (kind === "orderbook") {
      const b = this.books.get(symbol); if (!b.apply(m.type, m.data)) return this.again("пропущен кусок стакана");
      this.tries = 0; this.on.book?.(symbol, b, m.ts, m.type === "snapshot" || m.data.u === 1);
    }
  }
}
