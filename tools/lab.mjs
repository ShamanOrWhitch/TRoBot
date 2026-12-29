/* The laboratory: every way of trading lives through the history of ten coins.
   node tools/lab.mjs try    - many numbers on the old part of the history (until SPLIT), the best go to data/lab-try.json
   node tools/lab.mjs exam   - the numbers of the engine (PRESETS) on the new part, which the choice has never seen */
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { History } from "../core/history.mjs";
import { DEFAULTS } from "../core/engine.mjs";
import { live, prepare } from "../core/replay.mjs";
import { writeSafe } from "../core/disk.mjs";
import { COINS } from "./history.mjs";
export const FROM = Date.UTC(2023, 0, 1), SPLIT = Date.UTC(2025, 6, 1), dir = fileURLToPath(new URL("../data/history", import.meta.url));
// Money enough for the smallest order of every coin, so that the numbers show the rules and not the rounding.
export const BASE_CONFIG = { ...DEFAULTS, funds: 1000, own: true, maxLoss: 0.9 };
export function runAll(jobs) {
  return new Promise((done, fail) => {
    const by = new Map(); for (const j of jobs) { const k = j.symbol + j.tf; if (!by.has(k)) by.set(k, []); by.get(k).push(j); }
    const packs = [...by.values()], out = []; let busy = 0;
    const next = (w) => { const p = packs.shift(); if (p) w.postMessage(p); else { w.terminate(); if (!--busy) done(out); } };
    for (let i = Math.min(packs.length, Math.max(1, availableParallelism() - 2)); i > 0; i -= 1) { busy += 1; const w = new Worker(new URL(import.meta.url), { workerData: { worker: true } }); w.on("message", (r) => { out.push(...r); next(w); }); w.on("error", fail); next(w); }
  });
}
if (!isMainThread && workerData?.worker) {
  const h = new History(dir), kept = new Map();
  parentPort.on("message", (jobs) => {
    const { symbol, tf } = jobs[0]; if (!kept.has(symbol)) { kept.clear(); kept.set(symbol, [h.candles(symbol), h.info(symbol), h.years(symbol)]); }
    const [candles, info, early] = kept.get(symbol), data = prepare(candles, tf, early), rules = { tick: info.rules.tick, qtyStep: 1e-6, minWorth: 5 };
    parentPort.postMessage(jobs.map((j) => ({ ...j, ...live(data, { ...BASE_CONFIG, ...j.config }, { from: j.from, to: j.to, funding: info.funding, rules }) })));
  });
}
// All coins as one purse with equal parts: the falls of one are covered by another.
export function purse(rows) { const n = Math.max(...rows.map((r) => r.curve.length)); let top = 1, fall = 0, last = 1, s = 0, q = 0; for (let i = 0; i < n; i += 1) { const e = mean(rows.map((r) => r.curve[i] ?? 1)); s += e - last; q += (e - last) ** 2; last = e; top = Math.max(top, e); fall = Math.max(fall, (top - e) / top); } return { fall, sharp: s / n / Math.sqrt(q / n - (s / n) ** 2 || 1) * Math.sqrt(365) }; }
export const mean = (l) => l.reduce((a, x) => a + x, 0) / (l.length || 1), mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
// One line for all coins together. year: result of a year, percent of the money; score: result against the worst fall.
export function sum(rows) {
  const years = (rows[0].to - rows[0].from) / 315576e5, year = mean(rows.map((r) => r.result)) / years, fall = mean(rows.map((r) => r.fall));
  return { year, fall, worst: Math.max(...rows.map((r) => r.fall)), purse: purse(rows), good: rows.filter((r) => r.result > 0).length, trades: mean(rows.map((r) => r.trades)) / years, won: mean(rows.map((r) => r.won)), fees: mean(rows.map((r) => r.fees)) / years, busy: mean(rows.map((r) => r.busy)), hold: mean(rows.map((r) => r.hold)) / years, score: 0 };
}
const pc = (x) => (x * 100).toFixed(1).padStart(7);
export const line = (s) => `год${pc(s.year)}%  корзина: просадка${pc(s.purse.fall)}% ровность ${s.purse.sharp.toFixed(2).padStart(5)} | монета: просадка${pc(s.fall)}% (худшая${pc(s.worst)}%)  плюс у ${String(s.good).padStart(2)}  сделок/год ${s.trades.toFixed(0).padStart(5)}  верных${pc(s.won)}%  комиссии${pc(s.fees)}%  держать${pc(s.hold)}%`;
const order = (g) => g.purse.sharp;
export function groups(rows) { const by = new Map(); for (const r of rows) { const k = JSON.stringify([r.config.mode, r.tf, r.config]); if (!by.has(k)) by.set(k, []); by.get(k).push(r); } return [...by.values()].map((l) => ({ config: l[0].config, tf: l[0].tf, ...sum(l), rows: l })); }
if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "try") {
  const h = new History(dir), coins = COINS.filter((s) => h.has(s)), jobs = [], t = Date.now();
  const nums = { up: [[3, 6, 0], [6, 6, 0], [0, 6, 6], [0, 10, 10], [3, 0, 0], [1.5, 6, 0]], range: [[1.5, 6, 0], [1, 4, 0], [2.5, 6, 0], [1.5, 0, 0], [3, 10, 0]], contra: [[3, 0, 0], [1.5, 0, 0], [3, 8, 0], [6, 0, 0], [6, 12, 0]], break: [[3, 1.5, 0], [6, 2, 0], [0, 2, 3], [0, 3, 6]] };
  nums.down = nums.up;
  const ways = []; for (const sense of [0, 0.3, 0.6, 0.8, 1]) for (const shorts of [false, true]) for (const stop of [0, 6, 12, 20]) ways.push({ mode: "auto", sense, shorts, goal: 0, stop, trail: 0 });
  if (process.argv[3] === "auto") { for (const k of Object.keys(nums)) delete nums[k]; nums.auto = []; for (const symbol of coins) for (const tf of [240]) for (const config of ways) jobs.push({ symbol, tf, from: FROM, to: SPLIT, config }); }
  for (const symbol of coins) for (const tf of [15, 60, 240]) for (const [mode, list] of Object.entries(nums)) for (const [goal, stop, trail] of list) jobs.push({ symbol, tf, from: FROM, to: SPLIT, config: { mode, goal, stop, trail } });
  console.log(jobs.length, "жизней по 2,5 года");
  const all = groups(await runAll(jobs)).sort((a, b) => order(b) - order(a));
  writeSafe(fileURLToPath(new URL("../data/lab-try" + (process.argv[3] || "") + ".json", import.meta.url)), JSON.stringify(all.map(({ rows, ...g }) => ({ ...g, rows: rows.map(({ months, curve, ...r }) => r) }))));
  for (const mode of Object.keys(nums)) { console.log("\n== " + mode); for (const g of all.filter((x) => x.config.mode === mode).slice(0, mode === "auto" ? 14 : 5)) console.log(String(g.tf).padStart(4), JSON.stringify([g.config.goal, g.config.stop, g.config.trail]).padEnd(12), mode === "auto" ? `чутьё ${g.config.sense} ${g.config.shorts ? "+шорт" : "лонг"}`.padEnd(16) : "", line(g)); }
  console.log(((Date.now() - t) / 1000).toFixed(0) + " с");
}
// The exam is one for each version of PRESETS. To choose numbers by it would make it worthless.
if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "exam") {
  const h = new History(dir), coins = COINS.filter((s) => h.has(s)), jobs = [], end = Math.min(...coins.map((s) => h.candles(s).at(-1).t));
  const ways = [["up"], ["down"], ["range"], ["contra"], ["break"], ["auto", { shorts: false }], ["auto", { shorts: true }]];
  for (const [from, to] of [[FROM, SPLIT], [SPLIT, end]]) for (const symbol of coins) for (const [mode, more] of ways) jobs.push({ symbol, tf: DEFAULTS.tf, from, to, config: { own: false, maxLoss: DEFAULTS.maxLoss, mode, ...more } });
  const rows = await runAll(jobs), out = [];
  for (const [from, name] of [[FROM, "СТАРАЯ ЧАСТЬ, по ней выбирали"], [SPLIT, "ЭКЗАМЕН, выбор её не видел"]]) {
    console.log("\n== " + name + ": " + new Date(from).toISOString().slice(0, 10) + " - " + new Date(from === FROM ? SPLIT : end).toISOString().slice(0, 10));
    const part = groups(rows.filter((r) => r.from === from));
    for (const [mode, more] of ways) { const g = part.find((x) => x.config.mode === mode && !!x.config.shorts === !!more?.shorts); console.log((mode + (more?.shorts ? "+шорт" : "")).padEnd(12), line(g), " слетело " + g.rows.filter((r) => r.halted).length); out.push({ part: name, mode, shorts: !!more, ...g, rows: g.rows.map(({ curve, ...r }) => r) }); }
  }
  // What each way gives when the owner has guessed the month right, and when not. A coin's month: up or down by more than 10%.
  console.log("\n== Месяц на экзамене, % от денег: монета выросла / стояла / упала");
  for (const mode of ["up", "down", "range", "contra", "break", "auto"]) { const all = rows.filter((r) => r.from === SPLIT && r.config.mode === mode && !r.config.shorts).flatMap((r) => Object.values(r.months)), f = (t) => { const l = all.filter((m) => t(m[1])); return (mean(l.map((m) => m[0])) * 100).toFixed(1).padStart(6) + "% (" + l.length + ")"; }; console.log(mode.padEnd(8), f((x) => x > 0.1), f((x) => Math.abs(x) <= 0.1), f((x) => x < -0.1)); }
  for (const s of coins) console.log(s.padEnd(9), rows.filter((r) => r.from === SPLIT && r.symbol === s && !r.config.shorts).map((r) => r.config.mode + " " + pc(r.result)).join("  "), " держать", pc(rows.find((r) => r.from === SPLIT && r.symbol === s).hold));
  writeSafe(fileURLToPath(new URL("../data/lab-exam.json", import.meta.url)), JSON.stringify(out));
}
