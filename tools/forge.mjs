/* The forge: many rules over all coins of Bybit, the dead ones too, day by day. Weights are known at the close of a day
   and work the next one. What is chosen, is chosen on 2021-2023; 2024-2026 is looked at once, for what was chosen. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DAY, dailyDir } from "./daily.mjs";
export const COST = 0.0011, T0 = Date.UTC(2020, 2, 25), OLD = [Date.UTC(2021, 0, 1), Date.UTC(2024, 0, 1)], NEW = [Date.UTC(2024, 0, 1), Date.UTC(2026, 11, 25)];
const NOT = /^(USDC|USTC?|BUSD|DAI|TUSD|USDE|FDUSD|USD1|PAXG|XAUT|USDD|PYUSD|RLUSD|USDY|EUR|GBP).*USDT$/;
export function load(last = NEW[1]) {
  const D = Math.round((last - T0) / DAY), coins = [];
  for (const c of JSON.parse(readFileSync(join(dailyDir, "coins.json"), "utf8"))) {
    const p = join(dailyDir, c.symbol + ".json"); if (NOT.test(c.symbol) || !existsSync(p)) continue;
    const { bars, pay } = JSON.parse(readFileSync(p, "utf8")); if (!pay || bars.length < 60) continue;
    const x = { ...c, o: new Float64Array(D).fill(NaN), h: new Float64Array(D).fill(NaN), l: new Float64Array(D).fill(NaN), c: new Float64Array(D).fill(NaN), v: new Float64Array(D), f: new Float64Array(D) };
    for (const [t, o, h, l, cl, v] of bars) { const i = Math.round((t - T0) / DAY); if (i < 0 || i >= D) continue; x.o[i] = o; x.h[i] = h; x.l[i] = l; x.c[i] = cl; x.v[i] = v; x.f[i] = pay[Math.floor(t / DAY)] || 0; }
    // r: the return of the day; vol: the usual jump of a day over 30 days; turn: the usual turnover.
    x.r = new Float64Array(D); x.vol = new Float64Array(D).fill(NaN); x.turn = new Float64Array(D); x.age = new Int32Array(D);
    for (let i = 1; i < D; i += 1) { x.r[i] = x.c[i] / x.c[i - 1] - 1 || 0; x.age[i] = x.c[i] > 0 ? x.age[i - 1] + 1 : 0; if (x.age[i] >= 30) { let s = 0; for (let k = i - 29; k <= i; k += 1) s += x.r[k] ** 2; x.vol[i] = Math.sqrt(s / 30); x.turn[i] = [...x.v.subarray(i - 29, i + 1)].sort((a, b) => a - b)[15]; } }
    coins.push(x);
  }
  // Who may be traded on a day: the biggest by turnover, as it was known then.
  const rank = coins.map(() => new Int32Array(D).fill(1e6));
  for (let i = 0; i < D; i += 1) coins.map((c, n) => [n, c.age[i] >= 60 && c.turn[i] > 3e6 && c.vol[i] > 0.008 ? c.turn[i] : 0]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).forEach(([n], k) => { rank[n][i] = k; });
  return { D, coins, rank };
}
export const day = (t) => Math.round((t - T0) / DAY);
const avg = (a, i, n) => { let s = 0; for (let k = i - n + 1; k <= i; k += 1) s += a[k]; return s / n; };
/* Signals, one number a day for a coin, about -1..1. */
export const SIGNALS = {
  ma: (c, i, n) => c.age[i] > n ? Math.sign(c.c[i] / avg(c.c, i, n) - 1) : 0,
  move: (c, i, n) => c.age[i] > n ? Math.max(-1, Math.min(1, Math.log(c.c[i] / c.c[i - n]) / (c.vol[i] * Math.sqrt(n)))) : 0,
};
/* Turns signals into weights. raw(n, i): a signal of coin n; top: how many of the biggest coins; cross: only the
   difference between the coins counts, not where all go; target: the usual jump of the whole purse in a year. */
