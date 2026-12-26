/* What the leverage does to twenty dollars. The bot itself, not a sketch of it, lives a year from many starting days
   with every leverage; how the lives ended is written to core/odds.mjs and stands under the dial of the desk.
   node tools/dial.mjs            - try: a few baskets, a line for each
   node tools/dial.mjs smart      - the autopilot alone, with a steady leverage and with one that falls after losses, into core/odds.mjs
   node tools/dial.mjs write      - the autopilot by leverage, the figures by the price of a mistake, into core/odds.mjs */
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import { History } from "../core/history.mjs";
import { ODDS } from "../core/odds.mjs";
import { COINS } from "./history.mjs";
import { sky } from "./sky.mjs";
import { Offline } from "../core/offline.mjs";
const DAY = 864e5, dir = fileURLToPath(new URL("../data/history", import.meta.url)), FIRST = Date.UTC(2023, 0, 1), LAST = Date.UTC(2025, 11, 20);
export function year(history, { coins, start, ...config }, kept = null) {
  const w = new Offline(history, { coins: coins.map((c) => c + "USDT"), config: { funds: 20, mode: "auto", smart: false, ...config }, now: start }, () => {}, () => {}); if (kept) w.data = kept;
  w.purse.set({ running: true }); let top = 20, fall = 0, twice = false, n = 0; const end = start + 365 * DAY;
  while (w.now < end && w.step()) if (++n % 24 === 0) { const e = w.purse.equity(); top = Math.max(top, e); fall = Math.max(fall, 1 - e / top); twice ||= e >= 40; if (e >= 100) return { end: "goal", money: e, fall, twice, days: n / 96 }; if (!w.purse.held && [...w.purse.engines.values()].every((x) => x.halted)) return { end: "half", money: e, fall, twice, days: n / 96 }; }
  return { end: "time", money: w.purse.equity(), fall, twice, days: 365 };
}
if (!isMainThread) { const h = new History(dir), info = new Map(), light = { candles: (s) => h.candles(s), info: (s) => { if (!info.has(s)) info.set(s, h.info(s)); return info.get(s); } }, kept = new Map(); parentPort.on("message", (j) => parentPort.postMessage({ ...j, ...year(light, j.job, kept) })); }
export function run(jobs, workers = 5) {
  return new Promise((ok, no) => { const out = [], q = [...jobs]; let busy = 0; for (let i = 0; i < Math.min(workers, jobs.length); i += 1) { busy += 1; const w = new Worker(new URL(import.meta.url)); const next = () => { const job = q.shift(); if (job) w.postMessage({ job }); else { w.terminate(); if (!--busy) ok(out); } }; w.on("message", (r) => { out.push(r); next(); }); w.on("error", no); next(); } });
}
export const starts = (step) => { const l = []; for (let t = FIRST; t <= LAST; t += step * DAY) l.push(t); return l; };
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1], pc = (l, f) => Math.round(l.filter(f).length / l.length * 100);
export const sum = (l) => ({ goal: pc(l, (r) => r.end === "goal"), twice: pc(l, (r) => r.twice), half: pc(l, (r) => r.money <= 10.5), mid: Math.round(mid(l.map((r) => r.money))), fall: Math.round(mid(l.map((r) => r.fall)) * 100) });
if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = Date.now(), smart = process.argv[2] === "smart", write = process.argv[2] === "write", basket = ["XRP", "DOGE", "ADA"], ten = COINS.map((c) => c.replace("USDT", ""));
  const sets = smart ? [false, true].flatMap((on) => [1, 2, 3, 4, 5, 7, 10].map((lever) => ({ coins: basket, lever, smart: on }))) : write ? [...[1, 2, 3, 4, 5, 7, 10].map((lever) => ({ coins: basket, lever })), ...[0.02, 0.05, 0.1, 0.15, 0.2, 0.3].map((risk) => ({ coins: ten, lever: 5, mode: "figure", risk }))] : (process.argv[2] || "XRP ADA").split(",").flatMap((c) => (process.argv[3] || "1,2,3,5,10").split(",").map((x) => ({ coins: c.split(" "), lever: Number(x), ...JSON.parse(process.argv[4] || "{}") })));
  const days = starts(45), r = await run(sets.flatMap((s, k) => days.map((start) => ({ ...s, start })))), rows = { auto: {}, figure: {}, smart: {} };
  for (const s of sets) { const l = r.filter((x) => x.job.lever === s.lever && x.job.smart === s.smart && x.job.risk === s.risk && x.job.coins.join() === s.coins.join()), q = sum(l); rows[s.smart ? "smart" : s.mode || "auto"][s.mode ? s.risk : s.lever] = q; console.log(s.coins.join(" ").padEnd(22), s.mode || "auto", "×" + s.lever, s.smart ? "само" : "", s.risk || "", JSON.stringify(q)); }
  console.log(days.length, "starts", Math.round((Date.now() - t) / 1000), "s");
  if (smart) { ODDS.auto.rows = rows.auto; ODDS.auto.smart = rows.smart; writeFileSync(new URL("../core/odds.mjs", import.meta.url), `// Written by tools/dial.mjs: how a year with $20 ended on the history, out of a hundred. half: at half of the money or below.\nexport const ODDS = ${JSON.stringify(ODDS)};\n`); }
  if (write) writeFileSync(new URL("../core/odds.mjs", import.meta.url), `// Written by tools/dial.mjs: how a year with $20 ended on the history, out of a hundred. half: at half of the money or below.\nexport const ODDS = ${JSON.stringify({ starts: days.length, auto: { coins: basket, rows: rows.auto }, figure: { coins: ten, rows: rows.figure }, sky: sky() })};\n`);
}
