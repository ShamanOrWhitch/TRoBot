import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Online } from "../core/online.mjs";
import { Book, Feed, Stream } from "../core/stream.mjs";
import { Tape, readTape, sizeOf } from "../core/tape.mjs";

const whole = { u: 10, b: [["1.1", "5"], ["1.0", "7"]], a: [["1.2", "3"], ["1.3", "9"]] };
test("the book is put together from its pieces, a missed piece makes it begin anew", () => {
  const b = new Book(); assert.equal(b.apply("delta", { u: 5, b: [["1", "1"]] }), false, "a piece before the whole");
  assert.ok(b.apply("snapshot", whole)); assert.ok(b.apply("delta", { u: 11, b: [["1.1", "0"], ["1.05", "2"]], a: [["1.2", "4"]] }));
  assert.deepEqual(b.view(), { b: [[1.05, 2], [1, 7]], a: [[1.2, 4], [1.3, 9]] });
  assert.equal(b.apply("delta", { u: 13, b: [] }), false); assert.equal(b.ready, false); assert.deepEqual(b.view(), { b: [], a: [] });
  assert.ok(b.apply("snapshot", whole)); assert.ok(b.apply("delta", { u: 1, b: [["2", "1"]], a: [] }), "the exchange has started again"); assert.deepEqual(b.view().b, [[2, 1]]);
});
test("the line: subscribes, hears trades, opens anew after silence, a gap or a break; a pong is not the market", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1e12 });
  const made = [], heard = [], said = [];
  class Fake { constructor() { this.sent = []; this.readyState = 1; made.push(this); } send(x) { this.sent.push(JSON.parse(x)); } close() { this.closed = true; } say(m) { this.onmessage({ data: JSON.stringify(m) }); } }
  const s = new Stream(["AUSDT"], { trades: (c, l) => heard.push([c, ...l]), state: (x) => said.push(x) }, { socket: Fake });
  s.start(); made[0].onopen(); assert.deepEqual(made[0].sent[0].args, ["orderbook.200.AUSDT", "publicTrade.AUSDT"]);
  const snap = { topic: "orderbook.200.AUSDT", type: "snapshot", ts: 1, data: whole };
  made[0].say(snap); made[0].say({ topic: "publicTrade.AUSDT", data: [{ i: "x", p: "1.2", v: "3", S: "Buy", T: 7 }] });
  assert.deepEqual(heard, [["AUSDT", { id: "x", price: 1.2, size: 3, side: "Buy", time: 7 }]]);
  t.mock.timers.tick(10000); made[0].say({ op: "pong" }); t.mock.timers.tick(6000); assert.ok(made[0].closed); assert.equal(s.books.get("AUSDT").ready, false);
  t.mock.timers.tick(1000); assert.equal(made.length, 2); made[1].say(snap); made[0].say(snap);
  made[1].say({ ...snap, type: "delta", data: { u: 12, b: [], a: [] } }); assert.match(said.at(-1), /пропущен кусок/);
  t.mock.timers.tick(1000); assert.equal(made.length, 3); made[2].onclose(); assert.equal(s.breaks, 3);
  s.stop(); t.mock.timers.tick(60000); assert.equal(made.length, 3, "a stopped line stays closed");
});
test("the tape gives back what was written, second by second, also when the power cut the file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tape-")); try {
    const b = new Book(), tape = new Tape(dir, "AUSDT"), T = Date.UTC(2026, 0, 1, 5, 59, 30), want = []; b.apply("snapshot", whole);
    for (let i = 0; i < 60; i += 1) {   // over the edge of an hour
      if (i) b.apply("delta", { u: 10 + i, b: [["1.1", String(i % 3)]], a: [["1.2", String(i)]] });
      const x = i % 4 ? [] : [{ id: "t" + i, time: T + i, price: 1.1, size: i + 1, side: i % 8 ? "Buy" : "Sell" }];
      tape.trade(x); if (i === 40) tape.hole(); tape.second(b, T + i * 1000); want.push({ t: T + i * 1000, whole: [0, 30, 40].includes(i), book: b.view(), trades: x });
    }
    const first = tape.ended; await tape.close(); await first; const files = readdirSync(join(dir, "AUSDT")).map((f) => join(dir, "AUSDT", f)); assert.equal(files.length, 2);
    assert.deepEqual(files.flatMap((f) => [...readTape(f)]), want); assert.equal(sizeOf(dir), tape.bytes);
    const raw = readFileSync(files[0]); writeFileSync(files[0], raw.subarray(0, raw.length - 40));
    const cut = [...readTape(files[0])]; assert.ok(cut.length >= 20, "only " + cut.length); assert.deepEqual(cut, want.slice(0, cut.length));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("the desk reads the open line; when the line is bad it asks the exchange, and a gap in the trades is filled", async () => {
  const made = []; class Fake { constructor() { this.readyState = 1; made.push(this); } send() {} close() { this.closed = true; } say(m) { this.onmessage({ data: JSON.stringify(m) }); } }
  let asked = [], past = [{ id: "old", price: 1.1, size: 1, side: "Sell", time: 5 }, { id: "x", price: 1.2, size: 3, side: "Buy", time: 7 }];
  const api = { book: async () => { asked.push("book"); return { b: [[1, 1]], a: [[2, 1]] }; }, trades: async () => { asked.push("trades"); return past; } };
  const w = new Online(api, { coins: ["AUSDT", "BUSDT"], config: { symbol: "AUSDT" } }, () => {}, () => {}), feed = w.feed = new Feed(api, "x", { socket: Fake, fresh: 60 });
  const snap = (s) => ({ topic: "orderbook.1000." + s, type: "snapshot", ts: 1, data: whole }), hear = (i) => { made[i].say(snap("AUSDT")); made[i].say({ topic: "publicTrade.AUSDT", data: [{ i: "x", p: "1.2", v: "3", S: "Buy", T: 7 }] }); };
  try {
    assert.equal((await w.look("AUSDT")).wire, false); assert.deepEqual(asked, ["book", "trades"]); asked = [];
    hear(0); const l = await w.look("AUSDT"); assert.equal(l.wire, true); assert.deepEqual(l.book.b[0], [1.1, 5]); assert.deepEqual(l.trades.map((t) => t.id), ["x", "old"], "newest first, none twice");
    await w.look("AUSDT"); assert.deepEqual(asked, ["trades"], "the past is asked for once"); asked = [];
    assert.equal((await w.look("BUSDT")).wire, false, "a coin that is not on the screen does not take the line"); assert.equal(made.length, 1); asked = [];
    made[0].say({ ...snap("AUSDT"), type: "delta", data: { u: 12, b: [], a: [] } }); assert.equal((await w.look("AUSDT")).wire, false, "a missed piece"); asked = [];
    await new Promise((r) => setTimeout(r, 1100)); past = [{ id: "gap", price: 1, size: 1, side: "Buy", time: 9 }]; hear(1);
    assert.deepEqual((await w.look("AUSDT")).trades.map((t) => t.id), ["gap", "x"]); assert.deepEqual(asked, ["trades"]);
    await new Promise((r) => setTimeout(r, 90)); assert.equal((await w.look("AUSDT")).wire, false, "an old book is not shown as a live one");
    w.purse.set({ symbol: "BUSDT" }); await w.look("BUSDT"); assert.ok(made[1].closed); assert.equal(made.length, 3); assert.equal(feed.symbol, "BUSDT");
  } finally { feed.stop(); }
  assert.ok(made.at(-1).closed);
});
