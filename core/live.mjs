import { randomBytes } from "node:crypto";
import { Bybit } from "./bybit.mjs";
import { coinOf } from "./hands.mjs";
import { roundTo } from "./density.mjs";
import { Online } from "./online.mjs";
import { PaperBroker } from "./paper.mjs";
import { Purse } from "./purse.mjs";
/* The real exchange. The engine only says which orders should stand; here they are made to stand there. What the exchange
   says is the truth: every round first asks it for orders, fills and positions, and only then acts.
   The rules that never bend:
   - all positions and opening orders together are not worth more than the money of the bot times the leverage of the owner;
   - every opening order carries its stop with it and every position has one at the exchange: this computer loses its
     power without a warning, and nobody would be there to cut the loss;
   - an order is named before it is sent and the name is on the disk, so an answer that was lost never makes a second one;
   - a position that is not the bot's own stops the bot on that coin. */
const ours = (link) => /^tb[0-9a-z]+$/.test(link || ""), name = () => "tb" + Date.now().toString(36) + randomBytes(4).toString("hex");
const OVER = new Set(["Filled", "Cancelled", "Rejected", "PartiallyFilledCanceled", "Deactivated"]), SOFT = [110025, 110043, 34040];

export class LiveBroker extends PaperBroker {
  // lq, lavg: the position as our fills make it; qty, avg: as the exchange says. gone: orders to be taken off there.
  // due: orders that are filled but whose fills have not come yet; until then nothing new is bought.
  constructor(funds, saved) { super(funds); Object.assign(this, { lq: 0, lavg: 0, gone: [], links: {}, due: {}, stop: 0, wait: null, ready: false, hold: false }, saved); }
  place(o) { const order = { id: this.next++, type: "limit", reduce: false, link: name(), ...o }; this.orders.push(order); this.links[order.link] = { role: order.role, tag: order.tag || null, type: order.type, aim: order.aim || null }; const all = Object.keys(this.links); if (all.length > 300) for (const k of all.slice(0, all.length - 200)) if (!this.orders.some((x) => x.link === k)) delete this.links[k]; return order; }
  cancel(filter = () => true) { const out = this.orders.filter(filter); for (const o of out) if (o.asked) this.gone.push(o); this.orders = this.orders.filter((o) => !out.includes(o)); return out.length; }
  get busy() { return this.gone.length > 0 || this.orders.some((o) => o.asked); }
  onMarket(book) { this.price = (book.a[0][0] + book.b[0][0]) / 2; }
  funding() { /* it comes with the fills */ }
  waits(now) { for (const k in this.due) if (now - this.due[k] > 30000) delete this.due[k]; return Object.keys(this.due).length > 0; }
  drop(o) { this.orders = this.orders.filter((x) => x !== o); }
  book({ side, price, qty, fee, time, role, type, link }) {
    const sign = side === "Buy" ? 1 : -1, close = this.lq * sign < 0 ? Math.min(qty, Math.abs(this.lq)) : 0, open = qty - close, before = Math.abs(this.lq) - close, profit = close * (price - this.lavg) * -sign;
    this.cash += profit - fee; this.fees += fee;
    if (open > 1e-12) { this.lavg = (before * this.lavg + open * price) / (before + open); this.last = price; }
    this.lq = Number((this.lq + sign * qty).toFixed(9)); if (!this.lq) this.lavg = 0;
    const f = { time, side, price, qty, fee, profit: close ? profit : null, role, type, link }; this.fills.push(f); if (this.fills.length > this.keep) this.fills.shift(); return f;
  }
  // The position the exchange names. tag: how it was opened.
  see(p) {
    const old = this.qty, qty = p ? (p.side === "Sell" ? -1 : 1) * p.size : 0;
    if (qty && Math.sign(qty) !== Math.sign(old)) { this.atr = 0; this.calm = 0; this.best = 0; this.since = Date.now(); const o = [...this.orders, ...this.gone].find((x) => !x.reduce && (x.side === "Buy") === qty > 0); const l = this.links[o?.link] || this.links[this.lastLink]; this.tag = o?.tag || l?.tag || null; this.aim = l?.aim || null; this.last ||= p.avg; }
    this.qty = qty; this.avg = qty ? p.avg : 0; this.stop = p?.stop || 0; this.liq = p?.liq || 0;
    if (!qty) { this.last = this.atr = this.best = 0; this.tag = null; this.aim = null; }
  }
  save() { const { lq, lavg, gone, links, due, wait, lastLink } = this; return { ...super.save(), lq, lavg, gone, links, due, wait, lastLink }; }
}

