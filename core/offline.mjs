import { Purse } from "./purse.mjs";
import { BASE } from "./history.mjs";
import { MANY } from "./engine.mjs";
import { Couple, WAYS, compare, daysOf, knowledge, linesOf, live, runsOf, shareOf } from "./couple.mjs";
import { DOWN, isPair, isSymbol } from "./pair.mjs";
import { HANDS, coinOf } from "./hands.mjs";
import { Replay, prepare } from "./replay.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DAY = 864e5;
/* The same purse and the same switch on the history of this disk, without the net. now: the day of the history it lives in,
   speed: days in a second. */
export class Offline {
  // tries: { list, save }: how every run of the owner has ended, so that they can be compared.
  constructor(history, saved, log, save, tries = { list: [], save() {} }) {
    Object.assign(this, { tries, trial: saved?.trial || null, history, save, log, error: null, lives: new Map(), data: new Map(), coins: [], leaders: [], speed: clamp(saved?.speed, 1), now: Number(saved?.now) || Date.UTC(2025, 6, 1) });
    const typed = saved?.config; if (typed && typed.atlas === undefined && (typed.amount ?? typed.dollars) > 0 && typed.unit !== "USDC") saved = { ...saved, config: { ...typed, atlas: typed.amount ?? typed.dollars, polis: 0 } };   // until 0.8.0 there was one field
    this.purse = this.watchable(new Purse(saved, log, { levels: "chart" })); this.couple = isPair(this.purse.c.symbol) ? new Couple(saved?.couple?.from?.atlas !== undefined ? saved.couple : null) : null;
  }
  // The hands that watch the whole market see here only the coins whose years are at hand.
  // Asked thousands of times a step, and the disk is slow: what is there stays, what is not is looked for again after a second.
  watchable(p) { const seen = new Map(); p.knows = (s) => { if (!this.history.has) return true; const x = seen.get(s); if (x === true || x > Date.now()) return x === true; const y = this.history.has(s); seen.set(s, y || Date.now() + 1000); return y; }; return p; }
  state() { return { ...this.purse.save(), now: this.now, speed: this.speed, trial: this.trial, couple: this.couple?.save() }; }
  // The pair is older than the candles of Bybit here; a wide way needs three months to know the usual price.
  first(symbol = this.purse.c.symbol) { return isPair(symbol) ? Date.UTC(2021, 11, 8) : Math.max(Date.UTC(2022, 11, 20), this.history.start?.(symbol) || 0); }
  get seen() { const p = this.purse; return p.watch || p.c.mode === "figure" ? p.active : MANY.includes(p.c.mode) ? p.coins : [p.c.symbol]; }
  priceAt(symbol, t) { const c = this.data.get(symbol + this.purse.c.tf)?.candles; if (!c?.length) return null; let lo = 0, hi = c.length; while (lo < hi) { const m = lo + hi >> 1; if (c[m].t < t) lo = m + 1; else hi = m; } return c[Math.min(lo, c.length - 1)].c; }
  key() { if (this.couple) { const { mode, sense, shape, step, cash, thin, away, fee, mark, take, give, spit, jump } = this.purse.c; return JSON.stringify([mode, sense, shape, step, cash, thin, away, fee, mark, mark ? [take, give, spit, jump] : 0, take === "coins" ? [this.purse.c.line, this.purse.c.low, this.purse.c.high, this.purse.c.swap, this.purse.c.when] : 0]); } const { mode, lever, smart, save, sense, shape, step, iso, stake, tf, risk } = this.purse.c; return JSON.stringify([mode, lever, smart, save, iso ? stake : 0, this.couple ? this.purse.c.cash : 0, mode === "wide" ? step : 0, mode === "auto" || mode === "figure" ? sense : 0, mode === "wide" ? shape : 0, mode === "figure" ? risk : 0, tf, this.seen, this.exit]); }
  // How this run lets go of a deal: beside the way itself, or two runs with other exits would look the same.
  get exit() { const { mode, band, patient, nostop, iso, rule, goals, under, pull, mine, symbol, frame, fall, skim, burst, near, nearDown, shed, by, enter, along, into, outof, ride, dip, longs, shorts, twin, whole, knives, buyers, wave, squeeze } = this.purse.c, far = ["auto", "up", "down", "range", "contra", "break"].includes(mode); const side = mode === "auto" ? { ...(longs && shorts && twin ? { twin } : {}), way: longs && shorts ? "both" : longs ? "up" : "down", ...(whole ? { whole } : {}), ...(knives ? { knives } : {}), ...(buyers ? { buyers } : {}) } : {}; if (far && rule) return { ...side, rule: [goals, under, pull], into: mode === "auto" ? into : 1, outof, ride: pull ? ride : 0, dip, wave, squeeze: wave && squeeze, frame, ...(mode === "auto" && shorts ? { fall } : {}), ...(skim ? { skim } : {}), ...(burst ? { burst } : {}), ...(near && longs || nearDown && shorts ? { near, nearDown, shed } : {}), by, enter: mode === "auto" ? enter : "average", along, mine: mine?.[symbol] || null }; return { ...side, ...(mode === "auto" ? { band, patient } : {}), ...(far && !iso ? { nostop } : {}) }; }
  begin() { const { lever, save, shape, step, iso, stake } = this.purse.c, mode = this.purse.c.mode; this.trial = { key: this.key(), exit: this.exit, mode, lever, save, shape, step, iso, stake, coins: [...this.seen], from: this.now, start: this.equity, top: this.equity, fall: 0, day: 0, mixed: false }; }
  // Once a day of the history: the deepest fall on the way.
  follow() { const t = this.trial; if (!t) return; const day = Math.floor(this.now / DAY); if (day === t.day) return; t.day = day; const e = this.equity; t.top = Math.max(t.top, e); t.fall = Math.max(t.fall, 1 - e / t.top); }
  finish(why) {
    const t = this.trial; this.trial = null; if (!t || this.now - t.from < 30 * DAY) return; const ways = t.coins.map((s) => this.priceAt(s, this.now) / this.priceAt(s, t.from)).filter((x) => x > 0), one = this.purse.engines.get(t.coins[0])?.broker;
    const half = this.couple ? this.couple.hold() / this.couple.dollars : t.mode === "wide" && one?.born ? 0.5 + 0.5 * ways[0] : null;
    this.tries.list.push({ at: Date.now(), exit: t.exit, mode: t.mode, lever: t.lever, save: t.save, shape: t.shape, step: t.step, iso: t.iso, stake: t.stake, coins: t.coins, from: t.from, to: this.now, start: this.couple ? this.couple.dollars : t.start, end: this.equity, ...(this.couple ? { atlas: this.couple.from.atlas, polis: this.couple.from.polis, thin: this.couple.thin, away: this.purse.c.away, box: this.couple.box, grown: this.couple.view().grown, inAtlas: this.couple.worth() / this.couple.price[1] / (this.couple.dollars / this.couple.from.A), times: this.couple.worth() / this.couple.hold(), cash: this.way.cash } : {}), fall: t.fall, hold: half ?? (ways.length ? ways.reduce((a, x) => a + x, 0) / ways.length : null), mixed: t.mixed, why }); this.tries.list.splice(0, Math.max(0, this.tries.list.length - 300)); this.tries.save();
  }
  // Whether the pair may sit in USDC. HOLD never does.
  get way() { const c = this.purse.c; return { cash: c.cash && c.mode !== "hold" }; }
  // The coin may have been changed in the settings and not by the list.
  match() { const pair = isPair(this.purse.c.symbol); if (pair !== !!this.couple) { this.finish("прервана"); this.couple = pair ? new Couple() : null; this.ci = 0; if (pair) this.now = Math.max(this.now, this.first()); this.lives.clear(); } }
  // The prices of the pair are read before START too: without them the picture is empty (27.12.2026, the owner: "the chart does not load").
  source() { const s = this.purse.c.symbol; return this.data.get(s + this.purse.c.tf) || (() => { const c = this.history.candles(s); if (!(c[0]?.v > 0)) throw Error("Нажми ОБНОВИТЬ ИСТОРИЮ: нужны цены в долларах"); const x = prepare(c, this.purse.c.tf, this.history.years?.(s)); this.data.set(s + this.purse.c.tf, x); return x; })(); }
  stepPair() {
    const d = this.source(), C = d.candles; d.knows ||= knowledge(C);
    let i = this.ci ?? 0; if (!(C[i] && C[i].t + BASE > this.now && (!i || C[i - 1].t + BASE <= this.now))) { let lo = 0, hi = C.length; while (lo < hi) { const m = lo + hi >> 1; if (C[m].t + BASE <= this.now) lo = m + 1; else hi = m; } i = lo; }
    if (!C[i]) return false; this.ci = i + 1; this.now = C[i].t + BASE; live(this.couple, C, i, d.knows, this.purse.c); return true;
  }
  /** By hand, at the last price. */
  payNow() { const w = this.couple, c = this.purse.c; if (!w?.begun) throw Error("Сначала СТАРТ"); if (c.take === "coins") { if (!(w.kept > 0)) throw Error("Запас пустой"); const mid = this.runs.lines?.mid; if (!mid) throw Error("Середина ещё не известна"); if (!w.put(this.now, w.price[0] / w.price[1] >= mid ? 1 : -1, c.swap, c.thin)) throw Error("Дешёвой монеты в запасе нет"); return; } const farm = c.take === "farm", sum = farm ? w.farmed * c.spit : Math.min(c.give, w.worth()); if (!(sum > 0.01)) throw Error(farm ? "Пока ничего не нафармлено" : "Забирать нечего"); w.pay(this.now, sum, c.thin); if (farm) w.rebase(); }
  /** Every way of the pair from one day to the last one: nothing of the run that goes on is touched. */
  contest(day) { if (!this.couple) throw Error("Это для пары POLIS/ATLAS"); const d = this.source(), t = Math.max(this.first(), Date.parse(day + "T00:00:00Z") || 0); d.knows ||= knowledge(d.candles); this.table = { from: t, atlas: this.purse.c.atlas, polis: this.purse.c.polis, step: this.purse.c.step, shape: this.purse.c.shape, sense: this.purse.c.sense, thin: this.purse.c.thin, away: this.purse.c.away, rules: JSON.stringify([this.purse.c.mark, this.purse.c.take, this.purse.c.give, this.purse.c.spit, this.purse.c.jump, this.purse.c.fee, this.purse.c.line, this.purse.c.low, this.purse.c.high, this.purse.c.swap, this.purse.c.when]), fee: this.purse.c.fee, list: compare(d.candles, d.knows, t, this.purse.c) }; }
  /** The prices at which the run would begin on the day that is chosen: so the sum is known in dollars before START. */
  get quote() { try { const C = this.source().candles; let lo = 0, hi = C.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (C[m].t + BASE <= this.now) lo = m + 1; else hi = m; } const k = C[lo]; const z = C.at(-1); return { t: k.t + BASE, P: k.c * k.v, A: k.v, today: [z.c * z.v, z.v] }; } catch { return null; } }
  /** What part of the tokens will be POLIS at the next price, by what is pressed now. */
  get next() { try { const w = this.couple; if (!w?.begun) return null; const d = this.source(); d.knows ||= knowledge(d.candles); const i = Math.min(this.ci || 0, d.candles.length - 1), k = d.knows(d.candles[i].t + BASE, daysOf(this.purse.c.sense), i); return shareOf(k, JSON.parse(JSON.stringify(w.own)), this.purse.c); } catch { return null; } }
  get put() { const c = this.purse.c, q = this.quote; return q ? c.atlas * q.A + c.polis * q.P : 0; }
  get runs() { const d = this.source(); d.knows ||= knowledge(d.candles); const r = runsOf(d.knows, this.now), c = this.purse.c; if (c.take === "coins" && r.lines) r.lines.store = linesOf(r.lines.mid, c); return r; }
  get equity() { return this.couple ? this.couple.begun ? this.couple.total + this.couple.box : this.put : this.purse.equity(); }
  /** Another coin: a new run with it alone, from the same day when it was there already. */
  // The years have come: "no history" is said no longer, and nobody stands before their beginning.
  settle() { if (/^Нет истории|не скачалась/.test(this.error || "")) this.error = null; }
  pick(symbol, day) { if (!isSymbol(symbol)) throw Error("Нет такой монеты"); const old = this.purse;
    // A coin of the basket is only looked at: the run of the whole basket goes on.
    if (MANY.includes(old.c.mode) && old.coins.includes(symbol)) { old.set({ symbol }); this.now = Math.max(this.now, this.first(symbol)); this.settle(); return; }
    this.finish("прервана"); const c = this.purse.c, t = Math.max(this.first(symbol), Date.parse(day + "T00:00:00Z") || 0); this.couple = isPair(symbol) ? new Couple() : null; this.ci = 0; this.purse = this.watchable(new Purse({ config: { ...c, symbol, ...(isPair(symbol) && !WAYS[c.mode] ? { mode: "wide" } : {}) }, coins: !MANY.includes(c.mode) && old.coins.includes(symbol) ? old.coins : [symbol] }, this.log, { levels: "chart" })); this.now = t; this.lives.clear(); this.error = null; }
  restart(day) { const t = Date.parse(day + "T00:00:00Z"); const first = Math.max(...this.seen.map((s) => this.first(s))); if (!Number.isFinite(t) || t < first || t > Date.now()) throw Error("Начало: дата с " + new Date(first).toLocaleDateString("ru-RU", { timeZone: "UTC" }) + " до сегодня"); this.finish("прервана"); this.couple = isPair(this.purse.c.symbol) ? new Couple() : null; this.ci = 0; this.now = t; this.lives.clear(); this.purse = this.watchable(new Purse({ config: this.purse.c, coins: this.purse.coins }, this.log, { levels: "chart" })); this.error = null; }
  life(name, e) {
    const symbol = coinOf(name), old = this.lives.get(name); if (old && old.engine === e && old.data.tf === this.purse.c.tf) return old;
    const key = symbol + this.purse.c.tf;
    if (!this.data.has(key)) { const c = this.history.candles(symbol); if (!c.length) throw Error("Нет истории " + symbol + ": нажми «Скачать историю»"); for (const k of this.data.keys()) if (k.startsWith(symbol)) this.data.delete(k); this.data.set(key, prepare(c, this.purse.c.tf, this.history.years?.(symbol))); }
    const info = this.history.info(symbol), r = new Replay(this.data.get(key), {}, { from: this.now, funding: info.funding, rules: info.rules, engine: e }); this.lives.set(name, r); return r;
  }
  forget(symbol) { for (const k of this.data.keys()) if (k.startsWith(symbol)) this.data.delete(k); this.lives.delete(symbol); for (const k of [DOWN, ...Object.keys(HANDS)]) this.lives.delete(symbol + k); }
  // One 15-minute step of all coins together.
  step() {
    if (this.couple) return this.stepPair();
    const p = this.purse; let alive = false;
    for (const [symbol, e] of [...p.engines]) { const r = this.life(symbol, e); while (r.now !== undefined && r.now < this.now) r.i += 1; if (r.now === undefined) continue; alive = true; if (r.now === this.now) r.step(); }
    if (alive) this.now += BASE; p.sweep(this.now);
    if (alive && !p.c.running && !this.closing && [...p.engines.values()].some((e) => e.broker.orders.some((o) => o.role === "FLAT"))) { this.closing = true; try { this.step(); } finally { this.closing = false; } }
    return alive;
  }
  /* A deal closed by hand while the clock stands: it goes on, for four hours at the most, until the deal is out. Nothing new is opened meanwhile. */
  through(e) { if (this.purse.c.running || this.couple) return; for (let i = 0; i < 16 && e.broker.qty && this.step(); i += 1); }
  async run() {
    for (;;) {
      const t = Date.now();
      try {
        this.match();
        if (this.purse.c.running) {
          if (!this.trial) { for (const [s, e] of this.purse.engines) this.life(s, e); this.begin(); } else if (this.trial.key !== this.key()) this.trial.mixed = true;
          const until = this.now + Math.max(BASE, this.speed * DAY / 5); let on = true;
          while (on && this.now < until && Date.now() - t < 700 && this.purse.c.running) { on = this.step(); this.follow(); }
          this.error = null; if (!on) { this.purse.set({ running: false }); this.error = "История кончилась"; this.finish("до конца"); } else if (!this.purse.c.running) this.finish("деньги кончились");
          this.save(!this.purse.c.running);   // the end of a run is always written down
        } else if (this.couple) this.source(); else for (const [s, e] of this.purse.engines) if (!this.lives.has(s)) { this.life(s, e); await sleep(20); }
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
