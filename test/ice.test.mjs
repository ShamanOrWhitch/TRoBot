import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { IcebergWatch } from "../core/density.mjs";
import { IceEye, score } from "../core/ice.mjs";
import { Recorder } from "../core/recorder.mjs";
import { readTape } from "../core/tape.mjs";

const any = { part: 0, hits: 1, warm: 0 };
const hit = (id, price, size, side = "Sell", time = 1e12) => ({ id, price, size, side, time });
test("a big order eaten nearly to its end is no iceberg", () => {
  const w = new IcebergWatch({ worth: 100 }); w.update({ b: [[1, 1000]], a: [[1.01, 50]] }, [], 1);
  assert.equal(w.update({ b: [[1, 100]], a: [[1.01, 50]] }, [hit("x", 1, 900)], 2).b.length, 0);
  const p = new IcebergWatch({ worth: 100 }); p.update({ b: [[1, 10]], a: [[1.01, 50]] }, [], 1);
  assert.equal(p.update({ b: [[1, 10]], a: [[1.01, 50]] }, [hit("z", 1, 300)], 2, { b: [[1, 250]], a: [] }).b.length, 0, "between two looks 250 stood there");
  assert.equal(w.update({ b: [[1, 100]], a: [[1.01, 50]] }, [hit("y", 1, 2200)], 3).b.length, 1, "three times more than the thousand it showed");
});
test("the eye remembers an iceberg: noticed once, broken or not, and where the price went after it", () => {
  const T = 1e12, said = [], eye = new IceEye("A", { ...any, worth: 100, on: (what, e) => said.push([what, e]) }), book = (b, a) => ({ b: [[b, 50], [b - 0.1, 50]], a: [[a, 50], [a + 0.1, 50]] });
  eye.second(T, book(10, 10.02), []);
  for (let i = 1; i <= 5; i += 1) eye.second(T + i * 1000, book(10, 10.02), [hit("t" + i, 10, 60, "Sell", T + i * 1000)]);
  assert.equal(said.length, 1); const e = said[0][1]; assert.equal(e.side, 1); assert.equal(e.price, 10); assert.equal(e.worth, 3000, "it goes on growing"); assert.equal(e.mid, 10.01);
  eye.second(e.t + 60000, book(10.11, 10.13), []); assert.ok(Math.abs(e.after[1] - (10.12 / 10.01 - 1)) < 1e-9); assert.equal(e.broken, false);
  eye.second(e.t + 200000, book(9.8, 9.82), []); assert.ok(!("5" in e.after));
  eye.second(e.t + 300000 + 40000, book(9.8, 9.82), []); assert.equal(e.after[5], null, "a hole in the tape says nothing");
  eye.second(e.t + 900000, book(9.9, 9.92), []); assert.ok(e.after[15] < 0); eye.second(e.t + 3600000, book(10.2, 10.22), []); assert.ok(e.after[60] > 0);
  assert.deepEqual(said.map((x) => x[0]), ["new", "end", "done"]); assert.equal(eye.waiting.length, 0);
  assert.deepEqual(score([e, { after: { 15: 0.01 } }, { after: {} }], 15), { minutes: 15, n: 2, up: 1, down: 1, mean: (e.after[15] + 0.01) / 2 });
});
test("big is measured by the coin: small change on a busy coin is not noticed, nor one single stroke", () => {
  const T = 6e4 * 1e7, run = (size) => { const got = [], eye = new IceEye("A", { on: (what, e) => what === "new" && got.push(e) }), book = { b: [[100, 5]], a: [[101, 5]] };
    for (let i = 0; i < 420; i += 1) { const l = [hit("a" + i, 101 + i, 100, "Buy", T + i * 1000)]; if (i > 400) l.push(hit("b" + i, 100, size, "Sell", T + i * 1000)); eye.second(T + i * 1000, book, l); } return got; };
  assert.equal(run(50).length, 0); const [e] = run(500); assert.ok(e); assert.equal((e.t - T) / 1000 >= 405, true);
});
test("a selling iceberg that the price goes through is broken", () => {
  const T = 1e12, eye = new IceEye("A", { ...any, worth: 100 }), got = []; eye.on = (what, e) => got.push([what, e]);
  eye.second(T, { b: [[9.9, 5]], a: [[10, 50]] }, []); eye.second(T + 1000, { b: [[9.9, 5]], a: [[10, 50]] }, [hit("1", 10, 200, "Buy", T + 500)]);
  eye.second(T + 2000, { b: [[10.1, 5]], a: [[10.2, 50]] }, []); const e = got[0][1]; assert.equal(e.side, -1); assert.equal(e.broken, true); assert.equal(e.end, T + 2000);
});
test("the recording: off until asked, goes on after a restart, stops on a full disk and never throws", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ice-")), made = []; let free = 1e12;
  class Fake { constructor() { this.readyState = 1; made.push(this); } send(x) { this.asked = JSON.parse(x); } close() {} say(m) { this.onmessage({ data: JSON.stringify(m) }); } }
  const make = () => new Recorder({ file: join(dir, "tape.json"), journal: join(dir, "ice.jsonl"), dir: join(dir, "tape"), socket: Fake, free: () => free, eye: any });
  try {
    writeFileSync(join(dir, "tape.json"), JSON.stringify({ coins: ["AUSDT"] }));
    let r = make(); assert.equal(made.length, 0); assert.equal(r.view("AUSDT").on, false);
    r.set(true); clearInterval(r.clock); r.set(true); assert.equal(made.length, 1); made[0].onopen(); assert.deepEqual(made[0].asked.args, ["orderbook.200.AUSDT", "publicTrade.AUSDT"]);
    const T = Date.now(); r.second(T); assert.equal(r.seconds, 0, "no book, no second");
    made[0].say({ topic: "orderbook.200.AUSDT", type: "snapshot", data: { u: 5, b: [["10", "500"]], a: [["10.1", "500"]] } }); r.second(T);
    for (let i = 1; i < 12; i += 1) { if (i === 3) for (const [u, size] of [[6, "700"], [7, "500"]]) made[0].say({ topic: "orderbook.200.AUSDT", type: "delta", data: { u, b: [["10", size]], a: [] } }); made[0].say({ topic: "publicTrade.AUSDT", data: [{ i: "t" + i, p: "10", v: "400", S: "Sell", T: T + i * 1000 }] }); r.second(T + i * 1000); }
    const v = r.view("AUSDT"); assert.equal(v.here.length, 1); assert.equal(v.list[0].price, 10); assert.equal(r.seconds, 12);
    const tape = join(dir, "tape", "AUSDT"); await r.close(); r.save();
    const rows = [...readTape(join(tape, readdirSync(tape)[0]))]; assert.equal(rows.length, 12); assert.deepEqual(rows.filter((x) => x.peak).map((x) => x.peak), [{ b: [[10, 700]], a: [] }], "seven hundred stood there for a moment"); assert.equal(readFileSync(join(dir, "ice.jsonl"), "utf8").trim().split("\n").length, 1);
    r = make(); clearInterval(r.clock); assert.equal(made.length, 2, "it was on, so it goes on"); assert.equal(r.view("AUSDT").list.length, 1); assert.equal(r.view("AUSDT").list[0].cut, true, "it does not stand for ever"); assert.equal(r.seconds, 12);
    free = 1e9; assert.equal(r.full(), true); assert.equal(r.view("AUSDT").live, false); assert.match(r.view("AUSDT").error, /меньше 2 ГБ/);
    free = 1e12; r.set(true); clearInterval(r.clock); assert.equal(made.length, 3); r.tapes.get("AUSDT").second = () => { throw Error("диск пропал"); }; r.stream.books.get("AUSDT").ready = true; r.second(); assert.match(r.view("AUSDT").error, /диск пропал/); await r.close();
    r = new Recorder({ file: join(dir, "none.json"), journal: join(dir, "ice.jsonl"), dir: join(dir, "tape.json", "x"), socket: Fake }); r.set(true); assert.match(r.view("AUSDT").error, /не началась/); await r.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
