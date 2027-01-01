import { coinOf } from "./hands.mjs";
import { Purse, revive } from "./purse.mjs";
import { candidates, leaders, rhythm } from "./scan.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), BAR = 9e5, EIGHT = 288e5;
/* The live market. The coin on the screen is read with its book and trades; the other coins of the basket need only their
   price, their candles and their days. */
export class Online {
  constructor(api, saved, log, save) { Object.assign(this, { api, save, log, error: null, at: 0, coins: [], leaders: [], scanning: false, data: new Map(), seen: Number(saved?.at) || 0 }); this.purse = new Purse(saved, log); }
  state() { return { ...this.purse.save(), at: this.watch ? this.lived : this.at || this.seen, ...(this.flow ? { flowOn: !!this.flowOn, flow: this.flow.state() } : {}) }; }
  /* watch: the game is played somewhere else, by the robot on the site (core/shift.mjs). Here it is only shown with the prices of now, and what the
     person presses changes it; not one order is made by this page. ghost: a copy that looks at the market, so that the signs can be drawn. */
  adopt(saved) { this.watch = true; this.turn = (this.turn || 0) + 1; this.purse = revive(saved, this.log); this.lived = Number(saved.at) || Date.now(); this.ghost = null; this.seen = 0; }
  pressed(o) { if (!this.watch) return; this.ghost = null; const c = this.purse.c; if (o.do === "set" && o.patch?.running === true || o.do === "restart") this.lived = Date.now();
    // Closed by hand is closed now, at the price of now, not when the robot wakes.
    const now = Date.now(); for (const [s, e] of this.purse.engines) if (e.broker.orders.some((x) => x.type === "market")) { const p = this.data.get(coinOf(s))?.price || e.broker.price; if (p > 0) { e.broker.orders = e.broker.orders.filter((x) => x.type === "market"); e.broker.onMarket({ b: [[p * 0.9998, 1e12]], a: [[p * 1.0002, 1e12]] }, [], now); } } if (!c.running) this.lived = now; }
  /** A clean sheet: the settings stay, the money begins anew. A round that is on its way is given up. */
  restart(funds) { this.turn = (this.turn || 0) + 1; this.purse = new Purse({ config: { ...this.purse.c, funds: funds || this.purse.c.funds }, coins: this.purse.coins }, this.log); this.seen = 0; this.error = null; }
  /* The computer was off, the market was not. The orders that stood would have gone on standing at the exchange, so the
     missed candles are lived through before anything else. */
  async wake() {
    if (!this.seen || this.watch) return;
    for (const [symbol, e] of this.purse.engines) if (e.broker.qty || e.broker.orders.length) {
      const from = Math.floor(this.seen / BAR) * BAR, bars = [];
      for (let t = from; t < Date.now(); t += 1000 * BAR) bars.push(...await this.api.klines(coinOf(symbol), "15", t, Math.min(Date.now(), t + 1000 * BAR) - 1));
      const n = e.broker.fills.length; for (const k of bars) if (k.t > from) e.broker.onBar(k, k.t + BAR);
      e.broker.fills.slice(n).forEach((f) => e.log({ event: "fill", late: true, ...f }));
    }
    this.seen = 0;
  }
  async load(symbol, tf, now) {
    const d = this.data.get(symbol) || {}; this.data.set(symbol, d);
    if (!d.rules) d.rules = await this.api.rules(symbol);
    if (d.tf !== tf || now - (d.read || 0) > 60000 || Math.floor(now / (tf * 60000)) !== Math.floor((d.read || 0) / (tf * 60000))) {
      // The exchange gives a thousand days at once; what was before them is asked one time, for the levels far below and above.
      d.early ||= this.longAgo(symbol, now);
      const day = Math.floor(now / 864e5), [candles, days, early] = await Promise.all([this.api.candles(symbol, String(tf)), d.day === day ? d.days : this.api.candles(symbol, "D", 1000), d.day === day ? [] : d.early]);
      // Only finished candles decide, as in the laboratory; the last one is for the picture.
      Object.assign(d, { tf, candles, done: candles.filter((k) => k.t + tf * 60000 <= now), days: d.day === day ? d.days : [...early.filter((k) => k.t < days[0]?.t), ...days.filter((k) => k.t + 864e5 <= now)], day, read: now });
    }
    // The buyer is looked for in quarters of an hour, whatever candles the rest is decided by.
    const quarter = Math.floor(now / BAR); const low = this.purse.c.mode === "three" || this.purse.team.includes("three") ? 800 : 400; if ((["buyer", "range", "trap"].includes(this.purse.c.mode) || low > 400 || this.purse.hands.some(([k]) => k === ":B" || k === ":R" || k === ":S")) && d.quarter !== quarter) { d.fine = (await this.api.candles(symbol, "15", low)).filter((k) => k.t + BAR <= now); if (d.fine.at(-1)?.t === (quarter - 1) * BAR) d.quarter = quarter; }
    return d;
  }
  async longAgo(symbol, now) {
    const own = await Promise.resolve(this.years?.(symbol)).catch(() => null) || [], mid = await (async () => this.api.klines(symbol, "D", now - 2000 * 864e5, now - 999 * 864e5))().catch(() => []) || [], end = own.at(-1)?.t ?? -Infinity;
    return [...own, ...mid.filter((k) => k.t > end)];
  }
  // The open line first; when it is not good, the exchange is asked.
  async look(symbol) {
    const live = symbol === this.purse.c.symbol && !this.over ? await this.feed?.look(symbol) : null; if (live) return { ...live, wire: true };
    const [book, trades] = await Promise.all([this.api.book(symbol), this.api.trades(symbol)]); return { book, trades, wire: false };
  }
  async round(turn = this.turn = (this.turn || 0) + 1) {
    await this.wake();
    const p = this.purse, now = Date.now(), all = new Map((await this.api.tickers()).map((t) => [t.symbol, t])), view = p.c.symbol, bad = [];
    if (turn !== this.turn) return;   // given up by the watchdog: a new round is on
    await this.before?.(turn); if (turn !== this.turn) return;
    this.tickers = all; const paid = this.eight !== undefined && Math.floor(now / EIGHT) !== this.eight; this.eight = Math.floor(now / EIGHT);
    const looks = this.watch ? this.ghost ||= new Purse(JSON.parse(JSON.stringify(p.save())), () => {}) : p;
    const got = new Map();   // two sides of one coin look at the same book
    for (const key of new Set([view, ...p.engines.keys()])) { const symbol = coinOf(key); try {
      const e = looks.engines.get(key), t = all.get(symbol); if (!t) { bad.push(symbol + " нет на бирже"); continue; }
      const d = got.get(symbol)?.d || await this.load(symbol, p.c.tf, now); let { book, trades } = got.get(symbol) || { book: { b: [[t.bid, 1e12]], a: [[t.ask, 1e12]] }, trades: [] };
      if (symbol === view && !got.has(symbol)) { ({ book, trades } = await this.look(symbol)); d.book = book; }
      got.set(symbol, { d, book, trades });
      if (turn !== this.turn) return;
      const mid = (book.a[0][0] + book.b[0][0]) / 2, k = d.candles.at(-1); d.price = mid; if (k) { k.c = mid; k.h = Math.max(k.h, mid); k.l = Math.min(k.l, mid); }
      if (!e || looks.engines.get(key) !== e) continue;
      if (paid && !this.watch) e.broker.funding(t.funding, mid);
      e.tick({ book, trades, candles: d.done, fine: d.fine, rules: d.rules, way: d.days, stamp: d.done.at(-1)?.t }, Date.now());
      if (this.watch && this.purse === p) { const real = p.engines.get(key); if (real) { Object.assign(real, { view: e.view, auto: e.auto, rules: e.rules }); real.broker.price = mid; } }
    } catch (e) { bad.push(symbol + ": " + e.message); } }
    if (turn !== this.turn) return;
    bad.push(...await this.after?.(turn) || []); if (turn !== this.turn) return;
    if (!this.watch) p.sweep(); this.at = Date.now(); this.error = bad.length ? bad.join("; ") : null; this.save();
  }
  /* An answer that broke off half way once held the bot for five hours while the desk said "works" (26.12.2026). */
  async guarded(limit = 30000) {
    let t; const stop = new Promise((_, no) => { t = setTimeout(() => { this.turn += 1; no(Error("Биржа замолчала, спрашиваю заново")); }, limit); });
    try { await Promise.race([this.round(), stop]); } finally { clearTimeout(t); }
  }
  async run() { while (!this.over) { const t = Date.now(); try { await this.guarded(); } catch (e) { this.error = e.message; } await sleep(Math.max(400, 2000 - (Date.now() - t))); } }
  async scan() {
    if (this.scanning) return; this.scanning = true;
    try {
      const all = await this.api.tickers(), list = candidates(all), out = []; this.leaders = leaders(all).map((t) => ({ symbol: t.symbol, change: t.change }));
      const work = async () => { for (let t; (t = list.shift());) { try { const r = rhythm(await this.api.candles(t.symbol, "15", 672)); if (r) out.push({ symbol: t.symbol, price: t.price, turnover: t.turnover, change: t.change, ...r }); } catch { /* one coin less */ } } };
      await Promise.all([work(), work(), work()]); this.coins = out.sort((a, b) => b.score - a.score).slice(0, 12);
    } catch (e) { this.error = e.message; } finally { this.scanning = false; }
  }
  picture(symbol) { const d = this.data.get(symbol); return { candles: d?.candles || [], book: d?.book || null, price: d?.price }; }
}
