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
    const { symbol, tf } = jobs[0]; if (!kept.has(symbol)) { kept.clear(); kept.set(symbol, [h.candles(symbol), h.info(symbol)]); }
    const [candles, info] = kept.get(symbol), data = prepare(candles, tf), rules = { tick: info.rules.tick, qtyStep: 1e-6, minWorth: 5 };
    parentPort.postMessage(jobs.map((j) => ({ ...j, ...live(data, { ...BASE_CONFIG, ...j.config }, { from: j.from, to: j.to, funding: info.funding, rules }) })));
  });
}
export const mean = (l) => l.reduce((a, x) => a + x, 0) / (l.length || 1), mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
// One line for all coins together. year: result of a year, percent of the money; score: result against the worst fall.
export function sum(rows) {
  const years = (rows[0].to - rows[0].from) / 315576e5, year = mean(rows.map((r) => r.result)) / years, fall = mean(rows.map((r) => r.fall));
  return { year, fall, worst: Math.max(...rows.map((r) => r.fall)), good: rows.filter((r) => r.result > 0).length, trades: mean(rows.map((r) => r.trades)) / years, won: mean(rows.map((r) => r.won)), fees: mean(rows.map((r) => r.fees)) / years, busy: mean(rows.map((r) => r.busy)), hold: mean(rows.map((r) => r.hold)) / years, score: year / (fall + 0.05) };
}
const pc = (x) => (x * 100).toFixed(1).padStart(7);
export const line = (s) => `год${pc(s.year)}%  просадка${pc(s.fall)}% (худшая${pc(s.worst)}%)  плюс у ${String(s.good).padStart(2)}  сделок/год ${s.trades.toFixed(0).padStart(5)}  верных${pc(s.won)}%  комиссии${pc(s.fees)}%  держать${pc(s.hold)}%`;
export function groups(rows) { const by = new Map(); for (const r of rows) { const k = JSON.stringify([r.config.mode, r.tf, r.config]); if (!by.has(k)) by.set(k, []); by.get(k).push(r); } return [...by.values()].map((l) => ({ config: l[0].config, tf: l[0].tf, ...sum(l), rows: l })); }
if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "try") {
  const h = new History(dir), coins = COINS.filter((s) => h.has(s)), jobs = [], t = Date.now();
  const nums = { up: [[3, 6, 0], [6, 6, 0], [0, 6, 6], [0, 10, 10], [3, 0, 0], [1.5, 6, 0]], range: [[1.5, 6, 0], [1, 4, 0], [2.5, 6, 0], [1.5, 0, 0], [3, 10, 0]], contra: [[3, 0, 0], [1.5, 0, 0], [3, 8, 0], [6, 0, 0], [6, 12, 0]], break: [[3, 1.5, 0], [6, 2, 0], [0, 2, 3], [0, 3, 6]] };
  nums.down = nums.up;
  const ways = []; for (const sense of [0, 0.3, 0.6, 1]) for (const rush of [false, true]) for (const turn of ["even", "close"]) for (const [goal, stop, trail] of [[0, 6, 6], [0, 12, 12], [0, 0, 0], [4, 8, 0]]) ways.push({ mode: "auto", sense, rush, turn, goal, stop, trail });
  if (process.argv[3] === "auto") { for (const k of Object.keys(nums)) delete nums[k]; nums.auto = []; for (const symbol of coins) for (const tf of [60, 240]) for (const config of ways) jobs.push({ symbol, tf, from: FROM, to: SPLIT, config }); }
  for (const symbol of coins) for (const tf of [15, 60, 240]) for (const [mode, list] of Object.entries(nums)) for (const [goal, stop, trail] of list) jobs.push({ symbol, tf, from: FROM, to: SPLIT, config: { mode, goal, stop, trail } });
  console.log(jobs.length, "жизней по 2,5 года");
  const all = groups(await runAll(jobs)).sort((a, b) => b.score - a.score);
  writeSafe(fileURLToPath(new URL("../data/lab-try" + (process.argv[3] || "") + ".json", import.meta.url)), JSON.stringify(all.map(({ rows, ...g }) => ({ ...g, rows: rows.map(({ months, ...r }) => r) }))));
  for (const mode of Object.keys(nums)) { console.log("\n== " + mode); for (const g of all.filter((x) => x.config.mode === mode).slice(0, mode === "auto" ? 14 : 5)) console.log(String(g.tf).padStart(4), JSON.stringify([g.config.goal, g.config.stop, g.config.trail]).padEnd(12), mode === "auto" ? `чутьё ${g.config.sense} ${g.config.rush ? "сразу" : "откат"} ${g.config.turn}`.padEnd(24) : "", line(g)); }
  console.log(((Date.now() - t) / 1000).toFixed(0) + " с");
}
