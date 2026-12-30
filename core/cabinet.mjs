import { CANAL, EXTRA, WAYS, daysOf, knowledge, leastPart, live, mood, shareOf, Couple } from "./couple.mjs";
import { readSafe, writeSafe } from "./disk.mjs";
import { spare, whole as integer } from "./swap.mjs";
/* The owner's cabinet: the settings tried on play money are copied here, and by them the bot says what it would do now with
   the free tokens of the real wallet. It only says: an exchange goes on through swap.mjs, to the owner's signature. What lies
   in the positions of Orca is not touched. */
const DAY = 864e5, STEPS = [0.01, 0.02, 0.03, 0.05, 0.1], PARTS = [0.01, 0.02, 0.04, 0.08], TAKEN = ["mode", "shape", "step", "sense", "away"], NAMES = ["POLIS", "ATLAS", "USDC"];
export const LEAST = 0.2, PART = 0.08;   // a smaller exchange is not worth a signature: in dollars, and as a part of the whole purse
/* The owner, 27.12.2026: "more divisions on the grid". A finer step alone changed nothing: every exchange below 8% of the purse was
   passed over. So the least exchange goes with the step: at 10% as it was, at 5% 2%, finer 1%, which is a
   wave of about 4% there and back, and never below four cents, where the fee of the net would be more than a hundredth. */
