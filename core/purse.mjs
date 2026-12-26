import { DEFAULTS, Engine, cleanConfig } from "./engine.mjs";
import { PaperBroker } from "./paper.mjs";
export const BASKET = ["XRPUSDT", "SOLUSDT", "DOGEUSDT", "ETCUSDT", "ADAUSDT"];
/* One purse and one switch over several coins. The autopilot holds all coins of the basket, each with an equal part of the
   money; by hand one coin is traded with all of it. done: what the engines that are gone have earned. */
export class Purse {
  // broker: who holds the orders - the play-money one or the real exchange (live.mjs).
  constructor(saved, log = () => {}, fixed = {}, broker = (funds, was) => new PaperBroker(funds, was)) {
    this.broker = broker; this.log = log; this.fixed = fixed; this.engines = new Map(); this.done = Number(saved?.done) || 0;
    this.coins = clean(saved?.coins) || BASKET; this.c = { ...cleanConfig(DEFAULTS, saved?.config), running: false, ...fixed };
    for (const [symbol, b] of Object.entries(saved?.brokers || {})) if (/^[A-Z0-9]{1,20}USDT$/.test(symbol)) { const e = this.make(symbol, broker(b.funds, b)); e.leaving = b.leaving || null; }
    this.sync();
  }
  make(symbol, broker = this.broker(this.c.funds)) { const e = new Engine(broker, { ...this.c, symbol, funds: broker.funds }, (x) => this.log({ symbol, ...x })); this.engines.set(symbol, e); return e; }
  get active() { return this.c.mode === "auto" ? this.coins : [this.c.symbol]; }
  get held() { return [...this.engines.values()].some((e) => e.broker.qty); }
  // Every engine gets the settings of the purse; those that are not on the switch any more finish and go.
  sync() {
    const active = this.active, part = this.c.funds / active.length;
    for (const symbol of active) {
      const e = this.engines.get(symbol) || this.make(symbol); e.leaving = null;
      const { funds, symbol: _, ...rest } = this.c; e.configure(e.broker.qty ? rest : { ...rest, funds: Math.max(5, part) });
    }
    for (const [symbol, e] of this.engines) if (!active.includes(symbol)) { if (e.broker.qty || e.broker.busy) { e.leaving ||= this.c.turn; e.configure({ running: this.c.running }); } else this.drop(symbol); }
  }
  drop(symbol) { this.done += this.engines.get(symbol).broker.cash; this.engines.delete(symbol); }
  // Called after every move of the market: an engine that has finished is let go.
  sweep() { const active = this.active; for (const [symbol, e] of this.engines) if (!active.includes(symbol) && !e.broker.qty && !e.broker.busy) this.drop(symbol); }
  set(patch) {
    const c = { ...cleanConfig(this.c, patch), ...this.fixed }, coins = patch.coins === undefined ? this.coins : clean(patch.coins);
    if (!coins) throw Error("Корзина: от 1 до 12 монет через пробел, например XRP SOL ETC");
    if (c.funds !== this.c.funds && this.held) throw Error("Сумму можно менять, когда позиций нет");
    this.c = c; this.coins = coins; this.sync();
  }
  flat(why) { this.c = { ...this.c, running: false }; for (const e of this.engines.values()) e.flat(why); }
  equity() { let x = this.c.funds + this.done; for (const { broker: b } of this.engines.values()) x += b.equity() - b.funds; return x; }
  save() { return { config: this.c, coins: this.coins, done: this.done, brokers: Object.fromEntries([...this.engines].map(([s, e]) => [s, { ...e.broker.save(), leaving: e.leaving }])) }; }
}
export function clean(list) {
  if (typeof list === "string") list = list.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  if (!Array.isArray(list)) return null;
  const out = [...new Set(list.map((s) => String(s).endsWith("USDT") ? String(s) : s + "USDT"))];
  return out.length && out.length <= 12 && out.every((s) => /^[A-Z0-9]{1,20}USDT$/.test(s)) ? out : null;
}
