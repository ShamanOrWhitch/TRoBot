import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CellStore, Cells, gatherCells, readCells } from "../core/cells.mjs";
import { Tape } from "../core/tape.mjs";

const H = Date.UTC(2026, 11, 26, 9), MIN = 60000, book = { sides: { b: new Map([[1.9, 5]]), a: new Map([[1.9001, 5]]) } };
const deal = (time, price, size, side) => ({ id: "x", time, price, size, side });
const temp = (t) => { const dir = mkdtempSync(join(tmpdir(), "trobot-cells-")); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const ready = async (store, symbol, ask, now) => { store.look(symbol, ask, now); await store.queue; return store.look(symbol, ask, now); };

test("bought and sold are counted at their own price, by candles", () => {
  const c = new Cells(); c.add(H, 1.9, 10, 1); c.add(H + 1000, 1.9, 5, 0); c.add(H + 1000, 1.9012, 100, 0); c.add(H + 5 * MIN, 1.9, 1, 1); for (let i = 0; i < 60; i += 1) c.mark(H + i * 1000);
  const [a, b] = gatherCells([c], { tf: 5, from: H, to: H + 5 * MIN, step: 0.001, now: H + 100 * MIN });
  assert.deepEqual(a[2], [[1900, 19, 10], [1901, 0, 190]]); assert.equal(a[0], H); assert.equal(a[1], 0.2, "one minute out of five was seen"); assert.deepEqual(b[2], [[1900, 2, 0]]);
});
test("a line broken in the middle of a minute is told, not only whole minutes that are missing", () => {
  const c = new Cells(); for (let i = 0; i < 300; i += 1) if (i < 100 || i >= 160) c.mark(H + i * 1000);
  assert.equal(gatherCells([c], { tf: 5, from: H, to: H, step: 1, now: H + 100 * MIN })[0][1], 0.8);
});
test("a price on the edge of a row stays in its row, on cheap and on dear coins", () => {
  for (const [tick, from] of [[0.0001, 19000], [0.1, 870000], [0.00001, 4100], [0.01, 340000]]) for (let i = 0; i < 300; i += 1) {
    const c = new Cells(), p = Number(((from + i) * tick).toFixed(6)), step = tick * 100; c.add(H, p, 1, 1);
    assert.equal(gatherCells([c], { tf: 1, from: H, to: H, step })[0][2][0][0], Math.floor((from + i) / 100), String(p));
  }
});
test("the finished hours and the hour being written make one picture, no trade twice", async (t) => {
  const dir = temp(t), tape = new Tape(dir, "XRPUSDT"), rec = { dir, tapes: new Map([["XRPUSDT", tape]]), stream: {} }, store = new CellStore(rec), ask = { tf: 240, from: H - 2 * 36e5, to: H, step: 0.001 }, ended = [];
  for (let i = 0; i < 3; i += 1) { const at = H + i * 36e5; tape.trade([deal(at, 1.9, 100, i ? "Sell" : "Buy")]); tape.second(book, at); ended.push(tape.ended); }
  await Promise.all(ended.slice(0, 2)); const now = H + 2 * 36e5 + 1000;
  const first = store.look("XRPUSDT", ask, now); assert.equal(first.left, 2, "the files are read in the background"); await store.queue;
  const sum = (v) => v.candles.flatMap((c) => c[2]).reduce((x, r) => [x[0] + r[1], x[1] + r[2]], [0, 0]);
  const seen = store.look("XRPUSDT", ask, now); assert.equal(seen.left, 0); assert.deepEqual(sum(seen), [190, 380]);
  await tape.close(); rec.stream = null; assert.deepEqual(sum(await ready(store, "XRPUSDT", ask, now)), [190, 380], "the recording is off: the last hour is read from its file");
});
test("a file cut by the power is read up to the cut", async (t) => {
  const dir = temp(t), tape = new Tape(dir, "A"); for (let i = 0; i < 400; i += 1) { tape.trade([deal(H + i * 1000, 1.9 + Math.random() / 100, Math.random(), "Buy")]); tape.second(book, H + i * 1000); }
  await tape.close(); const file = join(dir, "A", readdirSync(join(dir, "A"))[0]), all = readFileSync(file); writeFileSync(file, all.subarray(0, Math.floor(all.length / 2)));
  const n = (await readCells(file)).minutes.size; assert.ok(n >= 1 && n < 7, String(n));
});
test("a coin nobody has recorded, and a broken file", async (t) => {
  const dir = temp(t), store = new CellStore({ dir, tapes: new Map(), stream: null }), ask = { tf: 60, from: H, to: H, step: 1 };
  assert.deepEqual([store.look("NOPE", ask).recorded, store.look("NOPE", ask).candles], [false, []]);
  new Tape(dir, "B"); writeFileSync(join(dir, "B", "2026-12-26T10-00-00.jsonl.gz"), "not a gzip"); const v = await ready(store, "B", ask, H + MIN); assert.equal(v.left, 0); assert.deepEqual(v.candles, []);
});
