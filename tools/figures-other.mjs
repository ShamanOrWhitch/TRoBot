/* The honest exam of the two figures the bot trades: 4-hour candles of all the other coins, the dead ones too, nothing
   chosen by them. A coin counts on the days when it was among the `top` by turnover. First run downloads (no key). */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Bybit } from "../core/bybit.mjs";
import { TRADED, compass } from "../core/engine.mjs";
import { Eyes } from "../core/figures.mjs";
import { DAY, dailyDir } from "./daily.mjs";
import { T0, load } from "./forge.mjs";
import { deal, mean, surety } from "./figures.mjs";
import { COINS } from "./history.mjs";
const m = load(), top = Number(process.argv[2] || 60), H4 = 144e5, api = new Bybit(), awake = setInterval(() => {}, 1000), got = [], base = [];
const list = m.coins.map((c, n) => [c, n]).filter(([c, n]) => !COINS.includes(c.symbol) && m.rank[n].some((r) => r < top)); console.log("монет", list.length, "из них умерших", list.filter(([c]) => c.dead).length);
const again = async (f, n = 5) => { for (let i = 1; ; i += 1) try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise((r) => setTimeout(r, 700 * i)); } };
const q = [...list], until = Date.now() + Number(process.argv[3] || 80) * 1000; let left = 0;
await Promise.all(Array.from({ length: 10 }, async () => { for (let x; (x = q.shift());) { const [c, n] = x, path = join(dailyDir, c.symbol + "-240.json"); if (existsSync(path)) continue; if (Date.now() > until) { left += 1; continue; } const bars = [], a = Math.floor(c.born / DAY) * DAY, b = c.dead || Date.UTC(2026, 11, 25); for (let t = a; t < b; t += 1000 * H4) bars.push(...await again(() => api.klines(c.symbol, "240", t, Math.min(b, t + 1000 * H4) - 1))); writeFileSync(path, JSON.stringify(bars.map((k) => [k.t, k.o, k.h, k.l, k.c, k.v]))); } })); clearInterval(awake);
if (left) { console.log("ещё не скачано", left, "— запусти снова"); process.exit(0); }
for (const [c, n] of list) {
  const ks = JSON.parse(readFileSync(join(dailyDir, c.symbol + "-240.json"), "utf8")).map(([t, o, h, l, cl, v]) => ({ t, o, h, l, c: cl, v })), days = [], e = new Eyes(); let old, way = "wait", at = -1;
  ks.forEach((k, i) => {
    const d = Math.floor(k.t / DAY); if (d !== at) { if (days.length > 30) { const w = compass(days.slice(-201), 0.8, old); old = w.mode; way = w.mode; } at = d; days.push({ c: k.c }); } else days.at(-1).c = k.c;
    const fs = e.add(k), r = m.rank[n][Math.min(m.D - 1, Math.round((k.t - T0) / DAY) - 1)]; if (!(r < top) || !TRADED[way]) return; const [kind, side] = TRADED[way];
    for (const f of fs) if (f.kind === kind && f.side === side) { const x = deal(ks, i, side, f.stop, f.goal); if (x) got.push([k.t, kind, x.r]); }
    if (i % 11 === 0) { const x = deal(ks, i, side, k.c - side * 2 * e.a[i], k.c + side * 4 * e.a[i]); if (x) base.push([k.t, kind, x.r]); }
  });
}
/* What a year of twenty dollars looks like with these deals, not with those of the ten coins the rule was found on: about
   22 deals a year, drawn by chance, each may lose the "risk" of the money. For core/odds.mjs. */
if (process.argv[4] === "write") {
  let s = 1; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647, pool = got.map((x) => x[2]), rows = {}, N = 20000, mid = (l) => l.sort((a, b) => a - b)[l.length >> 1], pc = (x) => Math.round(x / N * 100);
  for (const risk of [0.02, 0.05, 0.1, 0.15, 0.2, 0.3]) {
    let goal = 0, twice = 0, half = 0; const ends = [], falls = [];
    for (let n = 0; n < N; n += 1) {
      let e = 20, top = 20, fall = 0, two = false;
      for (let i = 0; i < 22; i += 1) { e *= 1 + risk * pool[Math.floor(rnd() * pool.length)]; top = Math.max(top, e); fall = Math.max(fall, 1 - e / top); two ||= e >= 40; if (e >= 100) { goal += 1; break; } if (e <= 10) break; }
      if (two) twice += 1; if (e <= 10.5) half += 1; ends.push(e); falls.push(fall);
    }
    rows[risk] = { goal: pc(goal), twice: pc(twice), half: pc(half), mid: Math.round(mid(ends)), fall: Math.round(mid(falls) * 100) }; console.log(risk, JSON.stringify(rows[risk]));
  }
  const file = new URL("../core/odds.mjs", import.meta.url), { ODDS } = await import(file.href); ODDS.figure = { ...ODDS.figure, home: ODDS.figure.home || ODDS.figure.rows, rows, deals: pool.length };
  writeFileSync(file, readFileSync(file, "utf8").replace(/export const ODDS = .*/, () => "export const ODDS = " + JSON.stringify(ODDS) + ";"));
}
const weeks = (l) => { const w = new Map(); for (const [t, , r] of l) { const k = Math.floor(t / 6048e5); if (!w.has(k)) w.set(k, []); w.get(k).push(r); } return surety([...w.values()].map(mean)); }, say = (l) => `${String(l.length).padStart(5)} сделок, верных ${Math.round(mean(l.map((x) => x[2] > 0)) * 100)}%, средняя ${mean(l.map((x) => x[2])).toFixed(2).padStart(5)}R, уверенность ${weeks(l).toFixed(1)}`;
for (const [name, kind] of [["двойное дно, дни растут", "double"], ["голова и плечи, дни падают", "head"]]) for (const y of [0, 2021, 2022, 2023, 2024, 2025, 2026]) { const f = (x) => x[1] === kind && (!y || new Date(x[0]).getUTCFullYear() === y); console.log(name.padEnd(28), y || "все ", say(got.filter(f)), "| без фигуры", say(base.filter(f))); }
