import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync, gzipSync } from "node:zlib";
import { byHour } from "../core/ice.mjs";
import { oldDay } from "../core/old.mjs";
import { WallEye } from "../core/walleye.mjs";

function zip(text) { const name = Buffer.from("a.data"), h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(name.length, 26); return Buffer.concat([h, name, deflateRawSync(text), Buffer.from("PK\x07\x08 the rest of the zip")]); }
test("an old day of the exchange is read second by second, with its peaks and its holes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "old-")), T = 1797724800000, m = (ms, u, b, type = "delta") => JSON.stringify({ type, ts: T + ms + 3, cts: T + ms, data: { u, b, a: u === 1 ? [["10.1", "7"]] : [] } });
  try {
    writeFileSync(join(dir, "b.zip"), zip([m(300, 1, [["10", "5"]], "snapshot"), m(1200, 2, [["10", "90"]]), m(1300, 3, [["10", "6"]]), m(2500, 4, []), m(12000, 5, []), m(13100, 6, []), m(14100, 9, []), m(15100, 1, [["9", "1"]], "snapshot"), m(16100, 2, [])].join("\n") + "\n"));
    writeFileSync(join(dir, "t.gz"), gzipSync(`timestamp,symbol,side,size,price,x\n${T / 1000 + 0.1},A,Sell,1,10,0\n${T / 1000 + 1.25},A,Sell,84,10,0\n${T / 1000 + 8},A,Buy,3,10.1,0\n${T / 1000 + 12.5},A,Buy,4,10.1,0\n`));
    const got = []; await oldDay(join(dir, "b.zip"), join(dir, "t.gz"), (s) => got.push({ at: (s.t - T) / 1000, b: [...s.book.sides.b][0], n: s.trades.map((x) => x.size), peak: s.peak.b, hole: s.hole }));
    assert.deepEqual(got.map((x) => x.at), [1, 2, 12, 13, 14, 16]);
    assert.deepEqual(got.map((x) => x.hole), [true, false, true, false, false, true]);
    assert.deepEqual(got.map((x) => x.n), [[1], [84], [], [4], [], []], "a trade in the hole belongs to nobody");
    assert.deepEqual(got[1].b, [10, 6]); assert.deepEqual(got[1].peak, [[10, 90]]); assert.deepEqual(got[5].b, [9, 1]);
    writeFileSync(join(dir, "cut.zip"), readFileSync(join(dir, "b.zip")).subarray(0, 60)); await assert.rejects(oldDay(join(dir, "cut.zip"), join(dir, "t.gz"), () => {}));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("a wall is followed to its end: filled before it, or taken away; the other side is only a comparison", () => {
  const T = 36e5 * 5e5, said = [], eye = new WallEye("A", { tick: 0.01, hold: 3, reach: 0.05, on: (what, o) => said.push([what, o]) });
  const book = (mid, wall) => { const b = [], a = []; for (let i = 1; i < 40; i += 1) { const p = +(mid - i / 100).toFixed(2); b.push([p, p === wall ? 500 : 5]); a.push([+(mid + i / 100).toFixed(2), 5]); } return { b, a }; };
  for (let i = 0; i <= 3; i += 1) eye.second(T + i * 1000, book(10, 9.8));
  assert.deepEqual(said.map(([w, o]) => [w, !!o.mirror, o.side, +o.price.toFixed(2)]), [["new", false, 1, 9.82], ["new", true, -1, 10.18]]);
  eye.second(T + 4000, book(9.83, 9.8)); assert.equal(said.length, 2, "touched is not filled: the order waits in a queue");
  eye.second(T + 5000, book(9.82, 9.8)); assert.equal(said.at(-1)[0], "filled"); const o = said.at(-1)[1]; assert.equal(o.broken, 0);
  eye.second(T + 65000, book(9.92, 9.8)); assert.ok(Math.abs(o.after[1] - (9.92 / 9.82 - 1)) < 1e-9);
  eye.second(T + 70000, book(9.7)); assert.equal(o.broken, T + 70000);
  const gone = [], second = new WallEye("A", { tick: 0.01, hold: 3, reach: 0.05, on: (what, x) => gone.push(what) }); for (let i = 0; i <= 3; i += 1) second.second(T + i * 1000, book(10, 9.8)); second.second(T + 4000, book(10)); assert.deepEqual(gone, ["new", "new", "pulled"]);
});
test("a flock of icebergs in one hour is one case", () => {
  const H = 36e5, e = (h, x) => ({ symbol: "A", t: h * H, after: { 15: x } });
  const r = byHour([e(1, 0.01), e(1, 0.03), e(2, 0.01), e(3, 0.03), e(4, null)], 15); assert.equal(r.n, 3); assert.ok(Math.abs(r.mean - 2) < 1e-9); assert.ok(r.t > 2 && r.t < 4); assert.equal(byHour([e(1, 1)], 15).mean, null);
});
