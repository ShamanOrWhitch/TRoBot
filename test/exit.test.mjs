import test from "node:test"; import assert from "node:assert/strict"; import { DEFAULTS, cleanConfig, compass, plan } from "../core/engine.mjs";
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
