// node tools/old.mjs <folder with Bybit's files> <folder for the tape>
// Puts old days of Bybit (2026-12-20_XRPUSDT_ob200.data.zip and XRPUSDT2026-12-20.csv.gz) into the form of our own recording.
// Then: node tools/ice.mjs <tape>. A day that is there already is not made again. Nothing is downloaded here.
//   https://quote-saver.bycsi.com/orderbook/linear/XRPUSDT/2026-12-20_XRPUSDT_ob200.data.zip
//   https://public.bybit.com/trading/XRPUSDT/XRPUSDT2026-12-20.csv.gz
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { Worker, isMainThread, workerData } from "node:worker_threads";
import { oldDay } from "../core/old.mjs";
import { Tape } from "../core/tape.mjs";
if (isMainThread) {
  const [from, to] = process.argv.slice(2); if (!to) { console.log("node tools/old.mjs <папка с файлами Bybit> <папка для записи>"); process.exit(1); }
  const jobs = readdirSync(from).flatMap((f) => { const m = f.match(/^(\d{4}-\d\d-\d\d)_([A-Z0-9]+)_ob\d+\.data\.zip$/); if (!m) return []; const [, day, symbol] = m, trades = join(from, `${symbol}${day}.csv.gz`), home = join(to, symbol); mkdirSync(home, { recursive: true }); return existsSync(trades) && !readdirSync(home).some((x) => x.startsWith(day)) ? [{ book: join(from, f), trades, to, symbol, day }] : []; });
  const one = async () => { for (let j; (j = jobs.shift());) await new Promise((ok) => new Worker(new URL(import.meta.url), { workerData: j }).on("error", (e) => { console.log(j.symbol, j.day, "не вышло:", e.message); process.exitCode = 1; }).on("exit", ok)); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, availableParallelism() - 1)) }, one));
} else {
  // A day broken off in the middle must not stay in the tape: it is made aside and moved when it is whole.
  const { book, trades, to, symbol, day } = workerData, aside = `${to}-making-${symbol}${day}`; rmSync(aside, { recursive: true, force: true }); const tape = new Tape(aside, symbol); let holes = 0, n = 0;
  await oldDay(book, trades, (s) => { if (new Date(s.t).toISOString().slice(0, 10) !== day) return; if (s.hole) { tape.hole(); holes += 1; } tape.trade(s.trades); n += s.trades.length; tape.second(s.book, s.t, s.peak); });
  const lines = tape.lines; await tape.close(); if (tape.failed) throw Error(tape.failed);
  for (const f of readdirSync(tape.dir)) renameSync(join(tape.dir, f), join(to, symbol, f)); rmSync(aside, { recursive: true, force: true }); console.log(`${symbol} ${day}: секунд ${lines}, сделок ${n}, разрывов ${holes - 1}, ${(tape.bytes / 1e6).toFixed(1)} МБ`);
}
