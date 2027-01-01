import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { cmo, regime, rsi, second, swings, touches } from "../core/indicators.mjs";
import { IcebergWatch, WallWatch, ladder, roundTo, stands, walls } from "../core/density.mjs";
import { PaperBroker } from "../core/paper.mjs";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buyerAt, DEFAULTS, Engine, cleanConfig, compass, may, plan } from "../core/engine.mjs";
import { Replay, live, prepare } from "../core/replay.mjs";
import { gather } from "../core/history.mjs";
import { readSafe, writeSafe } from "../core/disk.mjs";
import { candidates, rhythm } from "../core/scan.mjs";
import { Bybit } from "../core/bybit.mjs";

const wave = (n, f, v = () => 100) => Array.from({ length: n }, (_, i) => { const c = f(i), o = f(i - 1); return { t: i * 9e5, o, c, h: Math.max(o, c) + 0.02, l: Math.min(o, c) - 0.02, v: v(i) }; });
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, a + " is not " + b);

test("the owner's ladder: 80 is 8, 12, 16, 20 and 24 stay; a dear first order makes it shorter", () => {
  assert.deepEqual(ladder(80), [8, 12, 16, 20]);
  assert.equal(80 - ladder(80).reduce((a, x) => a + x), 24);
  assert.deepEqual(ladder(80, { min: 11 }), [11, 16.5, 22]);
  for (const min of [1, 5, 9, 11, 20, 40, 56]) assert.ok(ladder(80, { min }).reduce((a, x) => a + x, 0) <= 56);
  assert.deepEqual(ladder(80, { min: 60 }), []);
  assert.deepEqual(ladder(150, { kind: "double", min: 10 }), [10, 20, 40, 80]);
  assert.deepEqual(ladder(100, { kind: "double", min: 10 }), [10, 20, 40]);
  assert.deepEqual(ladder(130, { kind: "double", min: 10 }), [10, 20, 40, 60]);
});
test("walls stand out many times, orders go before them, negative steps behind", () => {
  const bids = Array.from({ length: 100 }, (_, i) => [roundTo(1 - i * 0.001, 0.001), i === 10 || i === 11 || i === 40 ? 5000 : 10]);
  const w = walls(bids, { factor: 100 });
  assert.deepEqual(w.map((x) => x.price), [0.99, 0.989, 0.96]); assert.equal(w[0].times, 500);
  assert.deepEqual(stands(w, 1, { tick: 0.001, before: 2 }).map((s) => s.price), [0.992, 0.962]);
  assert.deepEqual(stands(w, 1, { tick: 0.001, before: -1 }).map((s) => s.price), [0.989, 0.959]);
  assert.deepEqual(stands([{ price: 1.1 }], -1, { tick: 0.001, before: 2 }).map((s) => s.price), [1.098]);
  assert.deepEqual(walls(bids, { factor: 100, from: 0.98 }).length, 2);
});
test("a wall that blinks is not trusted", () => {
  const w = new WallWatch(8000), x = [{ price: 1, size: 9 }];
  assert.equal(w.proven(w.update("b", x, 0)).length, 0); assert.equal(w.proven(w.update("b", x, 9000)).length, 1);
  w.update("b", [], 10000); assert.equal(w.proven(w.update("b", x, 11000)).length, 0);
});
test("an iceberg is found by what it has eaten, not by what it shows", () => {
  const w = new IcebergWatch({ worth: 100 }), book = { b: [[1, 50]], a: [[1.01, 50]] };
  w.update(book, [{ id: "old", price: 1, size: 9999, side: "Sell", time: 1 }], 10);
  const hit = (n, side, price) => ({ id: side + n, price, size: 60, side, time: 10 + n });
  assert.equal(w.update(book, [hit(1, "Sell", 1)], 20).b.length, 0);
  const got = w.update(book, [hit(1, "Sell", 1), hit(2, "Sell", 1), hit(3, "Sell", 1)], 30);
  assert.equal(got.b.length, 1); assert.equal(got.b[0].size, 180); assert.equal(got.a.length, 0);
  assert.equal(w.update({ b: [[0.99, 5]], a: book.a }, [], 40).b.length, 0, "a broken iceberg still counts");
});
test("indicators", () => {
  assert.equal(cmo([1, 2, 3, 4], 3), 100); assert.equal(cmo([4, 3, 2, 1], 3), -100); assert.equal(cmo([1, 1, 1, 1], 3), 0); near(cmo([1, 3, 2, 4], 3), 60); assert.equal(cmo([1], 3), null);
  assert.equal(rsi(Array.from({ length: 20 }, (_, i) => i)), 100); assert.equal(rsi(Array.from({ length: 20 }, () => 5)), 50);
  assert.equal(regime(wave(80, (i) => 10 + i * 0.1)).kind, "up"); assert.equal(regime(wave(80, (i) => 20 - i * 0.1)).kind, "down"); assert.equal(regime(wave(80, (i) => 10 + Math.sin(i / 3))).kind, "range");
  const p = swings(wave(100, (i) => 10 + Math.sin(i / 5)), 1); assert.ok(p.length >= 4); p.slice(1).forEach((x, i) => assert.notEqual(x.high, p[i].high));
});
test("the second bottom: not lower than the first, with less strength in the fall", () => {
  const path = (deep) => (i) => i < 40 ? 20 - i * 0.2 : i < 55 ? 12 + (i - 40) * 0.2 : i < 75 ? 15 - (i - 55) * (3 - deep) / 20 : 12 + deep + (i - 75) * 0.2;
  assert.equal(second(wave(85, path(0.15)), 1), true); assert.equal(second(wave(85, path(-1)), 1), false);
  const top = touches(wave(120, (i) => 10 + Math.sin(i / 5)), true); assert.ok(top.touches >= 3); near(top.price, 11, 0.05);
});

