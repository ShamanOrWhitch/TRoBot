import { Purse } from "./purse.mjs";
import { BASE } from "./history.mjs";
import { Replay, prepare } from "./replay.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DAY = 864e5;
/* The same purse and the same switch on the history of this disk, without the net. now: the day of the history it lives in,
   speed: days in a second. */
export class Offline {
  constructor(history, saved, log, save) {
    Object.assign(this, { history, save, log, error: null, lives: new Map(), data: new Map(), coins: [], leaders: [], speed: clamp(saved?.speed, 1), now: Number(saved?.now) || Date.UTC(2025, 6, 1) });
    this.purse = new Purse(saved, log, { levels: "chart" });
  }
  state() { return { ...this.purse.save(), now: this.now, speed: this.speed }; }
  restart(day) { const t = Date.parse(day + "T00:00:00Z"); if (!Number.isFinite(t) || t < Date.UTC(2022, 11, 20) || t > Date.now()) throw Error("Начало: дата с 20.12.2022 до сегодня"); this.now = t; this.lives.clear(); this.purse = new Purse({ config: this.purse.c, coins: this.purse.coins }, this.log, { levels: "chart" }); this.error = null; }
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
          const until = this.now + Math.max(BASE, this.speed * DAY / 5); let on = true;
          while (on && this.now < until && Date.now() - t < 700 && this.purse.c.running) on = this.step();
          this.error = null; if (!on) { this.purse.set({ running: false }); this.error = "История кончилась"; }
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