/* The signed side of the exchange, one method for one question. */
export class Account {
  constructor(key, options = {}) { this.net = key.net; this.skew = 0; this.api = new Bybit({ ...key, ...options, now: () => (options.now || Date.now)() + this.skew }); }
  async clock() { const t = Date.now(), r = await this.api.read("/v5/market/time", {}); this.skew = Math.round(Number(r.timeNano) / 1e6 - (t + Date.now()) / 2) || 0; }
  async pages(path, params) { const out = []; let cursor; for (let i = 0; i < 20; i += 1) { const r = await this.api.ask(path, { ...params, ...(cursor ? { cursor } : {}) }); out.push(...r.list); cursor = r.nextPageCursor; if (!cursor || !r.list.length) break; } return out; }
  orders() { return this.pages("/v5/order/realtime", { category: "linear", settleCoin: "USDT", openOnly: 0, limit: 50 }); }
  async order(symbol, link) { return (await this.api.ask("/v5/order/realtime", { category: "linear", symbol, orderLinkId: link })).list[0] || null; }
  async fills(from, to) {
    const out = []; for (let t = from; t <= to; t += 6048e5) out.push(...await this.pages("/v5/execution/list", { category: "linear", startTime: t, endTime: Math.min(to, t + 6048e5 - 1), limit: 100 }));
    return out.sort((x, y) => x.execTime - y.execTime || (x.seq || 0) - (y.seq || 0));
  }
  async positions() { return new Map((await this.pages("/v5/position/list", { category: "linear", settleCoin: "USDT", limit: 200 })).filter((p) => Number(p.size) > 0).map((p) => [p.symbol + "|" + p.side, { side: p.side, size: Number(p.size), avg: Number(p.avgPrice), stop: Number(p.stopLoss) || 0, liq: Number(p.liqPrice) || 0 }])); }
  // Errors that only say "it is so already" are no errors.
  async soft(path, body) { try { await this.api.send(path, body); } catch (e) { if (!SOFT.includes(e.code)) throw e; } }
  /* The leverage at the exchange only says how much money lies under a position. It stands a little above the owner's, so that
     the money is enough; how much is really bought is decided by the bot. */
  async prepare(symbol, lever, most = 100) { const x = String(Math.min(most, Math.ceil(lever * 2.2) + 1)); await this.soft("/v5/position/switch-mode", { category: "linear", symbol, mode: 3 }); await this.soft("/v5/position/set-leverage", { category: "linear", symbol, buyLeverage: x, sellLeverage: x }); }
  create(symbol, o, stop) { return this.api.send("/v5/order/create", { ...Bybit.order(symbol, o, o.link), ...(stop ? { stopLoss: Bybit.text(stop), slTriggerBy: "LastPrice", tpslMode: "Full" } : {}) }); }
  cancel(symbol, link) { return this.api.send("/v5/order/cancel", { category: "linear", symbol, orderLinkId: link }); }
  stop(symbol, price, up) { return this.soft("/v5/position/trading-stop", { category: "linear", symbol, positionIdx: up > 0 ? 1 : 2, tpslMode: "Full", stopLoss: Bybit.text(price), slTriggerBy: "LastPrice" }); }
}

