import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Cabinet, advise, ahead, aim } from "../core/cabinet.mjs";
import { LIMIT, knowledge } from "../core/couple.mjs";
const H4 = 144e5, C = Array.from({ length: 4000 }, (_, i) => ({ t: Date.UTC(2025, 0, 1) + i * H4 - 9e5, c: 80 * Math.exp(0.05 * Math.sin(i / 30)), v: 0.0001 })), NOW = C.at(-1).t + 9e5 + 1000, CONF = { mode: "limit", shape: "edge", step: 0.05, sense: 0.7, cash: false, away: 1 };
test("one exchange brings the purse nearer to its aim, never more than the limit, and none for a trifle", () => {
  const p = [0.008, 0.0001, 1], a = advise([101, 0, 0], p, [0.5, 0.5, 0], 2); assert.deepEqual([a.from, a.to, a.amount], ["POLIS", "ATLAS", 50], "whole numbers only"); assert.equal(advise([100, 0, 0], p, [0, 1, 0], 2).amount, 90, "ten stay"); assert.match(advise([12, 1000, 0], [0.03, 0.0001, 1], [0, 1, 0], 2).why, /запас/); const b = advise([10000, 0, 0], p, [0.5, 0.5, 0], 2); assert.equal(b.amount, 250); assert.ok(Math.abs(b.rest - 38) < 1e-9);
  assert.match(advise([50, 4000, 0], p, [0.5, 0.5, 0], 2).why, /как надо/); assert.match(advise([1, 1, 0], p, [0.5, 0.5, 0], 2).why, /мало/); assert.deepEqual([advise([0, 0, 5], p, [0.5, 0.5, 0], 2).from, advise([100, 8000, 0], p, [0, 0, 1], 2).to], ["USDC", "USDC"]);
});
test("the aim follows the way that was copied: at a limit all goes into the one left behind", () => {
  const k = knowledge(C), at = (ratio, c = CONF) => aim(C, k, NOW, ratio, c); assert.deepEqual(at(80).parts, [0.5, 0.5, 0]); assert.equal(aim(C, k, NOW, 80, { ...CONF, mode: "hold" }), null); const w = at(120, { ...CONF, mode: "wide" }); assert.ok(w.parts[0] < 0.4 && w.parts[1] > 0.6, "POLIS is dear: more ATLAS");
  const high = C.map((x, i) => i > 3980 ? { ...x, c: 80 * LIMIT * 1.05 } : x); assert.deepEqual(aim(high, knowledge(high), NOW, 110, CONF).parts, [0, 1, 0]); const fall = C.map((x, i) => i > 3900 ? { ...x, v: 0.00005 } : x); assert.deepEqual(aim(fall, knowledge(fall), NOW, 80, { ...CONF, cash: true }).parts.at(-1), 1); assert.equal(aim(fall, knowledge(fall), NOW, 80, CONF).parts.at(-1), 0, "without the word of the owner nothing goes into USDC");
});
test("the way can be chosen from the Safe, and only a known one", () => {
  const c = new Cabinet({ file: "D:/claude-temp/no-such-" + process.pid + "/x.json", candles: () => C, now: () => NOW }); c.save = () => {}; c.way({ mode: "limit", step: 0.05 }); assert.equal(c.config.mode, "limit"); assert.equal(c.config.cash, false); for (const x of [{ mode: "toString", step: 0.05 }, { mode: "auto", step: 5 }]) assert.throws(() => c.way(x)); assert.equal(c.config.step, 0.05);
});
test("it says at what price it will act next, upwards and downwards", () => {
  const k = knowledge(C), p = [0.008, 0.0001], a = ahead(C, k, NOW, 80, CONF, [500, 40000, 0], p, 1e9); assert.ok(a.up.ratio > 80 && a.down.ratio < 80); assert.deepEqual([a.up.from, a.down.from], ["POLIS", "ATLAS"]); assert.ok(a.up.ratio <= 80 * LIMIT * 1.03, String(a.up.ratio)); assert.deepEqual(ahead(C, k, NOW, 80, { ...CONF, mode: "hold" }, [1, 1, 0], p, 1e9), { up: null, down: null });
});
test("the cabinet: copied by one key, USDC is off until it is asked for, an old history gives no advice", () => {
  const dir = mkdtempSync(join(tmpdir(), "cab-")); try {
    let now = NOW; const file = join(dir, "c.json"), c = new Cabinet({ file, candles: () => C, now: () => now }), see = (x = c) => x.view({ POLIS: 100, ATLAS: 0 }, [0.008, 0.0001], { one: 2 }); assert.equal(see().config, null); assert.throws(() => c.set({ cash: true }), /перенеси/); assert.throws(() => c.copy({ mode: "buyer" }), /не для/);
    c.copy({ ...CONF, cash: true, lever: 43, iso: true }); assert.equal(c.config.cash, false); assert.equal(c.config.lever, undefined); const v = see(); assert.deepEqual([v.from, v.to, v.amount], ["POLIS", "ATLAS", 50]); c.set({ cash: true }); assert.equal(new Cabinet({ file, candles: () => C, now: () => now }).config.cash, true);
    assert.match(c.view({}, null, { one: 2 }).why, /цену/); now += 5 * 864e5; assert.match(see().why, /отстала/); assert.equal(see().from, undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the finer the grid, the smaller the exchange; the step of a tenth is as it was", async () => {
  const { leastOf, advise: say, LEAST: low, PART: part } = await import("../core/cabinet.mjs");
  assert.deepEqual(leastOf(0.1), { part, sum: low }); for (const step of [0.05, 0.03, 0.02, 0.01]) assert.ok(leastOf(step).part <= 0.02 && leastOf(step).sum >= 0.03);
  const have = [240, 24800, 0], prices = [0.0069, 0.00008133, 1], parts = [0.43, 0.57, 0];
  assert.equal(say(have, prices, parts, 100).from, undefined); const fine = say(have, prices, parts, 100, leastOf(0.03)); assert.equal(fine.from, "POLIS"); assert.ok(fine.value > 0.03 && fine.value < 0.2);
});

test("the settings moved by hand: tried without being set, an own middle moves the grid, a wrong one is refused", () => {
  const c = new Cabinet({ file: "D:/claude-temp/no-such-" + process.pid + "/y.json", candles: () => C, now: () => NOW }); c.save = () => { c.seen = null; }; c.way({ mode: "auto", step: 0.1 }); const was = JSON.stringify(c.config), last = C.at(-1), price = [last.c * last.v, last.v], purse = { POLIS: 100, ATLAS: 100 * last.c, USDC: 0 };
  const fine = c.trial({ step: 0.03 }, purse, price, 1e9), own = c.trial({ step: 0.03, mid: Math.round(last.c * 1.4) }, purse, price, 1e9); assert.equal(JSON.stringify(c.config), was); assert.ok(fine.year.swaps >= fine.was.swaps); assert.notDeepEqual([own.up, own.down], [fine.up, fine.down]);
  c.way({ mid: 80, least: 0.02, shape: "even" }); assert.deepEqual([c.config.mid, c.config.least, c.config.shape, c.config.mode], [80, 0.02, "even", "auto"]); c.way({ mid: null, least: null }); assert.equal("mid" in c.config || "least" in c.config, false);
  for (const bad of [{ mid: 5 }, { mid: "x" }, { least: 0.5 }, { step: 0.07 }, { shape: "round" }, { mode: "constructor" }]) assert.throws(() => c.way(bad));
});
test("listened to at once: the real robot too puts all into the coin that was named today, whatever the days before said", () => {
  let now = NOW; const grows = C.map((x, i) => i > 3800 ? { ...x, c: 80 * 1.002 ** (i - 3800) } : x), K = knowledge(grows), r = grows.at(-1).c, c = new Cabinet({ file: join(mkdtempSync(join(tmpdir(), "trobot-")), "c.json"), candles: () => grows, now: () => now }), parts = () => aim(grows, K, now, r, c.config).parts;
  c.way({ mode: "up" }); assert.deepEqual(parts(), [1, 0, 0]); c.way({ mode: "down" }); assert.deepEqual(parts(), [0.5, 0.5, 0], "against the trend: half and half"); c.way({ mode: "down", bold: true }); assert.deepEqual(parts(), [0, 1, 0]); const at = c.config.boldAt; now += 5000; c.way({ step: 0.05 }); assert.equal(c.config.boldAt, at, "another setting is not another word"); assert.deepEqual(parts(), [0, 1, 0]);
  c.way({ mode: "up", bold: true }); assert.equal(c.config.boldAt, now); assert.deepEqual(parts(), [1, 0, 0]); c.way({ bold: false }); assert.equal(c.config.boldAt, undefined);
});
test("the real robot begins without the extra part; given one, it plays by the owner's eye with that part only", () => {
  const K = knowledge(C), c = new Cabinet({ file: join(mkdtempSync(join(tmpdir(), "trobot-")), "c.json"), candles: () => C, now: () => NOW }), at = () => aim(C, K, NOW, 80, c.config); c.way({ mode: "auto" }); const grid = at().parts[0]; assert.equal(c.config.extra, undefined); assert.equal(at().extra, null);
  c.way({ extra: 0.3, sight: "atlas" }); assert.ok(Math.abs(at().parts[0] - grid * 0.7) < 1e-9); assert.equal(at().extra.why, "sight"); c.way({ sight: "polis" }); assert.ok(Math.abs(at().parts[0] - (grid * 0.7 + 0.3)) < 1e-9); c.way({ sight: "none" }); assert.equal(at().parts[0], grid); assert.throws(() => c.way({ extra: 0.9 }), /10, 20, 30/); assert.throws(() => c.way({ sight: "sol" }), /POLIS/);
});