const calm = { ma: 1.05, cmo: -60, rsi: 28, atr: 0.01, regime: { kind: "range", straight: 0.1, lean: 0 }, bottom: false, top: false, ceiling: null, floor: null, levels: [] };
const m = { price: 1, tick: 0.0001, qtyStep: 0.1, minWorth: 5, bids: [0.995, 0.99, 0.985, 0.98].map((price) => ({ price })), asks: [1.005, 1.01, 1.015, 1.02].map((price) => ({ price })) };
const flat = { qty: 0, avg: 0, tag: null }, C = { ...DEFAULTS, turn: "keep", mode: "range", grid: true }, worth = (list, side) => list.filter((o) => o.side === side).reduce((a, o) => a + o.qty * o.price, 0);
test("the switch: up only buys, down only sells, a range does both and puts less where it leans to break", () => {
  const up = plan(C, "up", calm, flat, m), down = plan(C, "down", calm, flat, m), both = plan(C, "range", calm, flat, m);
  assert.ok(up.length === 4 && up.every((o) => o.side === "Buy" && o.price < 1)); assert.ok(down.length === 4 && down.every((o) => o.side === "Sell" && o.price > 1)); assert.equal(both.length, 8);
  near(worth(up, "Buy"), 56, 0.6); assert.equal(up[0].price, 0.9952);
  const q = plan(C, "range", { ...calm, regime: { ...calm.regime, lean: -0.8 } }, flat, m); assert.ok(worth(q, "Buy") < worth(q, "Sell") * 0.6);
  assert.equal(plan({ ...C, min: 0.989, max: 1.006 }, "range", calm, flat, m).length, 3); assert.equal(plan({ ...C, order: "conditional" }, "up", calm, flat, m)[0].type, "conditional");
});
test("against the crowd: below the average, tired, and in a straight fall only at the second bottom", () => {
  const up = { ...calm, regime: { kind: "up" } }, down = { ...calm, regime: { kind: "down" } };
  assert.equal(may("contra", up, 1, 1), true); assert.equal(may("contra", up, 1.1, 1), false); assert.equal(may("contra", { ...up, cmo: 0, rsi: 50 }, 1, 1), false);
  assert.equal(may("contra", down, 1, 1), false); assert.equal(may("contra", { ...down, bottom: true }, 1, 1), true); assert.equal(may("contra", { ...down, cmo: 70, rsi: 80 }, 1.1, -1), true);
});
test("the old position when the switch is turned: kept, closed at its price, closed at once", () => {
  const long = { qty: 10, avg: 1, last: 1, tag: "range", atr: 0.01, best: 1 }, w = { ...m, price: 0.99 };
  const keep = plan(C, "down", calm, long, w); assert.deepEqual(keep.map((o) => o.role), ["TP", "SL"]); assert.ok(keep[0].price > 1.02);
  const even = plan({ ...C, turn: "even" }, "down", calm, long, w); assert.equal(even[0].role, "TP"); near(even[0].price, 1.0015, 1e-9); assert.equal(even[1].role, "SL");
  const now = plan({ ...C, turn: "close" }, "down", calm, long, w); assert.equal(now.length, 1); assert.deepEqual([now[0].type, now[0].side, now[0].qty, now[0].reduce], ["market", "Sell", 10, true]);
  assert.ok(plan({ ...C, turn: "close" }, "range", calm, long, w).every((o) => o.role !== "TURN"), "a range closes a long at once");
});
test("a level broken gets the next, bigger order; goal, stop and trail go by the reach of a candle", () => {
  const pos = { qty: 8.1, avg: 0.9952, last: 0.9952, tag: "up", atr: 0.01, best: 1.05 }, p = plan(C, "up", calm, pos, { ...m, price: 0.993 }), buys = p.filter((o) => o.side === "Buy");
  assert.deepEqual(buys.map((o) => o.role), ["L2", "L3", "L4"]); near(buys[0].qty * buys[0].price, 12, 0.2);
  const own = (x) => plan({ ...C, own: true, ...x }, "up", calm, pos, { ...m, asks: [] });
  const a = own({ goal: 2, stop: 3, trail: 0 }); near(a.find((o) => o.role === "TP").price, 1.0152, 1e-6); near(a.find((o) => o.role === "SL").price, 0.9652, 1e-6);
  const b = own({ goal: 0, stop: 3, trail: 4 }); assert.ok(!b.some((o) => o.role === "TP")); near(b.find((o) => o.role === "SL").price, 1.01, 1e-6);
  assert.ok(!own({ goal: 2, stop: 0, trail: 0 }).some((o) => o.role === "SL"));
  assert.ok(own({ goal: 0.001, stop: 0, trail: 0 }).find((o) => o.role === "TP").price >= 0.9952 * 1.0015 - 1e-9, "the goal does not pay the fees");
});
test("the break at the fourth touch: outside the level, with a stop", () => {
  const s = { ...calm, ceiling: { price: 1.01, touches: 3 }, floor: { price: 0.99, touches: 2 } }, p = plan(C, "break", s, flat, m);
  assert.equal(p.length, 1); assert.equal(p[0].side, "Buy"); assert.ok(p[0].price > 1.01 && p[0].above);
  const out = plan(C, "break", s, { qty: 8, avg: 1.012, last: 1.012, tag: "break", atr: 0.01, best: 1.012 }, m); assert.deepEqual(out.map((o) => o.role), ["TP", "SL"]); assert.ok(out[1].price < 1.012 && !out[1].above);
});
test("the autopilot: the average of N days with a band, less money for a wild coin, shorts only when allowed", () => {
  const line = (n, f) => Array.from({ length: n }, (_, i) => { const c = f(i); return { t: i, o: c, h: c * 1.01, l: c * 0.99, c, v: 1 }; });
  assert.deepEqual([0, 0.6, 1].map((s) => compass(line(200, () => 1), s).n), [200, 50, 20]);
  assert.equal(compass(line(201, (i) => 10 + i * 0.05), 0.6).mode, "up"); assert.equal(compass(line(201, (i) => 30 - i * 0.05), 0.6).mode, "down"); assert.equal(compass(line(40, (i) => 10 + i), 0.6).mode, "wait");
  const edge = line(201, (i) => i === 200 ? 1.005 : 1); assert.equal(compass(edge, 0.6).mode, "wait"); assert.equal(compass(edge, 0.6, "up").mode, "up");
  assert.ok(compass(line(201, (i) => 10 * (1 + 0.1 * (i % 2))), 0.6).share < 0.3); assert.equal(compass(line(201, (i) => 10 + i * 0.001), 0.6).share, 1);
  const c = { ...C, mode: "auto", shorts: false, share: 0.5 }, p = plan(c, "up", calm, flat, m); assert.equal(p.length, 1); assert.equal(p[0].type, "market"); near(p[0].qty * p[0].price, 40, 0.2);
  assert.equal(plan(c, "down", calm, flat, m).length, 0); assert.equal(plan({ ...c, shorts: true }, "down", calm, flat, m)[0].side, "Sell"); assert.equal(plan(c, "wait", calm, flat, m).length, 0); const [small] = plan({ ...c, funds: 8 }, "up", calm, flat, m); assert.ok(small.qty * small.price >= 5 && small.qty * small.price < 5.2, "four dollars are too few for the exchange: the smallest order, not a silent wait"); assert.equal(plan({ ...c, funds: 4 }, "up", calm, flat, m).length, 0);
  const pos = { qty: 40, avg: 1, last: 1, tag: "auto", atr: 0.01, best: 1 }; assert.deepEqual(plan(c, "up", calm, pos, m).map((o) => o.role), ["SL"]); assert.deepEqual(plan(c, "wait", calm, pos, m).map((o) => o.role), ["TURN"]);
});
test("play money: strict fills, fees, average, reduce-only, turning over, funding", () => {
  const b = new PaperBroker(100), book = (bid, ask) => ({ b: [[bid, 1000]], a: [[ask, 1000]] });
  b.place({ side: "Buy", price: 1, qty: 10 }); b.onMarket(book(1, 1.01), [{ price: 1 }], 1); assert.equal(b.qty, 0, "filled by a touch");
  b.onMarket(book(1, 1.01), [{ price: 0.999 }], 2); assert.equal(b.qty, 10); near(b.cash, -0.002);
  b.place({ side: "Buy", price: 0.9, qty: 10 }); b.onMarket(book(0.89, 0.9), [], 3); near(b.avg, 0.95);
  { const n = new PaperBroker(100); n.place({ side: "Sell", price: 1, qty: 10 }); n.onMarket(book(1.2, 1.21), [], 1); near(n.avg, 1.2); const o = new PaperBroker(100); o.place({ side: "Sell", price: 1, qty: 10 }); o.onMarket(book(0.9, 0.91), [], 1); o.onMarket(book(1.2, 1.21), [], 2); near(o.avg, 1); }
  b.place({ side: "Sell", price: 1, qty: 50, reduce: true }); b.onMarket(book(1.05, 1.06), [], 4); assert.equal(b.qty, 0); near(b.equity(), 100 + 2 - 0.002 - 0.00495 - 0.01155);
  b.place({ side: "Sell", type: "market", qty: 1500 }); b.onMarket({ b: [[1, 1000], [0.9, 1000]], a: [[1.01, 1]] }, [], 5); assert.equal(b.qty, -1500); near(b.avg, (1000 + 450) / 1500);
  const cash = b.cash; b.funding(0.0001, 1); near(b.cash - cash, 0.15);
  const c = new PaperBroker(100); c.place({ side: "Sell", type: "conditional", above: false, price: 0.95, qty: 5 }); c.onMarket(book(1, 1.01), [], 1); assert.equal(c.orders.length, 1); c.onMarket(book(0.94, 0.95), [], 2); assert.equal(c.qty, -5);
});
test("a candle of the history: the worst comes first, a jump is paid, a touch is not enough", () => {
  const long = () => { const b = new PaperBroker(100); b.place({ side: "Buy", type: "market", qty: 10 }); b.onBar({ o: 1, h: 1, l: 1, c: 1 }, 1); b.place({ role: "TP", side: "Sell", price: 1.1, qty: 10, reduce: true }); b.place({ role: "SL", side: "Sell", type: "conditional", above: false, price: 0.9, qty: 10, reduce: true }); return b; };
  let b = long(); b.onBar({ o: 1, h: 1.2, l: 0.8, c: 1 }, 2); assert.equal(b.qty, 0); assert.equal(b.fills.at(-1).role, "SL"); near(b.fills.at(-1).price, 0.9 * 0.9995); assert.equal(b.orders.length, 0);
  b = long(); b.onBar({ o: 0.7, h: 1.2, l: 0.7, c: 1 }, 2); near(b.fills.at(-1).price, 0.7 * 0.9995);
  b = long(); b.onBar({ o: 1, h: 1.1, l: 0.95, c: 1 }, 2); assert.equal(b.qty, 10); b.onBar({ o: 1, h: 1.11, l: 0.95, c: 1 }, 3); assert.equal(b.fills.at(-1).price, 1.1);
  b = new PaperBroker(100); for (const price of [0.99, 0.97, 0.95]) b.place({ side: "Buy", price, qty: 1 }); b.onBar({ o: 1, h: 1, l: 0.96, c: 1 }, 1); assert.deepEqual(b.fills.map((f) => f.price), [0.99, 0.97]);
});
const bookOf = (p) => ({ b: Array.from({ length: 200 }, (_, i) => [roundTo(p - 0.0001 * (i + 1), 0.0001), (i + 1) % 50 ? 10 : 5000]), a: Array.from({ length: 200 }, (_, i) => [roundTo(p + 0.0001 * (i + 1), 0.0001), (i + 1) % 50 ? 10 : 5000]) });
const rules = { tick: 0.0001, qtyStep: 0.1, minWorth: 5 }, side = wave(200, (i) => 1 + 0.01 * Math.sin(i / 3)).map((k) => ({ ...k, h: Math.max(k.o, k.c) + 0.0005, l: Math.min(k.o, k.c) - 0.0005 }));
const run = (patch) => { const e = new Engine(new PaperBroker(80), { running: true, mode: "range", grid: true, levels: "book", ...patch }); let t = 1000; const step = (p, ms = 1500) => { t += ms; e.tick({ book: bookOf(p), trades: [{ id: String(t), price: p, size: 1, side: "Sell", time: t }], candles: side, rules, way: [] }, t); }; return { e, step }; };
test("the engine waits for proven walls, then stands, keeps its place, and gathers on the way down", () => {
  const { e, step } = run(); step(1); assert.equal(e.broker.orders.length, 0); step(1, 9000);
  const ids = () => e.broker.orders.map((o) => o.id).join(); const first = ids(); assert.ok(e.broker.orders.length >= 6); step(1); assert.equal(ids(), first, "orders are moved without need");
  const level = Math.max(...e.broker.orders.filter((o) => o.side === "Buy").map((o) => o.price)); step(level - 0.0002); assert.ok(e.broker.qty > 0); assert.ok(e.broker.orders.some((o) => o.role === "TP" && o.reduce)); assert.ok(!e.broker.orders.some((o) => o.side === "Sell" && !o.reduce));
  assert.throws(() => e.configure({ symbol: "BTCUSDT" }), /закрой/);
  // On pause nothing new stands, the stop and the goal stay.
  e.configure({ running: false }); step(level - 0.0002); assert.ok(e.broker.orders.length >= 1 && e.broker.orders.every((o) => o.reduce));
});
test("levers, another kind of orders, pause and the emergency brake", () => {
  const { e, step } = run(); step(1); step(1, 9000);
  const buys = () => e.broker.orders.filter((o) => o.side === "Buy"), n = buys().length, high = Math.max(...buys().map((o) => o.price));
  e.lever("Buy", false); assert.equal(buys().length, n - 1); assert.ok(Math.max(...buys().map((o) => o.price)) < high); step(1); assert.equal(buys().length, n - 1, "the bot puts back what the owner took off");
  e.lever("Buy", true); step(1); assert.equal(buys().length, 0); assert.ok(e.broker.orders.length > 0); step(1, 61000); assert.equal(buys().length, n);
  e.configure({ order: "conditional" }); assert.equal(e.broker.orders.length, 0); step(1); assert.ok(e.broker.orders.length && e.broker.orders.every((o) => o.type === "conditional"));
  e.configure({ running: false }); assert.equal(e.broker.orders.length, 0); step(1); assert.equal(e.broker.orders.length, 0);
  const x = run(); x.step(1); x.step(1, 9000); x.step(0.98); assert.ok(x.e.broker.qty > 0); x.e.flat("Стоп-кран"); x.step(0.98); assert.equal(x.e.broker.qty, 0); assert.equal(x.e.c.running, false); x.step(0.98); assert.equal(x.e.broker.orders.length, 0);
});
test("the real exchange: the loss limit closes everything and stays closed", () => {
  const { e, step } = run({ maxLoss: 0.03, own: true, stop: 0 }); e.strict = () => true; step(1); step(1, 9000); step(0.98); step(0.9); step(0.9); step(0.9);
  assert.equal(e.broker.qty, 0); assert.equal(e.c.running, false); assert.match(e.halted, /предел убытка 3%/);
});
test("the time machine does not see the future: another future changes nothing before it", () => {
  const f = (i) => 10 + Math.sin(i / 40) + Math.sin(i / 7) * 0.3, base = Date.UTC(2025, 0, 1), make = (g) => wave(6000, g).map((k, i) => ({ ...k, t: base + i * 9e5, h: k.h + 0.03, l: k.l - 0.03 }));
  const a = make(f), b = make((i) => i < 4000 ? f(i) : 3), end = base + 4000 * 9e5, rule = { tick: 0.0001, qtyStep: 0.001, minWorth: 5 };
  for (const mode of ["range", "auto", "contra", "up"]) {
    const go = (candles) => { const r = new Replay(prepare(candles, 60), { ...DEFAULTS, mode, funds: 1000, running: true }, { from: base, rules: rule, funding: [[base + 9e8, 0.0001]] }); r.engine.broker.keep = 1e9; while (r.now < end) r.step(); return JSON.stringify([r.engine.broker.save(), r.engine.auto]); };
    assert.equal(go(a), go(b), mode);
  }
  const x = live(prepare(a, 60), { ...DEFAULTS, mode: "range", grid: true, funds: 1000 }, { from: base, to: end, rules: rule, funding: [] }); assert.ok(x.trades > 5 && Number.isFinite(x.result) && x.fall >= 0);
  near(Object.values(x.months).reduce((s, v) => s + v[0], 0), x.result, 1e-9);
});
test("candles are gathered whole, an unfinished one is left out; files survive a cut of the power", () => {
  const g = gather(wave(10, (i) => i + 1).map((k, i) => ({ ...k, t: i * 9e5 })), 36e5); assert.equal(g.length, 2); assert.equal(g[1].c, 8); assert.equal(g[1].o, 4); assert.equal(g[0].v, 400);
  const d = mkdtempSync(join(tmpdir(), "trobot-")), file = join(d, "s.json"); writeSafe(file, '{"a":1}', true); writeSafe(file, '{"a":2}', true); assert.deepEqual(readSafe(file), { a: 2 });
  writeFileSync(file, Buffer.alloc(50)); assert.deepEqual(readSafe(file), { a: 1 }); assert.equal(readSafe(join(d, "none")), null); rmSync(d, { recursive: true });
});
test("settings are cleaned", () => {
  const c = cleanConfig(DEFAULTS, { funds: 1e12, order: "x", symbol: "../../x", running: "yes", before: -3, evil: 1, factor: "abc" });
  assert.equal(c.funds, 1e6); assert.equal(c.order, "limit"); assert.equal(c.symbol, "XRPUSDT"); assert.equal(c.running, false); assert.equal(c.before, -3); assert.equal(c.factor, 15); assert.equal("evil" in c, false);
  assert.throws(() => cleanConfig(DEFAULTS, { min: 2, max: 1 }));
});
test("the coin that jumps evenly and often comes before the one that ran away", () => {
  const even = rhythm(wave(672, (i) => 10 + Math.sin(i / 5) * 0.4)), away = rhythm(wave(672, (i) => 10 + i * 0.01 + Math.sin(i / 5) * 0.4)); assert.ok(even.score > 0); assert.ok(!away || even.score > away.score * 2);
  const t = (symbol, turnover, bid = 1, ask = 1.0001) => ({ symbol, turnover, bid, ask, change: 0 });
  assert.deepEqual(candidates([t("AUSDT", 9e6), t("BTCUPUSDT", 9e6), t("BUSDT", 1e3), t("CUSDC", 9e9), t("DUSDT", 9e7), t("EUSDT", 9e7, 1, 1.1)]).map((x) => x.symbol), ["DUSDT", "AUSDT"]);
});
test("Bybit: the three kinds of orders and the signature, without the network", async () => {
  const sent = [], api = new Bybit({ net: "testnet", key: "K", secret: "S", now: () => 1700000000000, fetch: async (url, o) => { sent.push([url, o]); return { ok: true, json: async () => ({ retCode: 0, result: { orderId: "1" } }) }; } });
  await api.place("XRPUSDT", { side: "Buy", type: "limit", price: 0.5, qty: 20 }, "L1");
  const [url, o] = sent[0]; assert.equal(url, "https://api-testnet.bybit.com/v5/order/create");
  assert.equal(o.headers["X-BAPI-SIGN"], createHmac("sha256", "S").update("1700000000000K5000" + o.body).digest("hex")); assert.ok(!o.body.includes('"S"'));
  assert.equal(JSON.parse(o.body).timeInForce, "PostOnly"); const q = Bybit.order("XRPUSDT", { side: "Sell", type: "conditional", above: false, price: 0.4, qty: 1, reduce: true }, "x"); assert.equal(q.triggerDirection, 2); assert.equal(q.reduceOnly, true);
  assert.equal(Bybit.order("XRPUSDT", { side: "Buy", type: "market", qty: 1 }).orderType, "Market");
  await assert.rejects(new Bybit().place("XRPUSDT", { side: "Buy", type: "market", qty: 1 }), /Нет ключа/); await assert.rejects(Bybit.open({ ok: true, json: async () => ({ retCode: 10001, retMsg: "bad" }) }), /10001/);
});
test("up: a third comes in at once when the market goes our way, nothing is sold for a small rise; hold: everything, and no way out", () => {
  const rise = { ...calm, ma: 0.98 }, [first, ...more] = plan({ ...C, mode: "up" }, "up", rise, flat, m); assert.equal(first.role, "L0"); assert.equal(first.type, "market"); near(first.qty * first.price, C.funds * 0.35, 0.5); assert.equal(more.length, 0);
  assert.ok(!plan({ ...C, mode: "up" }, "up", { ...calm, ma: 1.05 }, flat, m).some((o) => o.role === "L0"), "below the average only the ladder");
  const pos = { qty: 28, avg: 1, last: 1, tag: "up", atr: 0.01, best: 1.5, calm: 0.01 }, up = plan({ ...C, mode: "up" }, "up", rise, pos, m); assert.ok(!up.some((o) => o.role === "TP")); near(up.find((o) => o.role === "SL").price, 1.2, 1e-9);
  const [h] = plan({ ...C, mode: "hold" }, "hold", calm, flat, m); assert.equal(h.side, "Buy"); near(h.qty * h.price, C.funds * 0.99, 0.5);
  assert.deepEqual(plan({ ...C, mode: "hold" }, "hold", calm, { ...pos, tag: "hold" }, m), []); assert.deepEqual(plan({ ...C, mode: "hold", turn: "close" }, "hold", calm, { ...pos, qty: -28, tag: "down" }, m).map((o) => o.role), ["TURN"]);
});
test("falling knives: orders far under the price of an hour ago, half of the way back is the goal, the deeper ones stay", () => {
  const c = { ...C, mode: "knife", funds: 30 }, k = { ...m, ref: 1 }, three = plan(c, "knife", calm, flat, k); assert.deepEqual(three.map((o) => o.price), [0.95, 0.92, 0.88]); assert.ok(three.every((o) => o.type === "limit" && o.side === "Buy" && o.aim.ref === 1 && o.qty * o.price >= 5));
  assert.deepEqual(plan({ ...c, funds: 11 }, "knife", calm, flat, k).map((o) => o.price), [0.95, 0.91]); assert.equal(plan({ ...c, funds: 4 }, "knife", calm, flat, k).length, 0); assert.equal(plan(c, "knife", calm, flat, { ...k, ref: undefined }).length, 0, "the first hour it only looks");
  const pos = { qty: three[0].qty, avg: 0.95, last: 0.95, tag: "knife", atr: 0.01, best: 0.95, since: 0, aim: { ref: 1 } }, held = plan(c, "knife", calm, pos, { ...k, now: 36e5, price: 0.94, ref: 0.94 }), by = (r) => held.find((o) => o.role === r);
  assert.equal(by("K1"), undefined); assert.equal(by("K2").price, 0.92, "measured from the price before the crash"); assert.equal(by("K3").price, 0.88); near(by("TP").price, 0.975, 1e-9); near(by("SL").price, 0.75, 1e-9);
  assert.deepEqual(plan(c, "knife", calm, pos, { ...k, now: 73 * 36e5 }).map((o) => o.role), ["TURN"]); assert.deepEqual(plan({ ...c, mode: "up" }, "up", calm, pos, { ...k, now: 1 }).map((o) => o.role), ["TP", "SL"], "after a switch only the way out is left");
});
test("a strong buyer after a long fall: bought with him, the stronger the more; a next one lower adds; waited for, not cut near", () => {
  const C15 = Array.from({ length: 300 }, (_, i) => ({ t: i * 9e5, o: 1, h: i < 100 ? 1 : 0.86, l: i < 100 ? 0.99 : 0.85, c: 0.855, v: 10 })), hit = (o) => [...C15, { t: 300 * 9e5, o: 0.84, h: 0.86, l: 0.83, c: 0.855, v: 90, ...o }];
  const b = buyerAt(hit(), 300); assert.equal(b.big, 9); assert.equal(b.top, 1); assert.equal(buyerAt(hit({ v: 40 }), 300), null, "no volume"); assert.equal(buyerAt(hit({ c: 0.835 }), 300), null, "sellers"); assert.equal(buyerAt(C15.map((k) => ({ ...k, h: 0.9 })).concat(hit().at(-1)), 300), null, "it has not fallen far"); assert.equal(buyerAt(hit().slice(200), 100), null);
  const c = { ...C, mode: "buyer", funds: 60 }, [one] = plan(c, "buyer", { ...calm, buyer: b }, flat, { ...m, price: 0.86 }); assert.equal(one.role, "P+"); near(one.qty * 0.86, 30, 1); const [all] = plan(c, "buyer", { ...calm, buyer: { ...b, big: 40 } }, flat, { ...m, price: 0.86 }); near(all.qty * 0.86, 60, 1); assert.equal(plan(c, "buyer", calm, flat, m).length, 0);
  const pos = { qty: one.qty, avg: 0.86, tag: "buyer", atr: 0.01, since: 0, aim: { top: 1 }, fills: [{ role: "P+", time: b.t + 9e5 }] }, held = plan(c, "buyer", { ...calm, buyer: b }, pos, { ...m, price: 0.86, now: 36e5 }); assert.deepEqual(held.map((o) => o.role), ["TP", "TP2", "SL"], "the same one is not followed twice, half goes earlier"); near(held[0].price, 0.895, 0.001); near(held[1].price, 0.93, 0.001); near(held[2].price, 0.688, 0.001); near(held[0].qty + held[1].qty, pos.qty, 1e-6); { const rest = plan(c, "buyer", calm, { ...pos, qty: held[1].qty, fills: [...pos.fills, { role: "TP", time: 1e9, qty: held[0].qty }] }, { ...m, price: 0.9, now: 36e5 }).filter((o) => /^TP/.test(o.role)); assert.deepEqual(rest.map((o) => [o.price, o.qty]), [[held[1].price, held[1].qty]], "what is sold is not sold again"); }
  assert.ok(plan(c, "buyer", { ...calm, buyer: { ...b, t: b.t + 9e6 } }, pos, { ...m, price: 0.8, now: 36e5 }).some((o) => o.role === "P+")); assert.deepEqual(plan(c, "buyer", calm, pos, { ...m, price: 0.8, now: 73 * 36e5 }).map((o) => o.role), ["TURN"]);
});
test("a finished deal is told as an exchange tells it: where in, where out, what is left after the fees", async () => {
  const { tripsOf } = await import("../core/engine.mjs"), f = (time, side, price, qty, profit, role = "x") => ({ time, side, price, qty, fee: 0.01, profit, role });
  const l = tripsOf([f(1, "Buy", 9, 1, 1, "SL"), f(10, "Sell", 1, 10, null, "A-"), f(20, "Sell", 1.1, 10, null, "A2"), f(30, "Buy", 1, 10, 0.5, "TP1"), f(40, "Buy", 0.95, 10, 1, "TP2"), f(50, "Buy", 1, 5, null, "A+"), f(60, "Sell", 0.9, 5, -0.5, "SL"), f(70, "Buy", 1, 5, null)]);
  assert.equal(l.length, 2, "the end of a deal whose beginning is forgotten is not told, nor one that still stands"); assert.deepEqual([l[0].up, l[0].t, l[0].end, l[0].qty, l[0].parts, l[0].role], [-1, 10, 40, 20, 2, "TP2"]); assert.ok(Math.abs(l[0].from - 1.05) < 1e-9 && Math.abs(l[0].to - 0.975) < 1e-9 && Math.abs(l[0].profit - 1.46) < 1e-9 && Math.abs(l[0].fees - 0.04) < 1e-9); assert.ok(Math.abs(l[1].profit + 0.52) < 1e-9);
  assert.deepEqual(tripsOf([f(1, "Buy", 1, 5, null), f(2, "Sell", 1, 9, 1)]), [], "more went out than is remembered: it is not told");
});
test("a named deal goes alone and leaves the basket as it was; without it the whole basket trades again", async () => {
  const { Purse } = await import("../core/purse.mjs"), p = new Purse({ coins: ["XRPUSDT", "SOLUSDT", "ADAUSDT"], config: { funds: 60, mode: "auto", rule: true, symbol: "XRPUSDT", twin: false, knives: 0, buyers: 0, shapes: 0 } }), line = { up: 1, stop: 1, goals: [3], once: true, t: 5, since: null };
  assert.deepEqual(p.active, ["XRPUSDT", "SOLUSDT", "ADAUSDT"]); p.set({ symbol: "SOLUSDT", lines: { SOLUSDT: line } }); assert.deepEqual(p.active, ["SOLUSDT"]); assert.deepEqual(p.coins, ["XRPUSDT", "SOLUSDT", "ADAUSDT"]); p.set({ symbol: "XRPUSDT" }); assert.deepEqual(p.active, ["SOLUSDT"], "another coin on the screen changes nothing for the deal");
  p.set({ lines: { SOLUSDT: { ...line, once: false } } }); assert.equal(p.active.length, 3);
});
test("the ways of play are switched on one by one and work together, each with a deal of its own; the trend may be off", async () => {
  const { Purse } = await import("../core/purse.mjs"), base = { funds: 100, mode: "auto", rule: true, symbol: "XRPUSDT", twin: true, knives: 0, buyers: 0, shapes: 0 }, keys = (o) => [...new Purse({ coins: ["XRPUSDT"], config: { ...base, ...o } }).engines].map(([k, e]) => k.slice(7) + e.c.mode + (e.c.longs ? "+" : "") + (e.c.shorts ? "-" : ""));
  assert.deepEqual(keys({ longs: true, shorts: false, team: ["range", "knife"] }).sort(), [":Kknife+-", ":Rrange+-", "auto+"]); assert.deepEqual(keys({ longs: false, shorts: false, team: ["break", "contra"] }).sort(), [":Ccontra+-", ":Xbreak+-"], "without the trend at all");
  assert.deepEqual(keys({ longs: true, shorts: true, team: ["figure"] }).sort(), [":Dauto-", ":Ffigure+-", "auto+"]); assert.deepEqual(keys({ longs: false, shorts: false, team: [] }), ["auto+"], "nothing is not a choice"); assert.deepEqual(keys({ longs: true, shorts: false, team: ["nonsense", "wide"] }), ["auto+"]);
  const p = new Purse({ coins: ["XRPUSDT"], config: { ...base, longs: false, shorts: false, team: ["break", "knife"] } }); assert.ok(p.lead("XRPUSDT")); assert.equal(new Purse(JSON.parse(JSON.stringify(p.save()))).engines.size, 2, "and it is remembered");
});
test("the autopilot takes on each coin what has earned there, learns by its own deals, and never drops a deal that stands", async () => {
  const { worth, note, LEARNED } = await import("../core/learned.mjs"), { Purse } = await import("../core/purse.mjs"), WAYS = ["up", "down", "range", "contra", "break", "figure", "knife", "buyer"], team = ["knife", "buyer", "figure", "range", "break", "contra"], make = (o = {}, more = {}) => new Purse({ coins: ["XRPUSDT", "ETCUSDT"], config: { funds: 400, mode: "auto", rule: true, symbol: "XRPUSDT", longs: true, shorts: true, twin: true, learn: true, team, ...o }, ...more });
  const p = make(), has = (q, c) => [...q.engines.keys()].filter((k) => k.startsWith(c)).map((k) => q.wayOf(k)).sort(), good = (c) => WAYS.filter((w) => worth(c, w).score > 0).sort(); assert.deepEqual(has(p, "XRP"), good("XRP")); assert.deepEqual(has(p, "ETC"), good("ETC")); assert.notDeepEqual(good("XRP"), good("ETC")); assert.equal(has(make({ learn: false }), "XRP").length, 8);
  const own = {}; for (let i = 0; i < 400; i += 1) note(own, "XRP", "knife", -3); assert.ok(worth("XRP", "knife", own).score < 0, "it unlearns"); assert.ok(!has(make({}, { own }), "XRP").includes("knife")); const saved = JSON.parse(JSON.stringify(make({}, { own }).save())); assert.ok(!has(new Purse(saved), "XRP").includes("knife"), "and remembers it");
  const e = p.engines.get("XRPUSDT:K"); e.broker.qty = 5; e.broker.avg = 1; p.own = own; p.scores = null; p.sync(); assert.ok(p.engines.has("XRPUSDT:K") && !p.engines.get("XRPUSDT:K").leaving, "the deal is led to its end"); assert.ok(worth("NEWCOIN", "knife").score > 0, "a coin never seen goes by the market"); assert.equal(Object.keys(LEARNED).length, 10);
});
test("GO IN NOW: several bids share one allowed loss, and the size answers to the very stop that will stand", async () => {
  const { Purse } = await import("../core/purse.mjs"), p = new Purse({ coins: ["XRPUSDT", "ADAUSDT"], config: { funds: 100, mode: "auto", rule: true, symbol: "XRPUSDT", lever: 5, maxLoss: 0.1, twin: false, knives: 0, buyers: 0, shapes: 0, frame: 1440, fall: 240 } }); assert.ok(Math.abs(p.spare - 10) < 1e-9);
  p.enter("XRPUSDT", 1, 0.2, 1, 6); assert.ok(Math.abs(p.spare - 4) < 1e-9); p.enter("ADAUSDT", -1, 0.2, 1); assert.ok(p.spare < 1e-9); assert.throws(() => p.enter("SOLUSDT", 1, 0.2, 1), /Предел потери/); assert.throws(() => p.enter("POLISATLAS", 1, 0.5, 1), /монет биржи/);
  const e = p.engines.get("XRPUSDT:P"), rules = { tick: 0.0001, qtyStep: 0.1, minWorth: 5 }, none = { b: [], a: [] }, days = Array.from({ length: 300 }, (_, i) => { const c = 3 - i * 0.005 + (i % 9) * 0.02; return { t: i * 864e5, o: c + 0.01, h: c + 0.06, l: c - 0.06, c, v: 1 }; }), look = { ma: 1.5, atr: 0.01, cmo: 0, rsi: 50, bars: [], marks: [{ price: 1.49 }, { price: 1.47 }, { price: 1.55 }], lows: [], highs: [], lasts: [], supports: [], resistances: [], levels: [], two: {} }; let now = 300 * 864e5; e.push.t = now; const go = (price) => { now += 1000; e.decide(look, days, price, none, none, rules, now, 0, now); return e.broker.orders; };
  const an = go(1.52).find((o) => o.role === "AN"); assert.ok(an && an.side === "Buy" && e.sky.mode === "down", "against the days"); e.broker.price = 1.52; e.broker.fill(an, 1.52, an.qty, true, now); e.broker.cancel(); const sl = go(1.52).find((o) => o.role === "SL"); assert.ok(sl && (1.52 - sl.price) * an.qty <= 6.01, "at the stop " + ((1.52 - sl.price) * an.qty).toFixed(2));
});