export function weights(m, raw, { top = 30, cross = 0, pick = 0, every = 1, from = 0 } = {}) {
  const W = m.coins.map(() => new Float64Array(m.D)); let last = null;
  for (let i = Math.max(260, from); i < m.D; i += 1) {
    if (last !== null && (i - last) % every) { m.coins.forEach((c, n) => { W[n][i] = c.c[i] > 0 ? W[n][i - 1] : 0; }); continue; }
    last ??= i; let list = []; m.coins.forEach((c, n) => { if (m.rank[n][i] < top) { const s = raw(c, i, n); if (Number.isFinite(s)) list.push([n, s, c.vol[i]]); } });
    if (!list.length) continue;
    if (cross) { const o = [...list].sort((a, b) => a[1] - b[1]), k = pick || Math.max(2, Math.floor(o.length / 4)); if (o.length < 2 * k) continue; list = [...o.slice(0, k).map((x) => [x[0], -1, x[2]]), ...o.slice(-k).map((x) => [x[0], 1, x[2]])]; }
    for (const [n, s, v] of list) W[n][i] = s * 0.02 / Math.max(v, 0.015) / list.length;
  }
  return W;
}
// The days of a purse with these weights, before leverage. Costs are paid for what is changed.
export function days(m, W, from, to, cost = COST) {
  const out = new Float64Array(to - from);
  for (let i = from; i < to; i += 1) { let p = 0; for (let n = 0; n < m.coins.length; n += 1) { const w = W[n][i - 1], b = i > 1 ? W[n][i - 2] : 0; if (!w && !b) continue; const c = m.coins[n]; p += w * (c.r[i] - c.f[i]) - Math.abs(w - b) * cost; } out[i - from] = p; }
  return out;
}
export function stat(r) { let s = 0, q = 0, e = 0, top = 0, fall = 0; for (const x of r) { s += x; q += x * x; e += x; top = Math.max(top, e); fall = Math.max(fall, top - e); } const n = r.length, sd = Math.sqrt(q / n - (s / n) ** 2); return { sharp: s / n / sd * Math.sqrt(365), year: s / n * 365, reach: sd * Math.sqrt(365), fall }; }
export const mix = (m, list) => m.coins.map((_, n) => { const o = new Float64Array(m.D); for (const [W, k] of list) for (let i = 0; i < m.D; i += 1) o[i] += W[n][i] * k; return o; });
/* The life of one account with these weights and a leverage. A coin is bought only if the exchange would take such an
   order (5 USDT and its smallest lot); all positions together are not worth more than lever × money. During the day every
   position goes to its worst price at once: if then too little is left, the exchange takes all. save: this part of every
   new profit is put aside and is not traded any more; the goal counts both. stop: a day may lose this part of the money,
   then everything is closed till the next day, a little worse than planned. */
export function account(m, W, start, { money = 20, lever = 3, boost = 1, goal = 100, span = 365, save = 0, stop = 0, cost = COST, hold = 0.2 } = {}) {
  const pos = new Float64Array(m.coins.length); let e = money, box = 0, top = money, peak = money, fall = 0, low = money;
  const end = Math.min(m.D, start + span); let doubled = 0;
  for (let i = start; i < end; i += 1) {
    let sum = 0; const want = []; for (let n = 0; n < pos.length; n += 1) { const w = W[n][i - 1]; if (w || pos[n]) { want.push([n, w]); sum += Math.abs(w); } }
    const k = Math.min(boost, sum ? lever / sum : 0); let profit = 0, worst = 0, used = 0, paid = 0;
    for (const [n, w] of want) {
      const c = m.coins[n], price = c.c[i - 1]; let size = 0;
      if (c.c[i] > 0) { const qty = Math.floor(Math.abs(w) * k * e / price / c.step + 1e-9) * c.step; if (qty >= c.min && qty * price >= 5) size = Math.sign(w) * qty * price; }
      const old = pos[n]; if (size && Math.sign(size) === Math.sign(old) && Math.abs(size - old) < Math.max(5, Math.abs(old) * hold)) size = old;
      paid += Math.abs(size - old) * cost; profit += size * (c.r[i] - c.f[i]); if (size) worst += size * ((size > 0 ? c.l[i] : c.h[i]) / price - 1); used += Math.abs(size); pos[n] = size * (1 + c.r[i]);
    }
    if (stop && worst < -stop * e) { profit = -stop * e * 1.1 - used * cost; pos.fill(0); }
    else if (e + worst - paid <= used * 0.01) return { end: "zero", days: i - start + 1, money: box, fall: 1, doubled };
    e += profit - paid;
    if (save && e > top) { const x = (e - top) * save; e -= x; box += x; top = e; }
    const all = e + box; peak = Math.max(peak, all); fall = Math.max(fall, 1 - all / peak); low = Math.min(low, all); if (!doubled && all >= 2 * money) doubled = i - start + 1;
    if (all >= goal) return { end: "goal", days: i - start + 1, money: all, fall, doubled };
    if (e < 5) return { end: "zero", days: i - start + 1, money: all, fall, doubled };
  }
  return { end: "time", days: end - start, money: e + box, fall, doubled };
}
