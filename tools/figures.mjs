/* Which of the figures earn? Every figure on every coin is a deal: in at the next opening, out at its stop, at its goal
   or after `hold` candles, commissions paid, the worst first. In R: 1 is what the stop would have cost.
   "Просто так" is the same deal at any candle, without a figure: a figure must be better than that. */
import { fileURLToPath } from "node:url";
import { History, gather } from "../core/history.mjs";
import { Eyes, NAMES } from "../core/figures.mjs";
import { COINS } from "./history.mjs";
const h = new History(fileURLToPath(new URL("../data/history", import.meta.url))), COST = 0.0021, SPLIT = Date.UTC(2025, 6, 1), HALF = Date.UTC(2024, 0, 1);
export function deal(ks, i, side, stop, goal, hold = 48) {
  const o = ks[i + 1]; if (!o) return null; const from = o.o, risk = (from - stop) * side; if (risk < from * 0.002 || (goal - from) * side <= 0) return null;
  const end = (p, j) => ({ r: ((p - from) * side - from * COST) / risk, pc: (p / from - 1) * side - COST, n: j - i });
  for (let j = i + 1; j < Math.min(ks.length, i + 1 + hold); j += 1) { const k = ks[j]; if (side > 0 ? k.l <= stop : k.h >= stop) return end(side > 0 ? Math.min(stop, k.o) : Math.max(stop, k.o), j); if (side > 0 ? k.h > goal : k.l < goal) return end(goal, j); }
  const j = Math.min(ks.length - 1, i + hold); return end(ks[j].c, j);
}
export const mean = (l) => l.reduce((a, x) => a + x, 0) / (l.length || 1);
export const surety = (l) => { const m = mean(l), s = Math.sqrt(mean(l.map((x) => (x - m) ** 2)) / (l.length || 1)); return s ? m / s : 0; };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const exam = process.argv[3] === "exam", tf = Number(process.argv[2] || 240), set = JSON.parse(process.argv[4] || "{}"), got = new Map(), ways = { "1": [], "0": [], "-1": [] }; const put = (k, t, d) => { if (!d) return; if (!got.has(k)) got.set(k, []); got.get(k).push([t, d]); };
  for (const s of COINS) { const ks = gather(h.candles(s), tf * 6e4).filter((k) => exam || k.t < SPLIT), e = new Eyes(set); ks.forEach((k, i) => { for (const f of e.add(k)) if (!exam || k.t >= SPLIT) put(f.kind + f.side, k.t, deal(ks, i, f.side, f.stop, f.goal)); if (exam && k.t < SPLIT) return; if (i > 60 && i % 7 === 0) for (const side of [1, -1]) put("any" + side, k.t, deal(ks, i, side, k.c - side * 2 * e.a[i], k.c + side * 4 * e.a[i])); const n = Math.round(1440 / tf) || 1; if (i % n === 0 && ks[i + n]) ways[e.way].push(ks[i + n].c / k.c - 1); }); }
  console.log("свечи", tf, "мин", exam ? "экзамен с 07.2025" : "до 07.2025"); const say = (l) => `${String(l.length).padStart(5)} сделок, верных ${(mean(l.map((d) => d.r > 0)) * 100).toFixed(0)}%, средняя ${mean(l.map((d) => d.r)).toFixed(2).padStart(5)}R ${(mean(l.map((d) => d.pc)) * 100).toFixed(2).padStart(5)}%, уверенность ${surety(l.map((d) => d.r)).toFixed(1).padStart(4)}`;
  for (const kind of ["any", ...Object.keys(NAMES)]) for (const side of [1, -1]) { const l = got.get(kind + side) || []; if (!l.length) continue; const a = l.filter(([t]) => t < HALF).map((x) => x[1].r), b = l.filter(([t]) => t >= HALF).map((x) => x[1].r); console.log((kind === "any" ? "просто так " + (side > 0 ? "вверх" : "вниз") : NAMES[kind][side > 0 ? 0 : 1]).padEnd(30), say(l.map((x) => x[1])), exam ? "" : "| половины " + mean(a).toFixed(2) + " " + mean(b).toFixed(2)); }
  console.log("после дня с трендом: вверх", (mean(ways[1]) * 100).toFixed(2) + "%", ways[1].length, "| нет", (mean(ways[0]) * 100).toFixed(2) + "%", ways[0].length, "| вниз", (mean(ways[-1]) * 100).toFixed(2) + "%", ways[-1].length);
}