export const leastOf = (step, own) => { const part = own || leastPart(step); return { part, sum: part >= PART ? LEAST : 0.04 }; };
/** The middle of all the years, or the owner's own: with it all the lines of the grid and both limits move. */
export const seen = (knows, c) => c.mid > 0 ? (...at) => ({ ...knows(...at), mid: c.mid }) : knows;
/** The year behind with these settings and the rules of the real Trobot: how many more tokens than untouched, and how many exchanges. */
export function tried(C, knows, c, money = 20, days = 365) {
  const K = seen(knows, c), low = leastOf(c.step, c.least), own = {}, from = C.at(-1).t - days * DAY; let w = null, first = null, swaps = 0;
  for (let i = 1; i < C.length; i += 1) {
    if (C[i].t < from - 40 * DAY) continue; const share = shareOf(K(C[i].t + 9e5, daysOf(c.sense), i), own, c), A = C[i].v, P = C[i].c * A; if (C[i].t < from || share === null && w) continue;
    if (!w) { const part = share ?? 0.5; w = [money * part / P, money * (1 - part) / A]; first = [...w]; continue; } const has = w[0] * P, all = has + w[1] * A, move = share * all - has, sum = Math.abs(move); if (sum < Math.max(low.sum, all * low.part)) continue;
    const got = sum * 0.997 - 0.0004; if (move > 0) { w[0] += got / P; w[1] -= sum / A; } else { w[0] -= sum / P; w[1] += got / A; } swaps += 1;
  }
  const A = C.at(-1).v, P = C.at(-1).c * A; return w ? { times: (w[0] * P + w[1] * A) / (first[0] * P + first[1] * A), swaps } : null;
}
/** How the purse should be divided: [POLIS, ATLAS, USDC], together one. The way remembers its past, so the last year is lived through. */
const minute = (k) => ({ ...k, canal: k.canal && ((n) => k.canal(n, true)) }), still = (c) => c.mode === "hold" && !c.canal;
export function aim(C, knows, now, ratio, c, days = 400) {
  if (still(c)) return null; const w = new Couple(), conf = { ...c, thin: false, fee: 0.003, atlas: 1000, polis: 0, even: true, mark: 0, take: "farm" }; for (let i = 1; i < C.length; i += 1) if (C[i].t + 9e5 > now - days * DAY && C[i].t + 9e5 <= now) live(w, C, i, seen(knows, c), conf);
  const k = { ...minute(seen(knows, c)(now, daysOf(c.sense), C.length)), ratio }, own = structuredClone(w.own), share = shareOf(k, own, conf) ?? 0.5, line = c.canal ? k.canal?.(c.bars || 42) : null, inside = !c.cash || mood(k.last, k.mean, w.inside), usd = inside ? 0 : c.away ?? 1; return { parts: [(1 - usd) * share, (1 - usd) * (1 - share), usd], share, inside, mid: k.mid, canal: line ? { low: line[0], high: line[1], part: c.canal, bars: c.bars || 42, side: own.canal ?? 0.5 } : null, extra: c.extra ? own.extra?.e || null : null };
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
  if (still(c)) return { up: null, down: null }; const w = new Couple(), conf = { ...c, thin: false, fee: 0.003, atlas: 1000, polis: 0, even: true, mark: 0, take: "farm" }; for (let i = 1; i < C.length; i += 1) if (C[i].t + 9e5 > now - 400 * DAY && C[i].t + 9e5 <= now) live(w, C, i, seen(knows, c), conf);
  const k = minute(seen(knows, c)(now, daysOf(c.sense), C.length)), inside = !c.cash || mood(k.last, k.mean, w.inside), usd = inside ? 0 : c.away ?? 1, look = (dir) => { for (let i = 1; i <= 70; i += 1) { const r = ratio * 1.01 ** (dir * i), share = shareOf({ ...k, ratio: r, day: r, before: ratio }, structuredClone(w.own), conf) ?? 0.5, p = [prices[1] * r, prices[1], 1], a = advise(have, p, [(1 - usd) * share, (1 - usd) * (1 - share), usd], most, leastOf(c.step, c.least)); if (a.from) return { ratio: r, from: a.from, to: a.to, amount: a.amount }; } return null; };
  return { up: look(1), down: look(-1) };
}
export class Cabinet {
  constructor({ file, candles, now = Date.now }) { Object.assign(this, { file, candles, now, config: readSafe(file)?.config || null, seen: null }); }
  save() { writeSafe(this.file, JSON.stringify({ config: this.config })); this.seen = null; }
  /** Selling both for USDC is not copied: with real tokens it is switched on here, by hand. */
  copy(c) { if (!WAYS[c.mode]) throw Error("Этот режим не для POLIS/ATLAS. Выбери другой в ОФЛАЙНЕ"); this.config = { ...Object.fromEntries(TAKEN.map((k) => [k, c[k]])), cash: false, at: this.now() }; this.save(); }
  /** The way chosen by hand, from the Safe on the site; the rest of the settings stays. */
  wayOf(o) {
    const base = { mode: "auto", step: 0.1, shape: "edge", sense: 0.75, away: 1, cash: false, ...this.config }, c = { ...base }; delete c.first; for (const k of ["mode", "step", "shape"]) if (o[k] !== undefined) c[k] = o[k];
    if (!Object.hasOwn(WAYS, c.mode)) throw Error("Такой стратегии нет"); if (!STEPS.includes(c.step)) throw Error("Шаг бывает 1, 2, 3, 5 или 10%"); if (!["edge", "even"].includes(c.shape)) throw Error("Такой раскладки нет");
    // Listened to at once: from the minute it was pressed, or the other coin was named.
    if (o.bold !== undefined) { if (o.bold === true) c.bold = true; else { delete c.bold; delete c.boldAt; } } if (c.bold && (!this.config?.bold || this.config.mode !== c.mode || !c.boldAt)) c.boldAt = this.now();
    // The part that plays by what happens now, and what the owner sees himself. The real robot begins without them.
    if (o.extra !== undefined) { if (!o.extra) delete c.extra; else if (!EXTRA.parts.includes(o.extra)) throw Error("Дополнительной части можно дать 10, 20, 30 или 50% монет"); else c.extra = o.extra; }
    if (o.sight !== undefined) { if (!o.sight || o.sight === "none") delete c.sight; else if (!["polis", "atlas"].includes(o.sight)) throw Error("Растёт POLIS или ATLAS"); else c.sight = o.sight; } for (const n of ["double", "fade", "leap"]) if (o[n] !== undefined) c[n] = o[n] === true;
    // An empty field gives it back to the Trobot.
    if (o.least !== undefined) { if (!o.least) delete c.least; else if (!PARTS.includes(o.least)) throw Error("Наименьший обмен бывает 1, 2, 4 или 8%"); else c.least = o.least; }
    if (o.mid !== undefined) { if (!o.mid) delete c.mid; else if (!(o.mid >= 20 && o.mid <= 400)) throw Error("Середина бывает от 20 до 400 ATLAS за POLIS"); else c.mid = o.mid; }
    if (o.canal !== undefined) { if (!o.canal) { delete c.canal; delete c.bars; } else if (!CANAL.parts.includes(o.canal)) throw Error("Каналу можно дать 10, 20, 30 или 50% монет"); else c.canal = o.canal; }
    if (o.bars !== undefined && c.canal) { if (!CANAL.bars.includes(o.bars)) throw Error("Канал меряют по 4, 12, 24, 42 или 84 свечам"); c.bars = o.bars; } return c;
  }
  way(o) { this.config = { ...this.wayOf(o), at: this.now() }; this.save(); }
  /** What it would be with other settings: the next exchanges and the year behind, beside those that stand now. Nothing is changed. */
  trial(o, purse, price, most) {
    this.load(); if (!this.data) throw Error("Нет истории пары"); if (!(price?.[1] > 0)) throw Error("Жду цену из сети"); const c = this.wayOf(o), { C, knows } = this.data, now = this.now(), money = NAMES.reduce((a, n, i) => a + (purse[n] || 0) * [...price, 1][i], 0), next = ahead(C, knows, now, price[0] / price[1], c, NAMES.map((n) => purse[n] || 0), [...price, 1], most);
    return { ...next, year: tried(C, knows, c, Math.max(1, money)), was: this.config ? tried(C, knows, this.config, Math.max(1, money)) : null };
  }
  /** Looks for the settings itself: every step and both layouts of the grid, by the year, the half and the quarter behind together, so that
      one lucky stretch does not decide. The way and the middle are not touched. It only says; setting is the owner's. */
  best(purse, price) {
    this.load(); if (!this.data) throw Error("Нет истории пары"); if (!(price?.[1] > 0)) throw Error("Жду цену из сети"); const { C, knows } = this.data, money = Math.max(1, NAMES.reduce((a, n, i) => a + (purse[n] || 0) * [...price, 1][i], 0)), base = this.wayOf({ least: null }), list = [];
    for (const step of STEPS) for (const shape of ["edge", "even"]) for (const [canal, bars] of [[0, 42], [0.3, 24], [0.3, 42]]) { const c = { ...base, step, shape, canal, bars }, runs = [365, 180, 90].map((d) => tried(C, knows, c, money, d)); if (runs.every(Boolean)) list.push({ config: { mode: c.mode, step, shape, least: null, mid: c.mid || null, canal, bars }, score: runs.reduce((a, x) => a + Math.log(x.times), 0) }); }
    if (!list.length) throw Error("Для этого режима подбирать нечего"); return list.sort((a, b) => b.score - a.score)[0];
  }
  load() { if (this.data) return; const C = this.candles(); if (C[0]?.v > 0) this.data = { C, knows: knowledge(C) }; }
  set({ cash }) { if (!this.config) throw Error("Сначала перенеси настройки"); if (typeof cash === "boolean") this.config.cash = cash; this.save(); }
  plan(purse, price, most) { const c = this.config; if (!c || !this.data || !price) return null; const ratio = price[0] / price[1], key = [Math.round(Math.log(ratio) * 200), Math.round(purse.POLIS), Math.round(purse.ATLAS / 10), c.at, c.cash].join(); if (this.planned?.key !== key || this.now() - this.planned.at > 1800000) try { this.planned = { key, at: this.now(), ...ahead(this.data.C, this.data.knows, this.now(), ratio, c, NAMES.map((n) => purse[n] || 0), [...price, 1], most) }; } catch { return null; } return { up: this.planned.up, down: this.planned.down }; }
  forget() { this.data = null; this.seen = null; }
  /** price: [POLIS, ATLAS] in dollars from the pools of now. */
  view(purse, price, limits) {
    const c = this.config; if (!c) return { config: null }; if (!(price?.[0] > 0) || !(price?.[1] > 0)) return { config: c, why: "Жду цену из сети" }; const ratio = price[0] / price[1], key = Math.round(Math.log(ratio) * 500), now = this.now();
    try { if (!this.data) { const C = this.candles(); if (!(C[0]?.v > 0)) return { config: c, why: "Нет истории пары: в ОФЛАЙНЕ нажми ОБНОВИТЬ ИСТОРИЮ" }; this.data = { C, knows: knowledge(C) }; } if (!this.seen || this.seen.key !== key || now - this.seen.at > 600000) this.seen = { key, at: now, aim: aim(this.data.C, this.data.knows, now, ratio, c) }; } catch (e) { return { config: c, why: "Не посчитал: " + e.message }; }
    const old = now - this.data.C.at(-1).t; if (old > 2 * DAY) return { config: c, ratio, why: "История пары отстала на " + Math.round(old / DAY) + " дн., совета не даю" }; const a = this.seen.aim; if (!a) return { config: c, ratio, why: "ДЕРЖИ: менять ничего не надо" };
    return { config: c, ratio, mid: a.mid, canal: a.canal, extra: a.extra, inside: a.inside, parts: a.parts, ...advise(NAMES.map((n) => purse[n] || 0), [...price, 1], a.parts, limits.one, leastOf(c.step, c.least)) };
  }
}
