import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Collector, DAY, POOLS, put } from "../core/collector.mjs";
import { inside } from "../core/orca.mjs";
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`), POOL = Object.keys(POOLS)[0];

test("the money put into a range is worth what was given, half and half", () => { const p = put(100, 86, 0.3, 0.00008, 8), [a, b] = inside(p, Math.sqrt(86)); near((a * 86 + b) / 1e8 * 0.00008, 100, 0.01); near(a * 86 / (a * 86 + b), 0.5, 0.001); });
test("the collector: gathers inside, not outside; stays or follows only after a day; compared with holding both", async () => {
  const dir = mkdtempSync(join(tmpdir(), "col-")); let t = 1e12, price = 100, grown = 0n, off = false; const usdB = 0.0001;
  const ask = async (path) => { if (off) throw Error("Orca не отвечает"); return path.startsWith("/tokens/A") ? { priceUsdc: String(price * usdB) } : path.startsWith("/tokens/") ? { priceUsdc: String(usdB) } : { price: String(price), sqrtPrice: String(BigInt(Math.round(Math.sqrt(price) * 2 ** 64))), tickCurrentIndex: Math.floor(Math.log(price) / Math.log(1.0001)), feeGrowthGlobalA: "0", feeGrowthGlobalB: String(grown), liquidity: String(10 ** 15), feeRate: 3000, tokenA: { address: "A", symbol: "POLIS", decimals: 8 }, tokenB: { address: "B", symbol: "ATLAS", decimals: 8 } }; };
  const c = new Collector({ file: join(dir, "c.json"), ask, now: () => t }), pass = async (hours, p, fee = 0) => { t += hours * 36e5; price = p; grown += BigInt(Math.round(fee * 2 ** 40)) << 24n; await c.look(); };
  try {
    await assert.rejects(c.start({ pool: "x", width: 0.3, rule: "stay", money: 20 }), /из списка/); await assert.rejects(c.start({ pool: POOL, width: 0.3, rule: "stay", money: 0 }), /Сумма/);
    await c.start({ pool: POOL, width: 0.3, rule: "stay", money: 20 }); await c.start({ pool: POOL, width: 0.3, rule: "follow", money: 20 }); const v = () => c.view().bots;
    near(v()[0].worth, 20, 0.01); near(v()[0].more, 0, 1e-6); near(v()[0].lo, 100 / 1.3, 0.1); near(v()[0].hi, 130, 0.1);
    await pass(1, 100, 0.0001); const got = v()[0].got[1]; assert.ok(got > 0); near(got, c.bots[0].L * 0.0001 / 1e8 * 1e15 / (1e15 + c.bots[0].L), got * 1e-3); near(v()[0].more, v()[0].gotWorth / 20, 1e-6);
    await pass(1, 150); assert.equal(v()[0].works, false); near(v()[0].have[0], 0, 1e-9); assert.ok(v()[0].more < 0, "holding both would have been better now"); const before = v()[0].got[1]; await pass(1, 150, 0.0001); assert.equal(v()[0].got[1], before, "outside nothing is gathered");
    await pass(10, 150); assert.equal(v()[1].moves, 0, "a jump is not followed at once"); await pass(14, 150); assert.equal(v()[1].moves, 1); assert.equal(v()[1].works, true); near(v()[1].hi, 195, 0.5); assert.equal(v()[0].moves, 0); assert.ok(v()[1].worth < v()[0].worth + v()[1].gotWorth, "the change is not free");
    await pass(1, 150, 5); assert.ok(v()[1].gotWorth > 0.5); near(c.bots[1].fee[1], 0, 1e-9); assert.ok(v()[1].worth > v()[0].worth, "what was gathered is put back");
    const again = new Collector({ file: join(dir, "c.json"), ask, now: () => t }); assert.equal(again.bots.length, 2, "remembered after a restart"); assert.equal(again.view().bots[0].worth, undefined); await again.look(); near(again.view().bots[0].worth, v()[0].worth, 1e-6);
    off = true; await c.look(); assert.match(c.view().error, /не отвечает/); c.stop(1); assert.deepEqual(v().map((b) => b.id), [2]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("the live collector waits in dollars while both fall and comes back with more", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cash-")); let t = 1000 * DAY, k = 1; const ask = async (p) => p.startsWith("/tokens/A") ? { priceUsdc: String(0.008 * k) } : p.startsWith("/tokens/") ? { priceUsdc: String(0.0001 * k) } : { price: "80", sqrtPrice: String(BigInt(Math.round(Math.sqrt(80) * 2 ** 64))), feeGrowthGlobalA: "0", feeGrowthGlobalB: "0", liquidity: String(10 ** 16), tickCurrentIndex: 0, feeRate: 3000, tokenA: { address: "A", symbol: "POLIS", decimals: 8 }, tokenB: { address: "B", symbol: "ATLAS", decimals: 8 } }, idx = Math.sqrt(0.008 * 0.0001);
  try {
    const c = new Collector({ file: join(dir, "c.json"), ask, past: async () => Array.from({ length: 900 }, (_, i) => [100 + i, 80, idx]), now: () => t }), day = async (x) => { k = x; t += DAY; await c.look(); return c.view().bots; }; await c.start({ pool: POOL, width: 0.3, rule: "wide", cash: true, money: 20 }); await c.start({ pool: POOL, width: 0.3, rule: "wide", money: 20 }); await day(1);
    let [a, b] = await day(0.8); assert.equal(a.inside, true, "the day is not over yet"); [a, b] = await day(0.7); assert.equal(a.inside, false); assert.deepEqual(a.have, [0, 0]); near(a.usd, a.worth, 1e-9); assert.equal(b.inside, true); for (const x of [0.5, 0.3, 0.2, 0.1]) [a, b] = await day(x); assert.ok(a.worth > b.worth * 5); near(b.more, 0, 1e-6);
    for (let i = 0; i < 40; i += 1) [a, b] = await day(0.1); [a, b] = await day(0.13); [a, b] = await day(0.13); assert.equal(a.inside, true); assert.ok(a.have[0] > b.have[0] * 5 && a.have[1] > b.have[1] * 5); assert.deepEqual(a.deals.map((d) => d.kind), ["in", "out"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("one of the two without a price: the pool tells it", async () => {
  const c = new Collector({ file: join(tmpdir(), "none-" + process.pid + ".json"), ask: async (p) => p.startsWith("/tokens/A") ? { priceUsdc: null } : p.startsWith("/tokens/") ? { priceUsdc: "0.0001" } : { price: "80", sqrtPrice: String(BigInt(Math.round(Math.sqrt(80) * 2 ** 64))), feeGrowthGlobalA: "0", feeGrowthGlobalB: "0", liquidity: "1", feeRate: 3000, tokenA: { address: "A", symbol: "POLIS", decimals: 8 }, tokenB: { address: "B", symbol: "ATLAS", decimals: 8 } } }); near((await c.market(POOL)).usd[0], 0.008, 1e-9);
});
test("the grid of the collector: gives the dear one step by step and takes it back, both grow; a jerk of the pool is taken", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wide-")); let t = 1000 * DAY, price = 80, pool = null; const usdB = 0.0001, at = () => pool || price;
  const ask = async (path) => path.startsWith("/tokens/A") ? { priceUsdc: String(price * usdB) } : path.startsWith("/tokens/") ? { priceUsdc: String(usdB) } : { price: String(at()), sqrtPrice: String(BigInt(Math.round(Math.sqrt(at()) * 2 ** 64))), tickCurrentIndex: 0, feeGrowthGlobalA: "0", feeGrowthGlobalB: "0", liquidity: String(10 ** 16), feeRate: 3000, tokenA: { address: "A", symbol: "POLIS", decimals: 8 }, tokenB: { address: "B", symbol: "ATLAS", decimals: 8 } };
  const past = async () => Array.from({ length: 900 }, (_, i) => [100 + i, 80]), c = new Collector({ file: join(dir, "c.json"), ask, past, now: () => t }), go = async (p, inside = null) => { t += 36e5; price = p; pool = inside; await c.look(); return c.view().bots[0]; };
  try {
    await c.start({ pool: POOL, width: 0.3, rule: "wide", money: 20 }); let b = await go(80); assert.equal(b.moves, 0); near(b.worth, 20, 0.01); assert.equal(b.usual, 80); assert.equal(b.ladder.length, 29); const [p0, a0] = b.have;
    b = await go(83); assert.equal(b.moves, 0); b = await go(110); assert.equal(b.moves, 1); assert.ok(b.have[0] < p0 && b.have[1] > a0); assert.equal(b.deals[0].buy, false); assert.ok(b.ladder.filter((x) => x.taken).length >= 5);
    for (const p of [100, 90, 80, 72, 60, 50, 60, 72, 80]) b = await go(p); assert.ok(b.more > 0.03, String(b.more)); assert.ok(b.have[0] > p0 * 0.99 && b.have[1] > a0 * 0.99); const calm = b.moves;
    b = await go(80, 45); assert.equal(b.moves, calm + 1); assert.equal(b.deals[0].jerk, true); assert.ok(b.deals[0].buy && b.deals[0].price < 50, "only the pool was jerked, and there it is bought"); const more = b.more; b = await go(80); assert.ok(b.more > more - 0.02 && b.more > 0.05, String(b.more));
    const poor = new Collector({ file: join(dir, "p.json"), ask, now: () => t }); await poor.start({ pool: POOL, width: 0.3, rule: "wide", money: 20 }); price = 200; pool = null; await poor.look(); assert.equal(poor.view().bots[0].moves, 0, "it does not know the middle yet");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
