import { closeSync, createReadStream, openSync, readSync } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip, createInflateRaw } from "node:zlib";
import { Book } from "./stream.mjs";
import { Peaks } from "./tape.mjs";
/* An old day as Bybit gives it: the order book in a zip with one file of JSON lines, the trades in a csv.gz.
   Read second by second into the same form the live recording has. */
export async function* zipLines(file) {
  const h = Buffer.alloc(30), fd = openSync(file); try { readSync(fd, h, 0, 30, 0); } finally { closeSync(fd); }
  if (h.readUInt32LE(0) !== 0x04034b50 || h.readUInt16LE(8) !== 8) throw Error("Не тот zip: " + file);
  yield* lines(createReadStream(file, { start: 30 + h.readUInt16LE(26) + h.readUInt16LE(28) }), createInflateRaw());
}
async function* lines(from, through) {
  let bad; for (const s of [from, through]) s.on("error", (e) => { bad ||= e; through.destroy(); });
  for await (const l of createInterface({ input: from.pipe(through), crlfDelay: Infinity })) yield l;
  if (bad) throw bad;
}
export async function* oldTrades(file) {
  let col, i = 0;
  for await (const row of lines(createReadStream(file), createGunzip())) {
    const c = row.split(","); if (!col) { col = Object.fromEntries(c.map((name, n) => [name, n])); continue; } if (c.length < 5) continue;
    const time = Math.floor(Number(c[col.timestamp]) * 1000); yield { id: `${time}-${i++}`, time, price: Number(c[col.price]), size: Number(c[col.size]), side: c[col.side] };
  }
}
/** each(t, piece, trades, whole): every change of the book, ten a second, with the trades up to it.
    on({ t, book, trades, peak, hole }) for each second. hole: before it the exchange's own file was silent or had missed a piece. */
export async function oldDay(bookFile, tradeFile, on, { quiet = 5000, each } = {}) {
  const book = new Book(), peaks = new Peaks(), queue = []; let next = null, last = 0, hole = true;
  for await (const t of oldTrades(tradeFile)) queue.push(t);
  let k = 0, e = 0;
  const until = (t) => { const from = k; while (k < queue.length && queue[k].time < t) k += 1; return queue.slice(from, k); };
  for await (const row of zipLines(bookFile)) {
    const m = JSON.parse(row), at = m.cts || m.ts;
    if (next === null) { next = Math.ceil(at / 1000) * 1000; until(next - 1000); }
    if (last && at - last > quiet) { hole = true; next = Math.ceil(at / 1000) * 1000; until(at); }
    while (at >= next) { if (book.ready) { const trades = until(next); on({ t: next, book, trades, peak: peaks.take(book.sides, trades), hole }); hole = false; } next += 1000; }
    const whole = m.type === "snapshot" || m.data.u === 1; if (!book.apply(m.type, m.data)) hole = true; else peaks.rise(m.data);
    if (each) { const from = e; while (e < queue.length && queue[e].time <= at) e += 1; if (book.ready) each(at, m.data, last && at - last <= quiet ? queue.slice(from, e) : [], whole); }
    last = at;
  }
}
