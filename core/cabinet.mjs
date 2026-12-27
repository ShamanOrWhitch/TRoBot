import { WAYS, daysOf, knowledge, live, mood, Couple } from "./couple.mjs";
import { readSafe, writeSafe } from "./disk.mjs";
import { spare, whole as integer } from "./swap.mjs";
/* The owner's cabinet: the settings tried on play money are copied here, and by them the bot says what it would do now with
   the free tokens of the real wallet. It only says: an exchange goes on through swap.mjs, to the owner's signature. What lies
   in the positions of Orca is not touched. */
const DAY = 864e5, TAKEN = ["mode", "shape", "step", "sense", "away"], NAMES = ["POLIS", "ATLAS", "USDC"];
export const LEAST = 0.2, PART = 0.08;   // a smaller exchange is not worth a signature: in dollars, and as a part of the whole purse
/* The owner, 27.12.2026: "more divisions on the grid". A finer step alone changed nothing: every exchange below 8% of the purse was
   passed over. So the least exchange goes with the step: at 10% as it was, at 5% 2%, finer 1%, which is a
   wave of about 4% there and back, and never below four cents, where the fee of the net would be more than a hundredth. */
export const leastOf = (step) => step >= 0.08 ? { part: PART, sum: LEAST } : { part: step >= 0.04 ? 0.02 : 0.01, sum: 0.04 };
/** How the purse should be divided: [POLIS, ATLAS, USDC], together one. The way remembers its past, so the last year is lived through. */
export function aim(C, knows, now, ratio, c, days = 400) {
  if (c.mode === "hold") return null; const w = new Couple(), conf = { ...c, thin: false, fee: 0.003, atlas: 1000, polis: 0, even: true, mark: 0, take: "farm" }; for (let i = 1; i < C.length; i += 1) if (C[i].t + 9e5 > now - days * DAY && C[i].t + 9e5 <= now) live(w, C, i, knows, conf);
  const k = { ...knows(now, daysOf(c.sense), C.length), ratio }, share = (WAYS[c.mode] || WAYS.hold)(k, structuredClone(w.own), conf) ?? 0.5, inside = !c.cash || mood(k.last, k.mean, w.inside), usd = inside ? 0 : c.away ?? 1; return { parts: [(1 - usd) * share, (1 - usd) * (1 - share), usd], share, inside, mid: k.mid };
}
/** The one exchange that brings the purse nearest to its aim, or why there is none. have, prices: by POLIS, ATLAS, USDC. */
export function advise(have, prices, parts, most, { part = PART, sum: LOW = LEAST } = {}) {
  const worth = have.map((x, i) => x * prices[i]), all = worth.reduce((a, x) => a + x, 0); if (all < LOW * 2) return { all, why: "На кошельке слишком мало свободных монет" };
  const off = worth.map((x, i) => x - parts[i] * all), from = off.indexOf(Math.max(...off)), to = off.indexOf(Math.min(...off)), whole = Math.min(off[from], -off[to]); if (whole < Math.max(LOW, all * part)) return { all, why: "Монеты уже лежат как надо, менять нечего" };
  const sum = Math.min(whole, most), most1 = Math.min(spare(NAMES[from], have[from]), sum / prices[from]), amount = integer(NAMES[from]) ? Math.floor(most1) : Math.floor(most1 * 1e4) / 1e4; if (!(amount * prices[from] >= LOW * 0.9)) return { all, why: "Остался только неприкосновенный запас, менять нечего" }; return { all, from: NAMES[from], to: NAMES[to], amount, value: amount * prices[from], rest: whole - sum };
}
/** At what price the next exchange will come, upwards and downwards: the memory of the way is lived through once, then prices
    are tried one after another. */