const WHY = { 110024: "На этой монете в Bybit уже стоит сделка не от робота: закрой её там", 110028: "На этой монете в Bybit висят ордера: сними их там", 10003: "Биржа не знает такого ключа", 10004: "API Secret не подходит к этому ключу", 10005: "У ключа нет права торговать деривативами", 10010: "Ключ привязан к другому IP-адресу", 33004: "Срок ключа истёк", 110007: "На счёте не хватает свободных денег", 110012: "На счёте не хватает свободных денег", 110094: "Ордер меньше наименьшего", 110074: "Монета сейчас не торгуется" };
export const why = (e) => WHY[e.code] || e.message;

/* Which exchange is this key from? The owner need not know: the real one is asked first, then the demo account with
   the real prices, then the test exchange. */
export async function recognise({ key, secret }, options = {}) {
  let first = null;
  for (const net of ["live", "demo", "testnet"]) {
    const a = new Account({ net, key, secret }, options);
    try { await a.clock().catch(() => {}); const rights = await a.api.rights().catch((e) => { if (net !== "demo" || !e.code || e.code === 10003) throw e; return { trade: true, until: null }; }); return { net, rights, balance: await a.api.balance() }; }
    catch (e) { if (e.code !== 10003 && e.code !== 33004) throw Error(why(e)); first ||= e; }
  }
  throw Error(why(first));
}

