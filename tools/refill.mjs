// node tools/refill.mjs <folder with Bybit's files> [--save file.json] [--hours 24]
// The owner's iceberg, a small order that is put up again and again at one price, looked for in every change of the book
// (ten a second); an order that rides with the wall; levels made of the prices where walls stood. Fees as in tools/ice.mjs.
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { walls } from "../core/density.mjs";
import { IceEye, LATER, byHour } from "../core/ice.mjs";
import { oldDay } from "../core/old.mjs";
import { RefillWatch } from "../core/refill.mjs";
import { WallEye, WallFollow, WallHeat } from "../core/walleye.mjs";
// times: how much of what was eaten came back; hits: how many times; part: how much was eaten, of a usual minute.
const BACK = [[0.7, 10, 0.1], [0.7, 10, 0.25], [0.7, 10, 1], [0.7, 20, 0.25], [0.7, 40, 0.25], [0.9, 10, 0.25], [0.9, 20, 0.25]].map(([times, hits, part]) => ({ times, hits, part }));
const NOT = [[0.7, 10, 0.1], [0.7, 10, 0.25], [0.7, 20, 0.25]].map(([times, hits, part]) => ({ times, hits, part })), SAME = [[0, 10, 0.02], [0, 20, 0.02], [0, 10, 0.1]].map(([times, hits, part]) => ({ times, hits, part }));
class Enough extends Error {}
if (isMainThread) await main(); else parentPort.postMessage(await day(workerData));

async function day({ symbol, day, book, trades, hours }) {
  const watch = new RefillWatch(), make = (l) => l.map((k) => { const list = []; return { list, eye: new IceEye(symbol, { ...k, on: (what, e) => what === "new" && list.push(e) }) }; }), back = make(BACK), not = make(NOT), same = make(SAME);
  const orders = { ride15: [], ride5: [], stay15: [], heat15: [], heat5: [] }; let use, first = 0;
  try {
    await oldDay(book, trades, (s) => {
      const v = s.book.view(); if (!v.a.length || !v.b.length) return; first ||= s.t; if (s.t - first > hours * 36e5) throw new Enough();
      const f = watch.found(s.t), long = (g) => ({ b: f.b.filter((x) => x.stood >= 60000).map(g), a: f.a.filter((x) => x.stood >= 60000).map(g) });
      const A = long((x) => x), B = long((x) => ({ ...x, times: 1 - x.times, hits: x.strokes })), C = long((x) => ({ ...x, size: x.chunk.size * x.chunk.n, hits: x.chunk.n }));
      for (const [l, g] of [[back, A], [not, B], [same, C]]) for (const { eye } of l) eye.second(s.t, v, s.trades, null, g);
      const mid = (v.b[0][0] + v.a[0][0]) / 2, span = { factor: 5, from: mid * 0.99, to: mid * 1.01 }, big = { b: walls(v.b, span), a: walls(v.a, span) };
      if (!use) {
        const p = v.b.map((l) => l[0]), tick = Number(Math.min(...p.slice(1).map((x, i) => p[i] - x)).toPrecision(2)), into = (name) => (what, o) => what === (name.startsWith("ride") ? "filled" : "new") && orders[name].push(o);
        const h15 = new WallHeat({ tick }), h5 = new WallHeat({ tick, factor: 5, least: 900 });
        const r15 = new WallFollow(symbol, { tick, on: into("ride15") }), r5 = new WallFollow(symbol, { tick, factor: 5, on: into("ride5") }), stay = new WallEye(symbol, { tick, keep: true, on: into("stay15") }), e15 = new WallEye(symbol, { tick, keep: true, hold: 0, on: into("heat15") }), e5 = new WallEye(symbol, { tick, keep: true, hold: 0, on: into("heat5") });
        use = (t, b, g) => { r15.second(t, b, g); r5.second(t, b, g); stay.second(t, b, g); e15.second(t, b, h15.second(t, b, g)); e5.second(t, b, h5.second(t, b, g)); };
      }
      use(s.t, v, big);
    }, { each: (t, p, tr, whole) => watch.piece(t, p, tr, whole) });
  } catch (e) { if (!(e instanceof Enough)) throw e; }
  return { symbol, day, back: back.map((x) => x.list), not: not.map((x) => x.list), same: same.map((x) => x.list), orders };
}
async function main() {
  const args = process.argv.slice(2), take = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; }, save = take("--save"), hours = Number(take("--hours")) || 24, from = args[0]; if (!from) { console.log("node tools/refill.mjs <папка с файлами Bybit>"); process.exit(1); }
  const got = [], jobs = readdirSync(from).flatMap((f) => { const m = f.match(/^(\d{4}-\d\d-\d\d)_([A-Z0-9]+)_ob\d+\.data\.zip$/), trades = m && join(from, `${m[2]}${m[1]}.csv.gz`); return m && existsSync(trades) ? [{ book: join(from, f), trades, day: m[1], symbol: m[2], hours }] : []; });
  const one = async () => { for (let j; (j = jobs.shift());) await new Promise((ok) => new Worker(new URL(import.meta.url), { workerData: j }).on("message", (m) => got.push(m)).on("error", (e) => { console.log(j.day, e.stack); process.exitCode = 1; }).on("exit", ok)); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(5, availableParallelism() - 2)) }, one)); if (save) writeFileSync(save, JSON.stringify(got));
  const cells = (list) => LATER.map((m) => { const r = byHour(list, m); return r.mean === null ? `${m}м —` : `${m}м ${r.mean > 0 ? "+" : ""}${r.mean.toFixed(3)} (t ${r.t.toFixed(1)})`; }).join(" | "), pc = (n, of) => of ? Math.round(100 * n / of) + "%" : "—";
  const show = (name, kinds, key) => kinds.forEach((k, i) => { const l = got.flatMap((g) => g[key][i]), end = l.filter((e) => e.end); console.log(`${name}, доля ${k.times}, раз ${k.hits}, от ${k.part} минуты: ${l.length} шт., пробито ${pc(end.filter((e) => e.broken).length, end.length)} | ${cells(l)}`); });
  console.log("АЙСБЕРГИ ПО-ВЛАДЕЛЬЧЕСКИ: ордер восстанавливается на том же месте. Вход и выход по рынку стоят 0,11."); show("восстановился", BACK, "back"); show("не восстанавливался", NOT, "not"); show("одинаковые куски", SAME, "same");
  console.log("\nОРДЕРА. Вход ордером и выход по рынку стоят 0,075.");
  for (const name of ["ride15", "ride5", "stay15", "heat15", "heat5"]) for (const mirror of [false, true]) { const l = got.flatMap((g) => g.orders[name]).filter((o) => !!o.mirror === mirror), full = l.filter((o) => o.filled); console.log(`${name}${mirror ? " зеркало" : ""}: ${l.length} шт., налито ${full.length}, пробито за час ${pc(full.filter((o) => o.broken).length, full.length)} | ${cells(full)}`); }
}
