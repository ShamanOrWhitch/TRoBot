// node tools/ice.mjs [folder of the tape] [--save file.json]
// The recorded seconds, our own or an old day of Bybit (tools/old.mjs), are given to the same eyes the bot has, with
// several measures of what an iceberg and a wall are. Per cent of the price, and t from core/ice.mjs byHour: below 2 it may be luck.
// Every day is read by itself, so the last hour of a day has no "60 minutes later".
import { readdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { IceEye, LATER, byHour } from "../core/ice.mjs";
import { IcebergWatch, walls } from "../core/density.mjs";
import { readTape } from "../core/tape.mjs";
import { WallEye } from "../core/walleye.mjs";
const ICE = [1.25, 1.5, 2, 3].flatMap((times) => [0.1, 0.25, 1].map((part) => ({ times, part }))), PLAIN = [0.25, 1].map((part) => ({ times: 0, part }));
const WALLS = [5, 8, 15].flatMap((factor) => [8, 60].map((hold) => ({ factor, hold })));
if (isMainThread) await main(); else parentPort.postMessage(day(workerData));

function day({ symbol, files }) {
  const kinds = [...ICE, ...PLAIN].map((k) => ({ k, list: [], end: [] })), orders = WALLS.map(() => []), watch = new IcebergWatch({ times: 0 }); let seconds = 0, eyes, stands, first, last;
  for (const f of files) for (const s of readTape(f)) {
    if (!s.book.a.length || !s.book.b.length) continue;
    if (!eyes) {
      const p = s.book.b.map((l) => l[0]), tick = Number(Math.min(...p.slice(1).map((x, i) => p[i] - x)).toPrecision(2)); first = p[0];
      // The plain ones: as much was traded there and the price stands too, but nothing hidden was seen.
      eyes = kinds.map(({ k, list }) => new IceEye(symbol, { ...k, on: (what, e) => what === "new" && (k.times || e.times < 1) && list.push(e) }));
      stands = WALLS.map((w, i) => new WallEye(symbol, { ...w, tick, on: (what, o) => what === "new" && orders[i].push(o) }));
    }
    seconds += 1; last = s.book.b[0][0]; const mid = (s.book.b[0][0] + s.book.a[0][0]) / 2, span = { factor: 5, from: mid * 0.99, to: mid * 1.01 }, ice = watch.update(s.book, s.trades, s.t, s.peak), big = { b: walls(s.book.b, span), a: walls(s.book.a, span) };
    for (const e of eyes) e.second(s.t, s.book, s.trades, s.peak, ice); for (const w of stands) w.second(s.t, s.book, big);
  }
  return { symbol, day: files[0].slice(-28, -18), seconds, move: last / first - 1, ice: kinds.map((x) => x.list), walls: orders };
}
async function main() {
  const args = process.argv.slice(2), at = args.indexOf("--save"), save = at < 0 ? null : args.splice(at, 2)[1], dir = args[0] || process.env.TROBOT_TAPE || fileURLToPath(new URL("../data/tape", import.meta.url)), jobs = [], got = [];
  for (const symbol of readdirSync(dir)) { const days = new Map(); for (const f of readdirSync(join(dir, symbol)).sort()) { const d = f.slice(0, 10); if (!days.has(d)) days.set(d, []); days.get(d).push(join(dir, symbol, f)); } for (const files of days.values()) jobs.push({ symbol, files }); }
  const one = async () => { for (let j; (j = jobs.shift());) await new Promise((ok) => new Worker(new URL(import.meta.url), { workerData: j }).on("message", (m) => got.push(m)).on("error", (e) => { console.log(j.symbol, j.files[0], e.message); process.exitCode = 1; }).on("exit", ok)); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 2)) }, one));
  got.sort((a, b) => a.symbol.localeCompare(b.symbol) || a.day.localeCompare(b.day)); if (save) writeFileSync(save, JSON.stringify(got));
  const cells = (list) => LATER.map((m) => { const r = byHour(list, m); return r.mean === null ? `${m}м —` : `${m}м ${r.mean > 0 ? "+" : ""}${r.mean.toFixed(3)} (t ${r.t.toFixed(1)})`; }).join(" | "), pc = (n, of) => of ? Math.round(100 * n / of) + "%" : "—", middle = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1] ?? 0;
  console.log((got.reduce((n, g) => n + g.seconds, 0) / 3600).toFixed(1), "ч записи.", got.map((g) => `${g.symbol} ${g.day} ${(g.move * 100).toFixed(1)}%`).join(", "));
  console.log("\nАЙСБЕРГИ. Ход цены в сторону айсберга, %. Вход и выход по рынку стоят 0,11.");
  [...ICE, ...PLAIN].forEach((k, i) => { const l = got.flatMap((g) => g.ice[i]), end = l.filter((e) => e.end); console.log(`${k.times ? `съел ×${k.times} от показанного` : "для сравнения, без скрытого"}, от ${k.part} минуты: ${l.length} шт., пробито ${pc(end.filter((e) => e.broken).length, end.length)} | ${cells(l)}`); });
  console.log("\nПЛОТНОСТИ. Ордер за 2 шага до плотности, ход от его цены, %. Вход ордером и выход по рынку стоят 0,075.");
  WALLS.forEach((k, i) => { for (const mirror of [false, true]) { const l = got.flatMap((g) => g.walls[i]).filter((o) => !!o.mirror === mirror), full = l.filter((o) => o.filled); console.log(`${mirror ? "   зеркало без плотности" : `×${k.factor}, стоит ${k.hold} с`}: ${l.length} шт., ${mirror ? "" : `обычно в ${(middle(l.map((o) => o.away)) * 100).toFixed(2)}% от цены, живёт ${Math.round(k.hold + middle(l.filter((o) => o.pulled).map((o) => (o.pulled - o.t) / 1000)))} с, `}убрали ${pc(l.filter((o) => o.pulled).length, l.length)}, налито ${full.length}, из них пробито за час ${pc(full.filter((o) => o.broken).length, full.length)} | ${cells(full)}`); } });
}
