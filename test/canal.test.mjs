import test from "node:test";
import assert from "node:assert/strict";
import { CANAL, Couple, canalAt, canalOdds, compare, knowledge, leastPart, live, shareOf } from "../core/couple.mjs";
import { Cabinet, aim, leastOf, tried } from "../core/cabinet.mjs";
const H4 = 144e5, NOW = Date.UTC(2026, 9, 27), C = Array.from({ length: 4000 }, (_, i) => ({ t: NOW - (4000 - i) * H4 - 9e5, c: 80 * Math.exp(0.05 * Math.sin(i / 5)), v: 0.0001 })), K = knowledge(C), CONF = { mode: "auto", step: 0.02, shape: "edge", sense: 0.75 };
test("the channel: its floor and roof are of the candles before the price, POLIS is taken at the floor and given at the roof", () => {
  const k = K(C[3000].t + 9e5, 32, 3000), last = C.slice(3000 - 1 - 42, 2999).map((x) => x.c); assert.deepEqual(k.canal(42), [Math.min(...last), Math.max(...last)]); assert.equal(K(C[10].t, 32, 10).canal(42), null, "too few candles");
  const line = { canal: () => [90, 110] }, s = {}; const at = (ratio) => canalAt({ ...line, ratio }, s, {}); assert.equal(at(100), 0.5); assert.equal(at(91), 1); assert.equal(at(100), 1, "held until the roof"); assert.equal(at(109), 0); assert.equal(at(120), 0); assert.equal(at(80), 1);
  const thin = {}; canalAt({ canal: () => [99, 100], ratio: 99 }, thin, {}); assert.equal(thin.canal, undefined, "a channel that does not pay for the exchange is passed over");
});
test("only the part that was given goes by the channel; without it everything is as before", () => {
  const k = { canal: () => [90, 110], ratio: 91, mid: 80, day: 91 }; assert.equal(shareOf(k, {}, { ...CONF, mode: "hold" }), null); assert.equal(shareOf(k, {}, { ...CONF, mode: "hold", canal: 0.3 }), 0.5 * 0.7 + 0.3); assert.equal(shareOf({ ...k, ratio: 109 }, {}, { ...CONF, mode: "hold", canal: 0.3 }), 0.5 * 0.7);
  const run = (more) => { const w = new Couple(); for (let i = 1; i < C.length; i += 1) live(w, C, i, K, { ...CONF, mode: "hold", atlas: 1000, polis: 0, fee: 0.003, ...more }); return w; }; assert.equal(run({}).swaps, 0); const w = run({ canal: 0.3, bars: 42 }); assert.ok(w.swaps > 100); assert.ok(w.worth() > run({}).worth() * 1.5, "on even waves it earns");
  assert.equal(compare(C, K, 0, { ...CONF, canal: 0.3, atlas: 1000, polis: 0 }).find((x) => x.mode === "hold").swaps, 0, "holding stays holding");
});
test("the least exchange: the purse is measured as it lies, as the real Trobot does", () => {
  assert.deepEqual([0.1, 0.05, 0.02].map(leastPart), [0.08, 0.02, 0.01]); assert.deepEqual([leastOf(0.1).part, leastOf(0.05).part, leastOf(0.01).part, leastOf(0.1, 0.01).part], [0.08, 0.02, 0.01, 0.01]);
  const w = new Couple(); w.begin(0, 8, 0.1, { atlas: 200, fee: 0 }); const calm = { n: 1, mid: 80, ratio: 80, day: 80 }; w.step(864e5, 12, 0.1, calm, { ...CONF, mode: "wide", least: 0.3 }); assert.equal(w.swaps, 0); w.step(864e5, 12, 0.1, calm, { ...CONF, mode: "wide", least: 0.05 }); assert.equal(w.swaps, 1);
});
test("the odds of a channel are counted, not promised", () => {
  const day = canalOdds(C, 4), month = canalOdds(C, 84); assert.ok(day.stay < month.stay && month.stay > 0.8 && day.wide < month.wide && month.inside <= 1, JSON.stringify([day, month])); assert.equal(canalOdds(C.slice(0, 5), 42), null); assert.equal(canalOdds([], 42), null, "the page opens before the history has come");
});
test("the cabinet takes the channel, shows its lines, and refuses numbers that are not on the list", () => {
  const c = new Cabinet({ file: "D:/claude-temp/no-such-" + process.pid + "/x.json", candles: () => C, now: () => NOW }); c.save = () => {}; c.way({ mode: "auto", step: 0.02, canal: 0.3, bars: 24 }); assert.deepEqual([c.config.canal, c.config.bars], [0.3, 24]); c.way({ step: 0.05 }); assert.equal(c.config.canal, 0.3, "it stays when it is not asked about");
  assert.throws(() => c.way({ canal: 0.9 })); assert.throws(() => c.way({ bars: 5 })); const a = aim(C, K, NOW, 80, c.config); assert.deepEqual([a.canal.part, a.canal.bars], [0.3, 24]); assert.ok(a.canal.low < 80 && a.canal.high > 80); const v = c.view({ POLIS: 100, ATLAS: 8000 }, [0.008, 0.0001], { one: 1e9 }); assert.ok(v.canal.high > v.canal.low);
  assert.ok(tried(C, K, { ...CONF, canal: 0.3, bars: 42 }).swaps > tried(C, K, CONF).swaps); c.way({ canal: 0 }); assert.deepEqual([c.config.canal, c.config.bars], [undefined, undefined]); assert.ok(CANAL.bars.includes(c.best({ POLIS: 100, ATLAS: 8000 }, [0.008, 0.0001]).config.bars));
});