export function ahead(C, knows, now, ratio, c, have, prices, most) {
  if (c.mode === "hold") return { up: null, down: null }; const w = new Couple(), conf = { ...c, thin: false, fee: 0.003, atlas: 1000, polis: 0, even: true, mark: 0, take: "farm" }; for (let i = 1; i < C.length; i += 1) if (C[i].t + 9e5 > now - 400 * DAY && C[i].t + 9e5 <= now) live(w, C, i, knows, conf);
  const k = knows(now, daysOf(c.sense), C.length), inside = !c.cash || mood(k.last, k.mean, w.inside), usd = inside ? 0 : c.away ?? 1, look = (dir) => { for (let i = 1; i <= 70; i += 1) { const r = ratio * 1.01 ** (dir * i), share = (WAYS[c.mode] || WAYS.hold)({ ...k, ratio: r, day: r, before: ratio }, structuredClone(w.own), conf) ?? 0.5, p = [prices[1] * r, prices[1], 1], a = advise(have, p, [(1 - usd) * share, (1 - usd) * (1 - share), usd], most, leastOf(c.step)); if (a.from) return { ratio: r, from: a.from, to: a.to, amount: a.amount }; } return null; };
  return { up: look(1), down: look(-1) };
}
export class Cabinet {
  constructor({ file, candles, now = Date.now }) { Object.assign(this, { file, candles, now, config: readSafe(file)?.config || null, seen: null }); }
  save() { writeSafe(this.file, JSON.stringify({ config: this.config })); this.seen = null; }
  /** Selling both for USDC is not copied: with real tokens it is switched on here, by hand. */
  copy(c) { if (!WAYS[c.mode]) throw Error("Этот режим не для POLIS/ATLAS. Выбери другой в ОФЛАЙНЕ"); this.config = { ...Object.fromEntries(TAKEN.map((k) => [k, c[k]])), cash: false, at: this.now() }; this.save(); }
  /** The way chosen by hand, from the Safe on the site; the rest of the settings stays. */
  way({ mode, step }) { if (!Object.hasOwn(WAYS, mode)) throw Error("Такой стратегии нет"); if (![0.01, 0.02, 0.03, 0.05, 0.1].includes(step)) throw Error("Шаг бывает 1, 2, 3, 5 или 10%"); this.config = { shape: "edge", sense: 0.75, away: 1, cash: false, ...this.config, mode, step, at: this.now() }; this.save(); }
  set({ cash }) { if (!this.config) throw Error("Сначала перенеси настройки"); if (typeof cash === "boolean") this.config.cash = cash; this.save(); }
  plan(purse, price, most) { const c = this.config; if (!c || !this.data || !price) return null; const ratio = price[0] / price[1], key = [Math.round(Math.log(ratio) * 200), Math.round(purse.POLIS), Math.round(purse.ATLAS / 10), c.at, c.cash].join(); if (this.planned?.key !== key || this.now() - this.planned.at > 1800000) try { this.planned = { key, at: this.now(), ...ahead(this.data.C, this.data.knows, this.now(), ratio, c, NAMES.map((n) => purse[n] || 0), [...price, 1], most) }; } catch { return null; } return { up: this.planned.up, down: this.planned.down }; }
  forget() { this.data = null; this.seen = null; }
  /** price: [POLIS, ATLAS] in dollars from the pools of now. */
  view(purse, price, limits) {
    const c = this.config; if (!c) return { config: null }; if (!(price?.[0] > 0) || !(price?.[1] > 0)) return { config: c, why: "Жду цену из сети" }; const ratio = price[0] / price[1], key = Math.round(Math.log(ratio) * 500), now = this.now();
    try { if (!this.data) { const C = this.candles(); if (!(C[0]?.v > 0)) return { config: c, why: "Нет истории пары: в ОФЛАЙНЕ нажми ОБНОВИТЬ ИСТОРИЮ" }; this.data = { C, knows: knowledge(C) }; } if (!this.seen || this.seen.key !== key || now - this.seen.at > 600000) this.seen = { key, at: now, aim: aim(this.data.C, this.data.knows, now, ratio, c) }; } catch (e) { return { config: c, why: "Не посчитал: " + e.message }; }
    const old = now - this.data.C.at(-1).t; if (old > 2 * DAY) return { config: c, ratio, why: "История пары отстала на " + Math.round(old / DAY) + " дн., совета не даю" }; const a = this.seen.aim; if (!a) return { config: c, ratio, why: "ДЕРЖИ: менять ничего не надо" };
    return { config: c, ratio, mid: a.mid, inside: a.inside, parts: a.parts, ...advise(NAMES.map((n) => purse[n] || 0), [...price, 1], a.parts, limits.one, leastOf(c.step)) };
  }
}
