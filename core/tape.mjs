import { closeSync, mkdirSync, openSync, readFileSync, readdirSync, statSync, writeSync } from "node:fs";
import { join } from "node:path";
import { constants, createGzip, gunzipSync } from "node:zlib";
import { Cells } from "./cells.mjs";
/* The recorded order book: our own, second by second, or an old day of Bybit put into the same form by tools/old.mjs.
   One line a second: the levels that have changed and every trade. The first line of a file has the whole book, so each
   file is read by itself. {t, b, a, s: 1 when the book is whole, x: [[id, time, price, size, 1 = Buy], ...],
   m: {b, a}: at the prices traded in this second, the most that stood there, when it is more than what is left} */
const HOUR = 36e5;
export function sizeOf(dir) { let n = 0; try { for (const f of readdirSync(dir, { withFileTypes: true })) n += f.isDirectory() ? sizeOf(join(dir, f.name)) : statSync(join(dir, f.name)).size; } catch { /* no folder yet */ } return n; }

export class Tape {
  constructor(dir, symbol) { Object.assign(this, { dir: join(dir, symbol), last: null, trades: [], lines: 0, bytes: 0 }); mkdirSync(this.dir, { recursive: true }); }
  trade(list) { for (const t of list) this.trades.push([t.id, t.time, t.price, t.size, t.side === "Buy" ? 1 : 0]); }
  /** The line has broken: the next line has the whole book again, so the hole can be seen. */
  hole() { this.last = null; }
  second(book, t, peak) {
    if (!this.gz || Math.floor(t / HOUR) !== this.hour) { this.close(); this.begin(t); }
    const line = { t }, whole = !this.last;
    for (const side of ["b", "a"]) {
      const now = book.sides[side], old = this.last?.[side], out = [];
      for (const [p, s] of now) if (old?.get(p) !== s) out.push([p, s]);
      if (old) for (const p of old.keys()) if (!now.has(p)) out.push([p, 0]);
      if (out.length) line[side] = out;
    }
    if (whole) line.s = 1; if (peak?.b.length || peak?.a.length) line.m = peak;
    if (this.trades.length) line.x = this.trades.splice(0);
    this.cells.mark(t); for (const [, time, price, size, buy] of line.x || []) this.cells.add(time, price, size, buy);   // the same as is in the file
    this.last = { b: new Map(book.sides.b), a: new Map(book.sides.a) };
    this.gz.write(JSON.stringify(line) + "\n"); this.lines += 1;
    if (this.lines % 10 === 0) this.gz.flush(constants.Z_SYNC_FLUSH);   // the light goes off here: ten seconds are lost, not the hour
  }
  begin(t) {
    this.hour = Math.floor(t / HOUR); this.last = null; this.cells = new Cells(); this.name = new Date(t).toISOString().slice(0, 19).replace(/:/g, "-") + ".jsonl.gz";
    const fd = openSync(join(this.dir, this.name), "a"), gz = this.gz = createGzip();
    // An error thrown here would kill the whole bot: it is only remembered.
    gz.on("data", (d) => { try { writeSync(fd, d); this.bytes += d.length; } catch (e) { this.failed = e.message; } }); this.ended = new Promise((ok) => gz.on("end", () => { closeSync(fd); ok(); }));
  }
  close() { this.gz?.end(); this.gz = null; return this.ended; }
}

/** The book changes ten times a second and is written once: the most that stood at a price in between is kept here. */
export class Peaks {
  most = { b: new Map(), a: new Map() };
  rise(piece) { for (const side of ["b", "a"]) for (const [p, s] of piece[side] || []) { const price = Number(p), size = Number(s), m = this.most[side]; if (size > (m.get(price) || 0)) m.set(price, size); } }
  /** Only for the prices traded in this second, and only what is more than what is left there. */
  take(sides, trades) {
    const out = { b: [], a: [] };
    for (const side of ["b", "a"]) { const m = this.most[side]; for (const p of new Set(trades.filter((t) => (t.side === "Sell") === (side === "b")).map((t) => t.price))) if (m.get(p) > (sides[side].get(p) || 0)) out[side].push([p, m.get(p)]); m.clear(); }
    return out;
  }
}

/** The recorded seconds, one by one: {t, book: {b, a}, trades, whole, peak}. A file cut by the power is read up to the cut. */
export function* readTape(file) {
  const text = gunzipSync(readFileSync(file), { finishFlush: constants.Z_SYNC_FLUSH }).toString("utf8"), sides = { b: new Map(), a: new Map() };
  for (const row of text.split("\n")) {
    let l; try { l = JSON.parse(row); } catch { continue; }   // the last line may be a half
    if (l.s) { sides.b.clear(); sides.a.clear(); }
    for (const side of ["b", "a"]) for (const [p, s] of l[side] || []) if (s) sides[side].set(p, s); else sides[side].delete(p);
    yield { t: l.t, whole: !!l.s, ...(l.m ? { peak: l.m } : {}), book: { b: [...sides.b].sort((x, y) => y[0] - x[0]), a: [...sides.a].sort((x, y) => x[0] - y[0]) }, trades: (l.x || []).map(([id, time, price, size, buy]) => ({ id, time, price, size, side: buy ? "Buy" : "Sell" })) };
  }
}
