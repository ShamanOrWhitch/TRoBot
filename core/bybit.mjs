import { createHmac } from "node:crypto";
/* Bybit API v5. Reading the market needs no key. Orders are written and tested without the network; the desk asks
   the rest of the signed questions and live.mjs sends the orders. */
export const HOSTS = { live: "https://api.bybit.com", demo: "https://api-demo.bybit.com", testnet: "https://api-testnet.bybit.com" };
export class Bybit {
  constructor({ net = "live", key, secret, fetch: f = fetch, now = Date.now } = {}) { Object.assign(this, { host: HOSTS[net], key, secret, f, now }); if (!this.host) throw Error("net: " + net); }
  async read(path, params) {
    const r = await this.f(this.host + path + "?" + new URLSearchParams(params), { signal: AbortSignal.timeout(8000) });
    return Bybit.open(r);
  }
  static async open(r) { if (!r.ok) throw Object.assign(Error("Bybit HTTP " + r.status), r.status === 401 ? { code: 10003 } : {});   // an unknown key: 401 with an empty body on most paths
     const j = await r.json(); if (j.retCode !== 0) throw Object.assign(Error("Bybit " + j.retCode + ": " + j.retMsg), { code: j.retCode }); return j.result; }
  async book(symbol) { const r = await this.read("/v5/market/orderbook", { category: "linear", symbol, limit: 500 }), n = (l) => l.map((x) => x.map(Number)); return { b: n(r.b), a: n(r.a), ts: r.ts }; }
  async trades(symbol) { const r = await this.read("/v5/market/recent-trade", { category: "linear", symbol, limit: 1000 }); return r.list.map((t) => ({ id: t.execId, price: +t.price, size: +t.size, side: t.side, time: +t.time })); }
  async klines(symbol, interval, start, end) { const r = await this.read("/v5/market/kline", { category: "linear", symbol, interval, start, end, limit: 1000 }); return r.list.map((k) => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })).reverse(); }
  async funding(symbol, startTime, endTime) { const r = await this.read("/v5/market/funding/history", { category: "linear", symbol, startTime, endTime, limit: 200 }); return r.list.map((f) => [+f.fundingRateTimestamp, +f.fundingRate]); }
  async candles(symbol, interval = "15", limit = 300) { const r = await this.read("/v5/market/kline", { category: "linear", symbol, interval, limit }); return r.list.map((k) => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })).reverse(); }
  async tickers() { const r = await this.read("/v5/market/tickers", { category: "linear" }); return r.list.map((t) => ({ symbol: t.symbol, price: +t.lastPrice, bid: +t.bid1Price, ask: +t.ask1Price, change: +t.price24hPcnt, turnover: +t.turnover24h, funding: +t.fundingRate })); }
  async rules(symbol) { const r = (await this.read("/v5/market/instruments-info", { category: "linear", symbol })).list[0]; if (!r) throw Error("Нет такой монеты: " + symbol); return { tick: +r.priceFilter.tickSize, qtyStep: +r.lotSizeFilter.qtyStep, minWorth: Math.max(5, +r.lotSizeFilter.minNotionalValue || 5), lever: +r.leverageFilter?.maxLeverage || 100 }; }

  async send(path, body) {
    if (!this.key || !this.secret) throw Error("Нет ключа биржи");
    const text = JSON.stringify(body), time = String(this.now()), window = "5000";
    const sign = createHmac("sha256", this.secret).update(time + this.key + window + text).digest("hex");
    return Bybit.open(await this.f(this.host + path, { method: "POST", body: text, signal: AbortSignal.timeout(8000), headers: { "content-type": "application/json", "X-BAPI-API-KEY": this.key, "X-BAPI-TIMESTAMP": time, "X-BAPI-RECV-WINDOW": window, "X-BAPI-SIGN": sign } }));
  }
  // A signed question: the key's rights, the account. Asking changes nothing at the exchange.
  async ask(path, params = {}) {
    if (!this.key || !this.secret) throw Error("Нет ключа биржи");
    const text = new URLSearchParams(params).toString(), time = String(this.now()), window = "5000";
    const sign = createHmac("sha256", this.secret).update(time + this.key + window + text).digest("hex");
    return Bybit.open(await this.f(this.host + path + (text ? "?" + text : ""), { signal: AbortSignal.timeout(8000), headers: { "X-BAPI-API-KEY": this.key, "X-BAPI-TIMESTAMP": time, "X-BAPI-RECV-WINDOW": window, "X-BAPI-SIGN": sign } }));
  }
  /** Is this key safe and good for the bot? One that can take money out is refused before it is written down. */
  async rights() {
    const r = await this.ask("/v5/user/query-api"), p = r.permissions || {}, wallet = p.Wallet || [];
    if (wallet.some((x) => /withdraw/i.test(x))) throw Error("Этот ключ умеет выводить деньги. Сделай другой, без Withdraw");
    return { trade: Number(r.readOnly) === 0 && [...(p.ContractTrade || []), ...(p.Derivatives || [])].some((x) => /order|derivativestrade/i.test(x)), until: r.expiredAt || null };
  }
  async balance() { const a = (await this.ask("/v5/account/wallet-balance", { accountType: "UNIFIED" })).list?.[0]; return { equity: Number(a?.totalEquity) || 0, coins: (a?.coin || []).map((c) => ({ coin: c.coin, amount: Number(c.walletBalance) || 0 })).filter((c) => c.amount) }; }
  // The three kinds of the owner: market, limit (only as a maker) and conditional (waits for its price at the exchange).
  // A number as the exchange wants it: never 1e-7.
  static text(x) { return Number(x).toFixed(10).replace(/\.?0+$/, ""); }
  // On the exchange a long and a short of one coin stand apart: 1 is the long, 2 is the short (hedge mode), whatever closes them.
  static side(o) { return (o.side === "Buy") !== !!o.reduce ? 1 : 2; }
  static order(symbol, o, link) {
    const base = { category: "linear", symbol, side: o.side, qty: Bybit.text(o.qty), orderLinkId: link, positionIdx: Bybit.side(o), ...(o.reduce ? { reduceOnly: true } : {}) };
    if (o.type === "market") return { ...base, orderType: "Market" };
    if (o.type === "limit") return { ...base, orderType: "Limit", price: Bybit.text(o.price), timeInForce: o.reduce ? "GTC" : "PostOnly" };
    if (o.type === "conditional") return { ...base, orderType: "Market", triggerPrice: Bybit.text(o.price), triggerDirection: o.above ? 1 : 2, triggerBy: "LastPrice" };
    throw Error("order type " + o.type);
  }
  place(symbol, o, link) { return this.send("/v5/order/create", Bybit.order(symbol, o, link)); }
  cancelAll(symbol) { return this.send("/v5/order/cancel-all", { category: "linear", symbol }); }
}