export class Real extends Online {
  constructor(api, account, saved, log, save) {
    /* One way of trading everywhere, with play money and with real (the owner, 01.01.2027: "везде нужно делать одинаково… какого хуя ты их разделяешь"). For an hour of that day the real one had been held back. */
    if (saved?.config && !saved.alike) saved = { ...saved, config: { ...saved.config, refill: true } }; if (saved?.config && saved.alike !== 2 && saved.config.lead === 5) saved = { ...saved, config: { ...saved.config, lead: 4 } };   // the fifth was mine of an hour before, not his
    super(api, null, log, save); this.account = account; this.log = log; this.since = Number(saved?.since) || Date.now(); this.done = saved?.ids || []; this.odd = new Map(); this.balance = null; this.follow = saved?.follow !== false;
    this.purse = new Purse(saved || { coins: ["XRPUSDT", "ADAUSDT"], config: { funds: 20, mode: "auto" } }, log, { knives: 0, buyers: 0, spikes: 0, shapes: 0 }, (funds, was) => new LiveBroker(funds, was));
    this.purse.strict = true; this.purse.fixed = { ...this.purse.fixed, iso: false }; this.purse.c.iso = false;   // real money: the limit of loss of the owner stops the bot, and only he starts it again
    for (const e of this.purse.engines.values()) e.broker.price ||= e.broker.avg;
  }
  state() { return { ...this.purse.save(), since: this.since, ids: this.done, follow: this.follow, alike: 2 }; }
  /* Only what is really there (the owner, 31.12.2026): while the bot stands and has not traded yet, its sum is the money of the account and
     not a number left from play. A smaller sum the owner may choose, a greater one there is not. After the first deal the sum grows and falls by the deals themselves. */
  fit() {
    const p = this.purse, have = Math.floor((this.balance?.equity || 0) * 100) / 100; if (have < 5 || p.c.running || p.held || Math.abs(p.closed - p.c.funds) > 1e-9 || p.box || this.brokers.some(({ b }) => b.busy || b.orders.length || b.wait || b.fills.length)) return false;
    if (p.c.funds === have || p.c.funds < have && !this.follow) return false; p.set({ funds: have }); this.save(true); return true;
  }
  /* How much leverage there is, says the exchange, coin by coin: XRP 100, ADA 75, a small one 25 (the owner, 31.12.2026). Of several coins the least counts. */
  limit() { const p = this.purse, l = p.active.map((s) => this.data.get(s)?.rules?.lever); if (p.c.running || p.held || !l.length || l.some((x) => !(x >= 1))) return false; const most = Math.min(...l); if (p.c.most === most) return false; p.set({ most }); this.save(true); return true; }
  // The owner writes a sum by hand: smaller than the account stays as it is, as much or more means the whole account.
  chosen(patch) { const x = Number(String(patch?.funds ?? "").replace(",", ".")); if (patch?.funds === undefined || !(x > 0) || x === this.purse.c.funds) return; this.follow = !(this.balance && x < Math.floor(this.balance.equity * 100) / 100); }
  async wake() { /* the exchange was not asleep */ }
  get brokers() { return [...this.purse.engines].map(([symbol, e]) => ({ symbol, coin: coinOf(symbol), e, b: e.broker })); }
  /** Whose is this side of the coin at the exchange? He who has it in his own book, else he who has asked for it, else he who may go there; alone it is always the one. */
  owner(coin, up) { const l = this.brokers.filter((q) => q.coin === coin); return l.length < 2 ? l[0] : l.find((q) => Math.sign(q.b.lq) === up) || l.find((q) => !q.b.lq && q.b.orders.some((o) => !o.reduce && o.asked && (o.side === "Buy" ? 1 : -1) === up)) || l.find((q) => !q.b.lq && (up > 0 ? q.e.c.longs : q.e.c.shorts)) || l[0]; }
  start() { const c = this.purse.c; if (!this.balance) throw Error("Биржа ещё не ответила"); const need = Math.min(c.funds, this.purse.money); if (!this.purse.held && this.balance.equity < need * 0.99) throw Error(`На счёте ${this.balance.equity.toFixed(2)}, а сумма бота ${need.toFixed(2)}. Уменьши сумму`); if (this.rights && !this.rights.trade) throw Error("Ключ только для чтения: у него нет права на ордера"); }
  // What has happened since the last round.
  async before(turn) {
    const now = Date.now(), a = this.account, open = new Map((await a.orders()).map((o) => [o.orderLinkId, o]));
    if (turn !== this.turn) return;
    for (const { symbol, coin, b } of this.brokers) for (const o of [...b.orders]) if (o.asked) {
      if (open.has(o.link)) { o.sent = true; continue; }
      const x = await a.order(coin, o.link); if (turn !== this.turn) return;
      if (x && !OVER.has(x.orderStatus)) o.sent = true;
      else if (x) { b.drop(o); if (Number(x.cumExecQty) > 0 && !b.fills.some((f) => f.link === o.link)) b.due[o.link] = now; if (x.orderStatus === "Rejected") this.log({ symbol, event: "rejected", role: o.role, why: x.rejectReason }); }
      else if (!o.sent) o.asked = false;   // the question never arrived: ask again under the same name
      else if (now - o.sentAt > 15000) b.drop(o);
    }
    // Orders of ours that nobody remembers, for example after the disk went back in time.
    for (const [link, x] of open) if (ours(link)) { if (!this.brokers.some((q) => q.coin === x.symbol && [...q.b.orders, ...q.b.gone].some((o) => o.link === link))) await a.cancel(x.symbol, link).catch((e) => { if (e.code !== 110001) throw e; }); }
    const fills = await a.fills(Math.max(0, this.since - 5000), now + 60000), at = await a.positions();
    this.balance = await a.api.balance(); if (turn !== this.turn) return;
    for (const x of fills) {
      if (this.done.includes(x.execId)) continue;
      this.done.push(x.execId); this.since = Math.max(this.since, Number(x.execTime));
      const link0 = ours(x.orderLinkId) ? x.orderLinkId : null, up0 = x.side === "Buy" ? 1 : -1, here = this.brokers.filter((q) => q.coin === x.symbol), w = link0 && here.find((q) => q.b.links[link0]) || (x.execType === "Funding" ? here.find((q) => q.b.lq) : Number(x.closedSize) > 0 || here.length < 2 ? here.find((q) => q.b.lq * up0 < 0) : null) || this.owner(x.symbol, up0); if (!w) continue; const { b, symbol } = w;
      if (x.execType === "Funding") { b.cash -= Number(x.execFee); b.paid += Number(x.execFee); continue; }
      const link = ours(x.orderLinkId) ? x.orderLinkId : null, qty = Number(x.execQty), less = b.lq * (x.side === "Buy" ? 1 : -1) < 0;
      if (link) { b.lastLink = link; delete b.due[link]; } else if (!less) b.wait = "чужая сделка";
      const f = b.book({ link, side: x.side, price: Number(x.execPrice), qty, fee: Number(x.execFee), time: Number(x.execTime), role: link ? b.links[link]?.role || "бот" : x.execType === "BustTrade" ? "ЛИКВИД" : /stop/i.test(x.stopOrderType || "") ? "СТОП" : "рукой", type: x.isMaker ? "limit" : "market" });
      this.log({ symbol, event: "fill", real: this.account.net, ...f });
    }
    if (this.done.length > 1000) this.done = this.done.slice(-600);
    const mineOf = new Map(); for (const [k, p] of at) { const [coin, side] = k.split("|"), w = this.owner(coin, side === "Buy" ? 1 : -1); if (w && !mineOf.has(w.symbol)) mineOf.set(w.symbol, p); }
    for (const { symbol, b, e } of this.brokers) {
      b.see(mineOf.get(symbol)); const late = b.waits(now), odd = Math.abs(b.qty - b.lq) > 1e-9; b.hold = odd || late;
      if (!odd) { this.odd.delete(symbol); if (b.wait && !b.qty) b.wait = null; continue; }
      // Fills may come a little later than the position. If they do not come at all, the exchange is right.
      if (!this.odd.has(symbol)) this.odd.set(symbol, now);
      if (now - this.odd.get(symbol) < (b.lq || b.busy || late ? 20000 : 0)) continue;
      if (b.lq * b.qty >= 0 && Math.abs(b.qty) < Math.abs(b.lq)) { this.log({ symbol, event: "adopted", was: b.lq, now: b.qty }); b.lq = b.qty; b.lavg = b.avg; this.odd.delete(symbol); }
      else { b.wait = "на бирже есть позиция не от бота"; }
    }
    for (const { b, e } of this.brokers) if (b.wait && !e.halted) { e.halted = "Стоит: " + b.wait; b.cancel((o) => !o.reduce); }
    this.fit(); this.limit();
  }
  // Now the orders that should stand are made to stand.
  async after(turn) {
    const now = Date.now(), a = this.account, all = this.brokers, bad = [], c = this.purse.c, most = this.purse.money * c.lever * (this.purse.twins ? 2 : 1) * 1.02;   // two sides stand against each other: each may be as big as one alone; the loss limit of the whole purse stays one
    // One old round may still be on its way when the new one begins; it must not send anything.
    const mine = () => turn === this.turn;
    for (const { symbol, coin, b, e } of all) {
      for (const o of [...b.gone]) { if (!mine()) return bad; try { await a.cancel(coin, o.link); } catch (x) { if (x.code !== 110001) { bad.push(symbol + ": " + why(x)); b.hold = true; continue; } b.hold = true; const was = await a.order(coin, o.link); if (Number(was?.cumExecQty) > 0 && !b.fills.some((f) => f.link === o.link)) b.due[o.link] = now; } b.gone = b.gone.filter((q) => q !== o); }
      if (e.halted && !b.wait && b.qty && !b.orders.some((o) => o.role === "FLAT")) b.place({ role: "FLAT", type: "market", reduce: true, side: b.qty > 0 ? "Sell" : "Buy", qty: Math.abs(b.qty) });
    }
    const worth = (b) => Math.abs(b.qty) * b.price + b.orders.filter((o) => !o.reduce && o.asked).reduce((x, o) => x + o.qty * (o.type === "market" ? b.price : o.price), 0);
    let used = all.reduce((x, { b }) => x + worth(b), 0); const send = [];
    for (const { symbol, b, e } of all) for (const o of [...b.orders]) {
      if (o.asked || o.tryAt > now) continue;
      if (!o.reduce) {
        const more = o.qty * (o.type === "market" ? b.price : o.price);
        /* At the exchange a coin has one long and one short, so each side has one master: who is in a deal there keeps it, and a resting order of another way gives place to one that goes in now. */
        { const coin = coinOf(symbol), s = o.side === "Buy" ? 1 : -1, rivals = all.filter((q) => q.coin === coin && q.symbol !== symbol); if (rivals.some((q) => Math.sign(q.b.lq || q.b.qty) === s || q.b.gone.some((x) => !x.reduce && (x.side === "Buy" ? 1 : -1) === s))) continue; const lies = rivals.flatMap((q) => q.b.orders.filter((x) => !x.reduce && x.asked && (x.side === "Buy" ? 1 : -1) === s).map((x) => [q.b, x])); if (lies.length) { if (o.type === "market") for (const [y, x] of lies) y.cancel((z) => z === x); continue; } }
        if (!c.running && o.role !== "AN" || e.halted || b.hold || used + more > most) { if (used + more > most) o.poor = true; continue; }
        used += more;
      }
      o.asked = true; o.sentAt = now; send.push([symbol, b, o]);
    }
    // Named and written down first. When the memory is silent nothing new is opened, but a way out is never kept waiting: it can only make the position smaller.
    if (send.length) try { await this.save(true); } catch (e) { bad.push("память не ответила: " + e.message); for (const x of [...send]) if (!x[2].reduce) { x[2].asked = false; x[2].tryAt = now + 5000; send.splice(send.indexOf(x), 1); } }
    // The way out first: a stop never waits for a new purchase.
    for (const [symbol, b, o] of send.sort((x, y) => y[2].reduce - x[2].reduce)) {
      if (!mine()) return bad;
      const coin = coinOf(symbol), tick = this.data.get(coin).rules.tick, from = o.type === "market" ? b.price : o.price, side = o.side === "Buy" ? 1 : -1;
      try {
        if (!o.reduce && b.ready !== c.lever) { await a.prepare(coin, c.lever, this.data.get(coin).rules.lever); b.ready = c.lever; }
        await a.create(coin, o, o.reduce ? 0 : roundTo(from * (1 - side * b.far(all.find((q) => q.b === b).e.c.maxLoss, (o.qty + (b.qty * side > 0 ? Math.abs(b.qty) : 0)) * from)), tick)); o.sent = true;
      } catch (x) {
        if (x.code === 110072) { o.sent = true; continue; }
        bad.push(`${symbol} ${o.role}: ${why(x)}`); if (!x.code) continue;   // no answer: the next round looks it up by its name
        o.asked = false; o.tryAt = now + 20000; this.log({ symbol, event: "refused", role: o.role, code: x.code, why: x.message });
        // The price is behind the stop already: out at once.
        if (o.role === "SL" && [110092, 110093].includes(x.code)) { b.drop(o); b.place({ role: "SL", type: "market", reduce: true, side: o.side, qty: o.qty }); }
      }
    }
    for (const { symbol, coin, b, e } of all) if (b.qty && !b.wait) {
      const rules = this.data.get(coin)?.rules; if (!rules) continue; if (!mine()) return bad;
      const at = b.last_resort(e.c.maxLoss, rules.tick); if (at > 0 && Math.abs(at - b.stop) > Math.max(rules.tick * 1.5, at * 0.002)) try { await a.stop(coin, at, Math.sign(b.qty)); b.stop = at; } catch (x) { bad.push(`${symbol}, стоп на бирже: ${why(x)}`); }
    }
    return bad;
  }
  /** Leaving: nothing new may open behind our back. The stops stay at the exchange. */
  async leave() { this.over = true; this.feed?.stop(); this.purse.set({ running: false }); this.turn = (this.turn || 0) + 1; for (const { b } of this.brokers) b.cancel((o) => !o.reduce); for (const { coin, b } of this.brokers) for (const o of [...b.gone]) { await this.account.cancel(coin, o.link).catch(() => {}); b.gone = b.gone.filter((q) => q !== o); } this.save(true); }
}
