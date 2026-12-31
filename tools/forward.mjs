/* The honest exam (the owner, 31.12.2026: "ты можешь знать только то, что было в прошлом, до того момента, в котором сейчас идёт график").
   node tools/forward.mjs run COIN VARIANT   one coin, one way of play over the whole history, the money at every half-year is written down
   node tools/forward.mjs peek COIN          the same stretch with the future there and with the future cut off: every fill must be the same
   node tools/forward.mjs exam               each coin chooses its way by the half-years behind it only and plays the next one with it */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { History } from "../core/history.mjs";
import { Offline } from "../core/offline.mjs";
const [, , what, coin, variant] = process.argv, OUT = "data/lab-forward.txt", BASE = { funds: 100, mode: "auto", rule: true, soft: false, twin: false, knives: 0, buyers: 0, shapes: 0, whole: false, lever: 5, maxLoss: 0.3, outof: 3, pull: 4, goals: 3, fall: 240, frame: 240, into: 4, under: 1, gap: 0.035 };
export const WAYS = { "сразу": { into: 1, gap: 0 }, "сразу 3,5%": { into: 1 }, "лесенка": { gap: 0 }, "лесенка 3,5%": {}, "лесенка, дальний стоп": { under: 2 }, "лесенка 3,5%, дневной уровень": { frame: 1440 } };
const MARKS = ["2022-10-01", "2023-01-01", "2023-07-01", "2024-01-01", "2024-07-01", "2025-01-01", "2025-07-01", "2026-01-01", "2026-07-01", "2026-12-20"].map((d) => Date.parse(d));
/** A history that ends at a moment: what came later is not in it at all. */
export class Cut { constructor(h, end) { this.h = h; this.end = end; this.kept = new Map(); } candles(s) { if (!this.kept.has(s)) this.kept.set(s, this.h.candles(s).filter((k) => k.t < this.end)); return this.kept.get(s); } years(s) { return (this.h.years?.(s) || []).filter((k) => k.t < this.end); } info(s) { const i = this.h.info(s); return { ...i, funding: (i.funding || []).filter((f) => f[0] < this.end) }; } has(s) { return this.h.has(s); } start(s) { return this.h.start(s); } get coins() { return this.h.coins; } }
const play = (h, s, patch, from, log) => { const w = new Offline(h, { coins: [s], config: { ...BASE, symbol: s, ...patch }, now: from }, log || (() => {}), () => {}); w.purse.set({ running: true }); return w; };
if (what === "run") {
  const s = coin + "USDT", key = coin + "|" + variant + "|"; if (existsSync(OUT) && readFileSync(OUT, "utf8").includes(key)) process.exit(0); const w = play(new History("data/history"), s, WAYS[variant], MARKS[0]), money = [100]; let i = 1;
  while (i < MARKS.length) { const more = w.step(); while (i < MARKS.length && (w.now >= MARKS[i] || !more)) { money.push(w.purse.equity()); i += 1; } if (!w.purse.c.running) w.purse.set({ running: true, funds: Math.max(5, w.purse.c.funds) }); }
  appendFileSync(OUT, key + money.map((x) => x.toFixed(2)).join(",") + "\n"); console.log(key, money.map((x) => x.toFixed(0)).join(" "));
}
if (what === "peek") {
  const s = coin + "USDT", h = new History("data/history"), from = Date.parse("2025-03-01"), end = Date.parse("2025-06-15"), fills = (hist) => { const l = [], w = play(hist, s, {}, from, (e) => { if (e.event === "fill") l.push([e.side, e.price, e.qty, e.role].join(" ")); }); while (w.now < end - 9e5 && w.step()); return l; }, a = fills(h), b = fills(new Cut(h, end)); let k = 0; while (k < a.length && a[k] === b[k]) k += 1;
  console.log(coin, "сделок с будущим", a.length, "без будущего", b.length, a.length === b.length && k === a.length ? "ОДИНАКОВО, вправо не смотрит" : "РАЗНОЕ с " + k + ": " + a[k] + " / " + b[k]);
}
if (what === "exam") {
  const all = {}; for (const l of readFileSync(OUT, "utf8").trim().split("\n")) { const [c, v, m] = l.split("|"); (all[c] ||= {})[v] = m.split(",").map(Number); } const coins = Object.keys(all), n = MARKS.length - 1, grow = (m, i) => Math.max(0.01, m[i + 1] / Math.max(1, m[i])), P = (x) => ((x - 1) * 100).toFixed(0).padStart(5) + "%", names = Object.keys(WAYS), sum = {}, rows = [];
  for (const c of coins) { let own = 1, best = 1, picks = []; const fix = Object.fromEntries(names.map((v) => [v, 1]));
    for (let i = 3; i < n; i += 1) { const past = (v) => { let x = 1; for (let j = 0; j < i; j += 1) x *= grow(all[c][v], j); return x; }, pick = names.reduce((a, b) => past(b) > past(a) ? b : a); own *= grow(all[c][pick], i); best *= Math.max(...names.map((v) => grow(all[c][v], i))); picks.push(names.indexOf(pick) + 1); for (const v of names) fix[v] *= grow(all[c][v], i); }
    rows.push([c, own, best, fix, picks]); }
  console.log("С 01.2024, каждое полугодие способ выбран только по прошлому монеты. Способы: " + names.map((v, i) => i + 1 + " " + v).join(", ")); for (const [c, own, best, fix, picks] of rows) console.log(c.padEnd(5), "по прошлому", P(own), "| с подглядыванием", P(best), "|", names.map((v) => P(fix[v])).join(" "), "| выбирал", picks.join(""));
  const mean = (f) => rows.reduce((a, r) => a + f(r), 0) / rows.length; console.log("ВМЕСТЕ".padEnd(5), "по прошлому", P(mean((r) => r[1])), "| с подглядыванием", P(mean((r) => r[2])), "|", names.map((v) => P(mean((r) => r[3][v]))).join(" "));
}
