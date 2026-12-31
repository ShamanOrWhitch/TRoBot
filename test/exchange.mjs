import { createHmac } from "node:crypto";
/* A small Bybit in memory, for the tests of live.mjs: it checks the signature, matches orders at one price, keeps
   positions with their stop, and can lose an answer or be late with the fills. */
export class Exchange {
  constructor({ price = 1, equity = 20, net = "live", key = "REALKEY000001", secret = "REALSECRET0000000001", rights } = {}) {
    Object.assign(this, { price, cash: equity, key, secret, host: { live: "https://api.bybit.com", demo: "https://api-demo.bybit.com" }[net], orders: new Map(), pos: new Map(), fills: [], sent: [], lose: 0, late: 0, lag: 0, past: [], refuse: {}, n: 0, down: false, sees: 0,
      mode: new Map(), rights: rights || { readOnly: 0, permissions: { ContractTrade: ["Order", "Position"], Wallet: ["AccountTransfer"] } } });
    this.fetch = (url, o) => this.call(new URL(url), o || {});
  }
  /* Positions as the exchange keeps them: one of a coin, or in hedge mode the long and the short apart. signed(coin): the one there is; side 1 or 2 names it. */
  at(symbol, idx) { return idx ? symbol + "#" + idx : symbol; }
  signed(p, side) { const l = (side ? [this.at(p, side)] : [p, p + "#1", p + "#2"]).map((k) => this.pos.get(k)).filter(Boolean); return { size: 0, avg: 0, stop: 0, ...(l.find((x) => x.size) || l.at(-1)) }; }
  hit(o, price, maker) {
    const s = o.side === "Buy" ? 1 : -1, idx = this.mode.get(o.symbol) === 3 ? o.positionIdx || ((s > 0) !== !!o.reduceOnly ? 1 : 2) : 0, key = this.at(o.symbol, idx), p = { size: 0, avg: 0, stop: 0, ...this.pos.get(key) }; let q = Number(o.qty); if (o.reduceOnly) q = p.size * s < 0 ? Math.min(q, Math.abs(p.size)) : 0;
    if (!q) { o.orderStatus = "Cancelled"; return; }
    const close = p.size * s < 0 ? Math.min(q, Math.abs(p.size)) : 0, open = q - close, fee = price * q * (maker ? 0.0002 : 0.00055); this.cash += close * (price - p.avg) * -s - fee;
    if (open) p.avg = ((Math.abs(p.size) - close) * p.avg + open * price) / (Math.abs(p.size) - close + open); p.size = Number((p.size + s * q).toFixed(9)); if (o.stopLoss) p.stop = Number(o.stopLoss); if (!p.size) { p.avg = 0; p.stop = 0; }
    this.past.push([this.sees + this.lag, key, { ...p }]); this.pos.set(key, p); o.orderStatus = "Filled"; o.cumExecQty = String(q); this.fills.push({ seen: this.sees + this.late, symbol: o.symbol, side: o.side, execId: "x" + (this.n += 1), orderLinkId: o.orderLinkId || "", execPrice: String(price), execQty: String(q), execFee: String(fee), execTime: String(Date.now()), execType: "Trade", closedSize: String(close), isMaker: !!maker, stopOrderType: o.stopOrderType || "" });
  }
  move(price) {
    const old = this.price; this.price = price;
    for (const o of this.orders.values()) { if (o.orderStatus === "Untriggered" && (o.triggerDirection === 1 ? price >= +o.triggerPrice : price <= +o.triggerPrice)) this.hit(o, price); else if (o.orderStatus === "New" && (o.side === "Buy" ? price < +o.price : price > +o.price)) this.hit(o, +o.price, true); }
    for (const [key, p] of this.pos) if (p.size && p.stop && (p.size > 0 ? price <= p.stop : price >= p.stop)) this.hit({ symbol: key.split("#")[0], positionIdx: Number(key.split("#")[1]) || 0, side: p.size > 0 ? "Sell" : "Buy", qty: Math.abs(p.size), reduceOnly: true, stopOrderType: "StopLoss" }, price);
    return old;
  }
  open() { return [...this.orders.values()].filter((o) => ["New", "Untriggered"].includes(o.orderStatus)); }
  async call(u, o) {
    if (u.origin !== this.host && !/market/.test(u.pathname)) return /query-api/.test(u.pathname) ? this.say(null, 10003, "API key is invalid.") : { ok: false, status: 401, json: async () => { throw Error("empty"); } };
    if (this.down) throw Error("fetch failed");
    const q = Object.fromEntries(u.searchParams), body = o.body ? JSON.parse(o.body) : null, path = u.pathname.replace("/v5/", "");
    if (!/^market/.test(path)) {
      const h = o.headers, sign = createHmac("sha256", this.secret).update(h["X-BAPI-TIMESTAMP"] + this.key + "5000" + (o.body || u.search.slice(1))).digest("hex");
      if (h["X-BAPI-API-KEY"] !== this.key) return this.say(null, 10003, "API key is invalid."); if (h["X-BAPI-SIGN"] !== sign) return this.say(null, 10004, "Error sign");
      if (body) { this.sent.push([path, body]); const no = this.refuse[path]; if (no) return this.say(null, no, "no"); }
    }
    const r = this.answer(path, q, body); if (body && this.lose > 0) { this.lose -= 1; throw Error("fetch failed"); }
    return this.say(r?.code ? null : r, r?.code || 0, r?.code ? "refused" : "OK");
  }
  say(result, retCode, retMsg) { return { ok: true, json: async () => ({ retCode, retMsg, result }) }; }
  answer(path, q, b) {
    const p = this.price, now = Date.now();
    if (path === "market/time") return { timeNano: String(now * 1e6) };
    if (path === "market/tickers") return { list: ["XRPUSDT", "SOLUSDT"].map((symbol) => ({ symbol, lastPrice: p, bid1Price: p * 0.9999, ask1Price: p * 1.0001, price24hPcnt: 0, turnover24h: 1, fundingRate: 0 })) };
    if (path === "market/orderbook") return { b: [[p * 0.9999, 1e6]], a: [[p * 1.0001, 1e6]], ts: now };
    if (path === "market/recent-trade") return { list: [] };
    if (path === "market/instruments-info") return { list: [{ priceFilter: { tickSize: "0.0001" }, lotSizeFilter: { qtyStep: "0.1", minNotionalValue: "5" } }] };
    if (path === "market/kline") { const ms = q.interval === "D" ? 864e5 : q.interval * 6e4, n = Math.min(300, q.limit), t0 = Math.floor(now / ms) * ms; return { list: Array.from({ length: n }, (_, i) => { const f = (j) => p * (1 - (q.interval === "D" ? 0.003 : 0.0005) * j * (this.way || 1)); return [t0 - i * ms, f(i + 1), f(i) * 1.004, f(i + 1) * 0.996, f(i), 10].map(String); }) }; }
    if (path === "user/query-api") return this.rights;
    if (path === "account/wallet-balance") return { list: [{ totalEquity: String(this.cash + [...this.pos.values()].reduce((x, y) => x + y.size * (p - y.avg), 0)), coin: [] }] };
    if (path === "order/realtime") { this.sees += 1; return { list: q.orderLinkId ? [...this.orders.values()].filter((o) => o.orderLinkId === q.orderLinkId) : this.open() }; }
    if (path === "execution/list") return { list: this.fills.filter((f) => f.seen <= this.sees && +f.execTime >= +q.startTime && +f.execTime <= +q.endTime).reverse() };
    if (path === "position/list") return { list: [...(this.lag ? new Map(this.past.filter(([t]) => t <= this.sees).map(([, s, x]) => [s, x])) : this.pos)].filter(([, x]) => x.size).map(([key, x]) => ({ symbol: key.split("#")[0], positionIdx: Number(key.split("#")[1]) || 0, side: x.size > 0 ? "Buy" : "Sell", size: String(Math.abs(x.size)), avgPrice: String(x.avg), stopLoss: x.stop ? String(x.stop) : "" })) };
    if (path === "position/trading-stop") { const x = this.pos.get(this.at(b.symbol, b.positionIdx)); if (x) x.stop = Number(b.stopLoss); return x ? {} : { code: 10001 }; }
    if (path === "position/switch-mode") { if ((this.mode.get(b.symbol) || 0) === b.mode) return { code: 110025 }; if ([...this.pos].some(([k, x]) => k.split("#")[0] === b.symbol && x.size)) return { code: 110024 }; this.mode.set(b.symbol, b.mode); return {}; }
    if (path === "order/cancel") { const o = this.orders.get(b.orderLinkId); if (!o || !this.open().includes(o)) return { code: 110001 }; o.orderStatus = "Cancelled"; return {}; }
    if (path === "order/create") {
      if (this.orders.has(b.orderLinkId)) return { code: 110072 }; if (!!b.positionIdx !== (this.mode.get(b.symbol) === 3)) return { code: 10001 }; if (!b.reduceOnly && b.qty * (b.price || b.triggerPrice || p) < 5) return { code: 110094 };
      if (b.triggerPrice && (b.triggerDirection === 1 ? p >= +b.triggerPrice : p <= +b.triggerPrice)) return { code: b.triggerDirection === 1 ? 110092 : 110093 };
      const o = { ...b, orderStatus: b.triggerPrice ? "Untriggered" : "New" }; this.orders.set(b.orderLinkId, o); if (b.orderType === "Market" && !b.triggerPrice) this.hit(o, p); else if (!b.triggerPrice && (b.side === "Buy" ? +b.price >= p : +b.price <= p)) { if (b.timeInForce === "PostOnly") o.orderStatus = "Cancelled"; else this.hit(o, p); } return { orderId: "1" };
    }
    return {};
  }
}
