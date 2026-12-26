import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { constants, gunzip } from "node:zlib";
/* The clusters of the candles: what was bought and what was sold at each price while the candle grew. A candle of the
   exchange does not know it, so it is taken from our own recording of the trades: the finished files of the tape, and the
   hour that is being written now. What nobody has recorded is not guessed: the candle says how much of its time was seen, by the second,
   because a broken line loses trades in the middle of a minute too. */
const MIN = 60000, FILES = 72;
const nice = (x) => { const ten = 10 ** Math.floor(Math.log10(x)); return ten * ([1, 2, 5].find((n) => n * ten >= x * (1 - 1e-9)) || 10); };

export class Cells {
  minutes = new Map(); grain = 0;   // the prices are put together by a fiftieth of a thousandth: finer than any row of the picture
  seen = new Map(); last = 0;       // minute: how many of its milliseconds were recorded
  row(t) { const m = Math.floor(t / MIN); let row = this.minutes.get(m); if (!row) this.minutes.set(m, row = new Map()); return row; }
  /** A second has been written. After a hole only this one second is known. */
  mark(t) { const gone = t - this.last, m = Math.floor(t / MIN); this.last = t; this.row(t); this.seen.set(m, (this.seen.get(m) || 0) + (gone > 0 && gone <= 3000 ? gone : 1000)); }
  add(time, price, size, buy) { this.grain ||= nice(price * 2e-5); const row = this.row(time), k = Math.floor(price / this.grain + 1e-6), c = row.get(k); if (c) c[buy ? 0 : 1] += price * size; else row.set(k, buy ? [price * size, 0] : [0, price * size]); }
}

/** The trades of one recorded file. The book in it is not read: only the end of a line, where the trades are. */
export async function readCells(file) {
  const text = await new Promise((ok, no) => gunzip(readFileSync(file), { finishFlush: constants.Z_SYNC_FLUSH }, (e, b) => (e ? no(e) : ok(b.toString("utf8"))))), cells = new Cells();
  let at = 0, n = 0;
  while (at < text.length) {
    let end = text.indexOf("\n", at); if (end < 0) end = text.length; const row = text.slice(at, end); at = end + 1;
    if (row.endsWith("}")) { const t = Number(/^\{"t":(\d+)/.exec(row)?.[1]), x = row.lastIndexOf('"x":'); if (t) try { const list = x < 0 ? [] : JSON.parse(row.slice(x + 4, -1)); cells.mark(t); for (const [, time, price, size, buy] of list) cells.add(time, price, size, buy); } catch { /* cut by the power */ } }
    if (++n % 1000 === 0) await new Promise(setImmediate);   // the bot goes on meanwhile
  }
  return cells;
}

/** Candles out of the minutes: [start, part of it that was recorded, [[row, bought $, sold $], ...]], the lowest row first. */
export function gatherCells(list, { tf, from, to, step, now = Date.now() }) {
  const wide = tf * MIN, out = new Map();
  for (const cells of list) for (const [m, row] of cells.minutes) {
    const t = Math.floor(m * MIN / wide) * wide; if (t < from || t > to) continue;
    let c = out.get(t); if (!c) out.set(t, c = { seen: 0, rows: new Map() }); c.seen += cells.seen.get(m) || 0;
    for (const [k, [b, s]] of row) { const q = Math.floor((k + 0.5) * cells.grain / step + 1e-9), r = c.rows.get(q); if (r) { r[0] += b; r[1] += s; } else c.rows.set(q, [b, s]); }
  }
  return [...out].sort((a, b) => a[0] - b[0]).map(([t, c]) => [t, Math.min(1, c.seen / Math.max(1000, Math.min(now - 2000, t + wide) - t)), [...c.rows].sort((a, b) => a[0] - b[0]).map(([k, [b, s]]) => [k, Math.round(b), Math.round(s)])]);
}

/** The folder of the tape. A file is read once, one after another, in the background; the newest first. */
export class CellStore {
  constructor(recorder) { Object.assign(this, { recorder, kept: new Map(), queue: Promise.resolve() }); }
  look(symbol, { tf, from, to, step }, now = Date.now()) {
    const { dir, tapes, stream } = this.recorder, open = stream ? tapes.get(symbol) : null, list = [], folder = join(dir, symbol); let names = [], left = 0;
    try { names = readdirSync(folder).filter((n) => n.endsWith(".jsonl.gz") && n !== open?.name).sort().reverse(); } catch { /* never recorded */ }
    // A file holds an hour at most, so one begun more than an hour before the picture has nothing for it.
    names = names.filter((n) => { const t = Date.parse(n.slice(0, 10) + "T" + n.slice(11, 19).replace(/-/g, ":") + "Z"); return t >= from - 60 * MIN && t <= to + tf * MIN; }).slice(0, FILES);
    for (const n of names) {
      const file = join(folder, n); let size; try { size = statSync(file).size; } catch { continue; }
      let k = this.kept.get(file);
      if (!k || k.size !== size) { k = { size, cells: null }; const mine = k; this.queue = this.queue.then(async () => { if (this.kept.get(file) !== mine) return; try { mine.cells = await readCells(file); } catch { mine.cells = new Cells(); } }); }
      this.kept.delete(file); this.kept.set(file, k); if (k.cells) list.push(k.cells); else left += 1;
    }
    while (this.kept.size > FILES) this.kept.delete(this.kept.keys().next().value);
    if (open?.cells) list.push(open.cells);
    const rough = Math.max(step, ...list.map((c) => c.grain));
    return { symbol, tf, step: rough, left, recorded: !!open || names.length > 0, candles: gatherCells(list, { tf, from, to, step: rough, now }) };
  }
}
