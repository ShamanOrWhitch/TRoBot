import { test } from "node:test";
import assert from "node:assert/strict";
import { PlayerWatch } from "../core/player.mjs";
import { LiveRefill, RefillWatch } from "../core/refill.mjs";
import { WallFollow, WallHeat } from "../core/walleye.mjs";
const sell = (id, time, price, size) => ({ id, time, price, size, side: "Sell" });
test("the owner's iceberg: a hundred is bought up, and a hundred stands there again, in one heap with the orders of others", () => {
  const w = new RefillWatch(); w.piece(0, { b: [["10", "5000"], ["9.9", "3000"]], a: [["10.1", "50"]] }, [], true);
  for (let i = 1; i <= 100; i += 1) {
    // at 10 a new hundred comes at once or one change later; at 9.9 nothing comes back
    w.piece(i * 1000, { b: [["10", i % 2 ? "4900" : "5000"], ["9.9", String(3000 - i * 20)]], a: [] }, [sell("a" + i, i * 1000, 10, 100), sell("b" + i, i * 1000, 9.9, 20)]);
    if (i % 2) w.piece(i * 1000 + 100, { b: [["10", "5000"]], a: [] }, []);
  }
  const f = w.icebergs(100200); assert.equal(f.a.length, 0); const [x, plain] = f.b;
  assert.equal(x.price, 10); assert.equal(x.hits, 100); assert.equal(x.size, 10000, "twice what was ever shown"); assert.equal(x.times, 1); assert.deepEqual(x.chunk, { size: 100, n: 100 });
  assert.equal(plain.price, 9.9); assert.ok(plain.times < 0.05); assert.equal(w.icebergs(50000).b.length, 0, "not a minute yet");
  w.piece(101000, { b: [["10", "0"]], a: [] }, []); assert.equal(w.found(101000).b.length, 1, "eaten to the end: it is gone");
});
test("on the live line a trade that comes late is still put before the change it has made", () => {
  const l = new LiveRefill(), T = 1e12; l.piece(T, { b: [["10", "1000"]], a: [] }, true);
  l.piece(T + 1000, { b: [["10", "400"]], a: [] }, false); l.look(); l.trade([sell("x", T + 990, 10, 600)]); l.piece(T + 1700, { b: [], a: [] }, false); l.look(); for (const d of [1800, 1900, 3000]) l.piece(T + d, { b: [], a: [] }, false); l.look();
  const [x] = l.watch.found(T + 3000).b; assert.equal(x.hits, 0, "six hundred were eaten and did not come back"); assert.equal(x.strokes, 1);
});
test("an order that rides with the wall is filled only when the price jumps over it", () => {
  const got = [], r = new WallFollow("A", { tick: 0.01, on: (what, o) => got.push(o) }), book = (m) => ({ b: [[+(m - 0.01).toFixed(2), 5]], a: [[+(m + 0.01).toFixed(2), 5]] }), wall = (p) => ({ b: [{ price: p, times: 20 }], a: [] });
  r.second(1000, book(10), wall(9.9)); r.second(2000, book(9.95), wall(9.85)); assert.equal(got.length, 0, "it rode away in time");
  r.second(3000, book(9.8), wall(9.7)); assert.equal(got.length, 1); assert.ok(Math.abs(got[0].price - 9.87) < 1e-9); r.second(63000, book(9.97), wall(9.9)); assert.ok(got[0].after[1] > 0.01);
});
test("the prices where walls stood longest are remembered when the walls are gone", () => {
  const h = new WallHeat({ tick: 0.01, least: 100, reach: 0.05 }), book = { b: [[9.99, 5]], a: [[10.01, 5]] };
  for (let i = 0; i < 400; i += 1) h.second(i * 1000, book, { b: i < 300 ? [{ price: 9.8, times: 20 }] : [], a: i < 50 ? [{ price: 10.2, times: 20 }] : [] });
  const top = h.second(400000, book, { b: [], a: [] }); assert.deepEqual(top.b.map((x) => x.price), [9.8]); assert.equal(top.a.length, 0, "fifty seconds are not enough");
});
test("a hidden player: six hundred dollars again and again on one side, whatever the price; a robot that comes alone is not him", () => {
  const run = (alone, both) => { const got = [], w = new PlayerWatch("A", { on: (what, p) => got.push([what, p]) }), T = 1e12; let last;
    for (let i = 0; i < 100; i += 1) { const price = 1 + i / 1000, t = T + i * 20000, side = both && i % 3 === 0 ? "Buy" : "Sell"; w.add([...(alone ? [] : [{ id: "o" + i, time: t, price, size: 7 + i, side }]), { id: "p" + i, time: t, price, size: Math.floor(6000 / price) / 10, side }]); last = w.look(t + 1000); } return { got, last, w, T }; };
  const { got, last, w, T } = run(); assert.equal(got.length, 1); assert.equal(last.length, 1); assert.equal(last[0].side, 1); assert.equal(Math.round(last[0].piece), 600); assert.equal(last[0].n, 100); assert.ok(Math.abs(last[0].worth - 60000) < 20);
  assert.equal(run(true).last.length, 0); assert.equal(run(false, true).last.length, 0); w.look(T + 6e6); assert.equal(got.at(-1)[0], "end"); assert.equal(w.look(T + 6e6).length, 0);
});
