/* The figures on the daily candles of every coin Bybit has had (tools/daily.mjs), the dead ones too. 2021-2023, then 2024-2026. */
import { DAY } from "./daily.mjs";
import { T0, load } from "./forge.mjs";
import { Eyes, NAMES } from "../core/figures.mjs";
import { deal, mean, surety } from "./figures.mjs";
const m = load(), top = Number(process.argv[2] || 150), set = JSON.parse(process.argv[3] || "{}"), cut = Math.round((Date.UTC(2024, 0, 1) - T0) / DAY), got = new Map(), put = (k, i, d) => { if (!d) return; if (!got.has(k)) got.set(k, []); got.get(k).push([i, Math.max(-3, d.r), d.pc]); };
const after = {}; const note = (k, i, x) => { (after[k] ||= []).push([i, x]); };
m.coins.forEach((c, n) => {
  const first = c.c.findIndex((x) => x > 0); if (first < 0) return; let last = c.c.length; while (last && !(c.c[last - 1] > 0)) last -= 1; const ks = []; for (let i = first; i < last; i += 1) if (c.c[i] > 0) ks.push({ t: i, o: c.o[i], h: c.h[i], l: c.l[i], c: c.c[i], v: c.v[i] / c.c[i] });
  const e = new Eyes(set); ks.forEach((k, i) => { const fs = e.add(k); if (!(m.rank[n][k.t] < top)) return; for (const f of fs) put(f.kind + f.side, k.t, deal(ks, i, f.side, f.stop, f.goal, 30)); if (i % 5 === 0) for (const s of [1, -1]) put("any" + s, k.t, deal(ks, i, s, k.c - s * 2 * e.a[i], k.c + s * 4 * e.a[i], 30)); if (ks[i + 7]) note(e.way, k.t, ks[i + 7].c / k.c - 1); });
});
// Deals of one week go together in all coins, so they are counted as one when it is asked how sure this is.
const weeks = (l) => { const w = new Map(); for (const [i, r] of l) { const k = Math.floor(i / 7); if (!w.has(k)) w.set(k, []); w.get(k).push(r); } return surety([...w.values()].map(mean)); };
const say = (l) => `${String(l.length).padStart(5)} верных ${String(Math.round(mean(l.map((x) => x[1] > 0)) * 100)).padStart(2)}% ${mean(l.map((x) => x[1])).toFixed(2).padStart(5)}R ${(mean(l.map((x) => x[2])) * 100).toFixed(1).padStart(5)}% увер. ${weeks(l).toFixed(1).padStart(4)}`;
for (const kind of ["any", ...Object.keys(NAMES)]) for (const s of [1, -1]) { const l = got.get(kind + s) || []; console.log((kind === "any" ? "просто так " + (s > 0 ? "вверх" : "вниз") : NAMES[kind][s > 0 ? 0 : 1]).padEnd(30), "2021-23:", say(l.filter((x) => x[0] < cut)), "| 2024-26:", say(l.filter((x) => x[0] >= cut))); }
for (const w of [1, 0, -1]) for (const [p, f] of [["2021-23", (x) => x[0] < cut], ["2024-26", (x) => x[0] >= cut]]) { const l = (after[w] || []).filter(f); console.log("тренд", w, p, "через неделю выше:", (mean(l.map((x) => x[1] > 0)) * 100).toFixed(1) + "%", "в среднем", (mean(l.map((x) => x[1])) * 100).toFixed(2) + "%", l.length); }
