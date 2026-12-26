import { Purse } from "./purse.mjs";
import { BASE } from "./history.mjs";
import { MANY } from "./engine.mjs";
import { isPair, isSymbol } from "./pair.mjs";
import { Replay, prepare } from "./replay.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DAY = 864e5;
/* The same purse and the same switch on the history of this disk, without the net. now: the day of the history it lives in,
   speed: days in a second. */
export class Offline {
  // tries: { list, save }: how every run of the owner has ended, so that they can be compared.
  constructor(history, saved, log, save, tries = { list: [], save() {} }) {
    Object.assign(this, { tries, trial: saved?.trial || null, history, save, log, error: null, lives: new Map(), data: new Map(), coins: [], leaders: [], speed: clamp(saved?.speed, 1), now: Number(saved?.now) || Date.UTC(2025, 6, 1) });
    this.purse = new Purse(saved, log, { levels: "chart" });
  }
  state() { return { ...this.purse.save(), now: this.now, speed: this.speed, trial: this.trial }; }
  // The pair is older than the candles of Bybit here; a wide way needs three months to know the usual price.
  first(symbol = this.purse.c.symbol) { return isPair(symbol) ? Date.UTC(2021, 11, 8) : Date.UTC(2022, 11, 20); }
  get seen() { const p = this.purse; return MANY.includes(p.c.mode) ? p.coins : [p.c.symbol]; }
  priceAt(symbol, t) { const c = this.data.get(symbol + this.purse.c.tf)?.candles; if (!c?.length) return null; let lo = 0, hi = c.length; while (lo < hi) { const m = lo + hi >> 1; if (c[m].t < t) lo = m + 1; else hi = m; } return c[Math.min(lo, c.length - 1)].c; }
  key() { const { mode, lever, smart, save, sense, shape, step, iso, stake, tf, risk } = this.purse.c; return JSON.stringify([mode, lever, smart, save, iso ? stake : 0, mode === "wide" ? step : 0, mode === "auto" || mode === "figure" ? sense : 0, mode === "wide" ? shape : 0, mode === "figure" ? risk : 0, tf, this.seen]); }
  begin() { const { lever, save, shape, step, iso, stake } = this.purse.c, mode = isPair(this.purse.c.symbol) && this.purse.c.mode === "range" ? "wide" : this.purse.c.mode; this.trial = { key: this.key(), mode, lever, save, shape, step, iso, stake, coins: [...this.seen], from: this.now, start: this.purse.equity(), top: this.purse.equity(), fall: 0, day: 0, mixed: false }; }
  // Once a day of the history: the deepest fall on the way.
  follow() { const t = this.trial; if (!t) return; const day = Math.floor(this.now / DAY); if (day === t.day) return; t.day = day; const e = this.purse.equity(); t.top = Math.max(t.top, e); t.fall = Math.max(t.fall, 1 - e / t.top); }
  finish(why) {
    const t = this.trial; this.trial = null; if (!t || this.now - t.from < 30 * DAY) return; const ways = t.coins.map((s) => this.priceAt(s, this.now) / this.priceAt(s, t.from)).filter((x) => x > 0), one = this.purse.engines.get(t.coins[0])?.broker;
    const pair = t.mode === "wide" && one?.born, half = pair ? 0.5 + 0.5 * ways[0] : null;
    this.tries.list.push({ at: Date.now(), mode: t.mode, lever: t.lever, save: t.save, shape: t.shape, step: t.step, iso: t.iso, stake: t.stake, coins: t.coins, from: t.from, to: this.now, start: t.start, end: this.purse.equity(), fall: t.fall, hold: half ?? (ways.length ? ways.reduce((a, x) => a + x, 0) / ways.length : null), mixed: t.mixed, why }); this.tries.list.splice(0, Math.max(0, this.tries.list.length - 300)); this.tries.save();
  }
  /** Another coin: a new run with it alone, from the same day when it was there already. */
  pick(symbol, day) { if (!isSymbol(symbol)) throw Error("Нет такой монеты"); const old = this.purse;
    // A coin of the basket is only looked at: the run of the whole basket goes on.
    if (MANY.includes(old.c.mode) && old.coins.includes(symbol)) { old.set({ symbol }); return; }
    this.finish("прервана"); const c = this.purse.c, t = Math.max(this.first(symbol), Date.parse(day + "T00:00:00Z") || 0); this.purse = new Purse({ config: { ...c, symbol }, coins: !MANY.includes(c.mode) && old.coins.includes(symbol) ? old.coins : [symbol] }, this.log, { levels: "chart" }); this.now = t; this.lives.clear(); this.error = null; }
  restart(day) { const t = Date.parse(day + "T00:00:00Z"); const first = Math.max(...this.seen.map((s) => this.first(s))); if (!Number.isFinite(t) || t < first || t > Date.now()) throw Error("Начало: дата с " + new Date(first).toLocaleDateString("ru-RU", { timeZone: "UTC" }) + " до сегодня"); this.finish("прервана"); this.now = t; this.lives.clear(); this.purse = new Purse({ config: this.purse.c, coins: this.purse.coins }, this.log, { levels: "chart" }); this.error = null; }
  life(symbol, e) {
    const old = this.lives.get(symbol); if (old && old.engine === e && old.data.tf === this.purse.c.tf) return old;
    const key = symbol + this.purse.c.tf;
    if (!this.data.has(key)) { const c = this.history.candles(symbol); if (!c.length) throw Error("Нет истории " + symbol + ": нажми «Скачать историю»"); for (const k of this.data.keys()) if (k.startsWith(symbol)) this.data.delete(k); this.data.set(key, prepare(c, this.purse.c.tf)); }
    const info = this.history.info(symbol), r = new Replay(this.data.get(key), {}, { from: this.now, funding: info.funding, rules: info.rules, engine: e }); this.lives.set(symbol, r); return r;
  }
  forget(symbol) { for (const k of this.data.keys()) if (k.startsWith(symbol)) this.data.delete(k); this.lives.delete(symbol); }
  // One 15-minute step of all coins together.
  step() {
    const p = this.purse; let alive = false;
    for (const [symbol, e] of [...p.engines]) { const r = this.life(symbol, e); while (r.now !== undefined && r.now < this.now) r.i += 1; if (r.now === undefined) continue; alive = true; if (r.now === this.now) r.step(); }
    if (alive) this.now += BASE; p.sweep();
    if (alive && !p.c.running && !this.closing && [...p.engines.values()].some((e) => e.broker.orders.some((o) => o.role === "FLAT"))) { this.closing = true; try { this.step(); } finally { this.closing = false; } }
    return alive;
  }
  async run() {
    for (;;) {
      const t = Date.now();
      try {
        if (this.purse.c.running) {
          if (!this.trial) { for (const [s, e] of this.purse.engines) this.life(s, e); this.begin(); } else if (this.trial.key !== this.key()) this.trial.mixed = true;
          const until = this.now + Math.max(BASE, this.speed * DAY / 5); let on = true;
          while (on && this.now < until && Date.now() - t < 700 && this.purse.c.running) { on = this.step(); this.follow(); }
          this.error = null; if (!on) { this.purse.set({ running: false }); this.error = "История кончилась"; this.finish("до конца"); } else if (!this.purse.c.running) this.finish("деньги кончились");
          this.save();
        } else for (const [s, e] of this.purse.engines) if (!this.lives.has(s)) { this.life(s, e); await sleep(20); }
      } catch (e) { this.error = e.message; if (this.purse.c.running) this.purse.set({ running: false }); }
      await sleep(Math.max(20, 200 - (Date.now() - t)));
    }
  }
  picture(symbol) {
    const x = this.data.get(symbol + this.purse.c.tf); if (!x) return { candles: [], book: null };
    let lo = 0, hi = x.bars.length; while (lo < hi) { const m = lo + hi >> 1; if (x.bars[m].t + x.ms <= this.now) lo = m + 1; else hi = m; }
    return { candles: x.bars.slice(Math.max(0, lo - 96), lo), book: null, price: x.bars[lo - 1]?.c };
  }
}
export function clamp(x, or) { x = Number(x); return Number.isFinite(x) && x > 0 ? Math.max(0.05, Math.min(60, x)) : or; }
