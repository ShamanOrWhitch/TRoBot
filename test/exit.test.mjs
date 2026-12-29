import test from "node:test"; import assert from "node:assert/strict"; import { DEFAULTS, Engine, cleanConfig, compass, plan, wayOut } from "../core/engine.mjs"; import { marks } from "../core/indicators.mjs"; import { PaperBroker } from "../core/paper.mjs";
/* The owner, 29.12.2026: "very short stops, and they cannot be switched off". They were the average of the days crossed by one percent. */
const days = (last) => [...Array.from({ length: 60 }, (_, i) => ({ c: 100 + (i % 2) })), { c: last }];
test("how far beyond the average the day must close is the owner's to say; the way in stays the same", () => {
  assert.equal(compass(days(97), 0.8, "up").mode, "down"); assert.equal(compass(days(97), 0.8, "up", 0.08).mode, "up"); assert.equal(compass(days(90), 0.8, "up", 0.08).mode, "down");
  assert.equal(compass(days(97), 0.8, "down", 0.08).mode, "down"); assert.equal(compass(days(104), 0.8, "wait", 0.08).mode, "up");
  assert.equal(cleanConfig(DEFAULTS, { band: 5 }).band, 0.25); assert.equal(cleanConfig(DEFAULTS, { patient: true, nostop: true }).patient, true); assert.deepEqual([DEFAULTS.band, DEFAULTS.patient, DEFAULTS.nostop], [0.01, false, false]);
});
test("patient: against the market nothing is sold at a loss, the order stands at the price of the entry; the stop goes only when it is switched off", () => {
  const s = { atr: 2, ma: 100, cmo: 0, rsi: 50, regime: { kind: "range", lean: 0 }, levels: [] }, m = { price: 90, tick: 0.1, qtyStep: 0.01, minWorth: 5, bids: [], asks: [] }, pos = { qty: 1, avg: 100, tag: "auto", atr: 2, best: 100 }, go = (c, price = 90) => plan(cleanConfig(DEFAULTS, { mode: "auto", ...c }), "down", s, pos, { ...m, price }).map((o) => [o.role, o.price]);
  assert.deepEqual(go({}).map((x) => x[0]), ["TURN"]); const p = go({ patient: true }); assert.deepEqual(p.map((x) => x[0]), ["TP", "SL"]); assert.ok(p[0][1] >= 100.1 && p[1][1] === 76); assert.deepEqual(go({ patient: true, nostop: true }).map((x) => x[0]), ["TP"]); assert.deepEqual(go({ patient: true }, 110).map((x) => x[0]), ["TURN"], "a deal in profit is closed as before");
});
/* "Просто стоп — это изначальный, от которого он зашёл… если он идёт наверх, то стопчик можно за собой тащить… цель 3 — это 3 уровня." */
const wave = (from, to, n, t = []) => { for (let i = 1; i <= n; i += 1) { const c = from + (to - from) * i / n, o = from + (to - from) * (i - 1) / n; t.push({ o, c, h: Math.max(o, c) + 0.4, l: Math.min(o, c) - 0.4, v: 1 }); } return t; };
test("the big levels are few, stand apart and lie where the price has turned", () => {
  const l = []; for (let k = 0; k < 6; k += 1) { wave(100, 130, 12, l); wave(130, 112, 10, l); wave(112, 130, 10, l); wave(130, 100, 12, l); } const m = marks(l); assert.ok(m.length >= 3 && m.length <= 6, m.map((x) => x.price).join()); for (const p of [100, 112, 130]) assert.ok(m.some((x) => Math.abs(x.price - p) < 1.5), "no level at " + p);
});
test("goal and first stop are counted in levels from the entry, on both sides; the owner's own levels come first", () => {
  const c = cleanConfig(DEFAULTS, { symbol: "ETHUSDT", rule: true, goals: 3, under: 2 }), s = { marks: [2181, 2401, 2540, 2779, 3060, 3217, 3365].map((price) => ({ price })) }, up = wayOut(c, s, 2554, 1, 50), down = wayOut(c, s, 2554, -1, 50);
  assert.deepEqual([up.goal, up.level, up.stop], [3212, 2181, 2156]); assert.deepEqual([down.goal, down.level, down.stop], [null, 3060, 3085]);   // 2540 is the entry itself; only two levels lie below
  const mine = cleanConfig(c, { mine: { ETHUSDT: ["3420", 2605, 3061, 3210, 3061, -5, "x"], evil: [1] } }); assert.deepEqual(mine.mine, { ETHUSDT: [2605, 3061, 3210, 3420] }); assert.equal(wayOut(mine, s, 2554, 1, 50).goal, 3205); assert.deepEqual(wayOut(cleanConfig(c, { goals: 0, under: 0 }), s, 2554, 1, 50), { goal: null, level: null, stop: null });
  assert.deepEqual(cleanConfig(mine, { mine: {} }).mine, {});
});
test("the stop is drawn after the price only when it already keeps a profit, and never goes back; then the bot does not run in again at once", () => {
  const e = new Engine(new PaperBroker(100), { symbol: "ETHUSDT", mode: "auto", rule: true, goals: 0, under: 1, pull: 4, running: true, levels: "chart" }), days = Array.from({ length: 80 }, (_, i) => ({ c: 100 + i * 0.2 + (i % 2) })), rules = { tick: 0.01, qtyStep: 0.001, minWorth: 5 }, none = { b: [], a: [] }; let now = 0;
  const go = (price, low) => { now += 144e5; e.decide({ atr: 2, ma: 100, cmo: 0, rsi: 50, regime: { kind: "range", lean: 0 }, levels: [], marks: [{ price: 110 }, { price: 140 }], lows: [low, low, low, low], highs: [200, 200, 200, 200] }, days, price, none, none, rules, now, 0, now); return e.broker.orders.find((o) => o.role === "SL")?.price; };
  go(120, 100); const o = e.broker.orders.find((x) => x.role === "A+"); assert.ok(o, "it does not go in"); e.broker.fill(o, 120, o.qty, true, now); e.broker.cancel();
  assert.equal(go(121, 112), 109, "the first stop is not behind the level"); assert.equal(go(128, 118), 109, "drawn before there is anything to keep"); assert.equal(go(132, 125), 124.8); assert.equal(go(130, 123), 124.8, "the stop has gone back"); assert.equal(go(136, 130), 129.8);
  const sl = e.broker.orders.find((x) => x.role === "SL"); e.broker.fill(sl, 129.8, sl.qty, true, now); e.broker.cancel(); go(130, 120); go(134, 120); assert.ok(!e.broker.orders.some((x) => !x.reduce), "it runs in again at once"); go(137, 120); assert.ok(e.broker.orders.some((x) => x.role === "A+"), "a new top does not call it back");
});
