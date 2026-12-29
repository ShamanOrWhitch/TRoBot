/* POLIS and ATLAS now, not in the history (the owner, 29.12.2026: "we have no dollar at all, nothing is sold here for anything, everything is
   poured between ATLAS and POLIS"). The same purse of tokens as in the time machine, but its clock is the clock on the wall: a price comes every
   four hours, and what is decided is done at it. */
import { Offline } from "./offline.mjs"; import { Couple, knowledge, live } from "./couple.mjs"; import { DEFAULTS, cleanConfig } from "./engine.mjs"; import { BASE } from "./history.mjs"; import { PAIR } from "./pair.mjs"; import { revive } from "./purse.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), FRESH = 6e5, only = (c) => ({ ...c, symbol: PAIR, cash: false });
export class Flow extends Offline {
  constructor(history, saved, log, save) { super(history, { ...saved, config: only(saved?.config || { mode: "auto", step: 0.05, atlas: 10000, polis: 0 }), coins: [PAIR] }, log, save); this.pours = true; this.watch = false; this.asked = 0; if (saved?.config?.running === true) this.purse = revive({ ...saved, config: only(saved.config), coins: [PAIR] }, log, { levels: "chart" }); }
  get end() { const C = this.history.candles(PAIR); return C.length ? C.at(-1).t + BASE : 0; }
  // The last price is taken at once; what was between a pause and a start is not lived.
  awake() { this.now = this.end - 1; }
  restart() { this.couple = new Couple(); this.trial = null; this.awake(); this.error = null; }
  adopt(x) { this.watch = true; this.purse = revive({ ...x, config: only(x.config), coins: [PAIR] }, this.log, { levels: "chart" }); this.couple = new Couple(x.couple?.from ? x.couple : null); this.now = Number(x.now) || this.now; }
  async fresh() { if (Date.now() - this.asked < FRESH) return; this.asked = Date.now(); const n = this.history.candles(PAIR).length; await this.history.update(PAIR); if (this.history.candles(PAIR).length !== n) this.forget(PAIR); }
  turnOn() { const C = this.source().candles, end = C.at(-1).t + BASE; this.ci = 0; if (this.watch) return; if (!this.purse.c.running) { this.now = end - 1; return; } while (this.now < end && this.stepPair()) { /* one price after another */ } }
  async run() { for (;;) { try { await this.fresh(); this.turnOn(); this.error = null; this.at = Date.now(); this.save(); } catch (e) { this.error = e.message; this.asked = Math.min(this.asked, Date.now() - FRESH + 30000); } await sleep(3000); } }
}
/** For the site: the prices that have come since the last time are lived through. C: all the candles of the pair. */
export function pour(saved, C, now) {
  if (saved?.config?.running !== true || !C?.length) return { saved, lived: 0 }; const c = cleanConfig({ ...DEFAULTS, ...only(saved.config) }), w = new Couple(saved.couple?.from ? saved.couple : null), K = knowledge(C); let at = Number(saved.now) || C.at(-1).t + BASE - 1, lived = 0;
  for (let i = 1; i < C.length; i += 1) { const t = C[i].t + BASE; if (t <= at || t > now) continue; live(w, C, i, K, c); at = t; lived += 1; } return { saved: lived ? { ...saved, couple: w.save(), now: at } : saved, lived };
}
