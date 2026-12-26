import { test } from "node:test";
import assert from "node:assert/strict";
import { levels, netOf, standing } from "../core/levels.mjs";
test("what stands between the lines: more where more is given, nothing where nobody is", () => {
  const net = [[-1000, 100n], [-100, 900n], [100, -900n], [1000, -100n]], p = (t) => 1.0001 ** t, r = standing(net, 1000n, 0, [p(-2000), p(-1000), p(-100), p(0), p(100), p(1000), p(2000)]); assert.ok(r[0] < 1e-6 && r[5] < 1e-6); assert.ok(Math.abs(r[2] - 1000 * (1 - p(-50))) < 1e-6, "below the price: ATLAS that waits"); assert.ok(r[2] / 100 > r[1] / 900 * 8 && r[3] / 100 > r[4] / 900 * 8);
});
test("the tables of ticks, whole and thin, and the sum over the pools with the trades", async () => {
  const b = Buffer.alloc(9988); b.writeInt32LE(-5632, 8); const o = 12 + 87 * 113; b[o] = 1; b.writeBigUInt64LE(500n, o + 1); assert.deepEqual(netOf(b, 64), [[-64, 500n]]); const thin = Buffer.alloc(300); thin.writeInt32LE(0, 8); thin[61] = 1; thin.fill(255, 62, 78); assert.deepEqual(netOf(thin, 64), [[64, -1n]]);
  const r = await levels({ rpc: async () => ({ value: [null] }), ask: async () => ({ tickSpacing: 64, liquidity: String(10 ** 12), tickCurrentIndex: 43000, tokenB: { decimals: 8 } }), pools: ["6jYALVrSAEw4oFXHnH5uSnx5Sgs2b6hCZgc9eequnTDy"], lines: [60, 70, 80], trades: async () => [[65, 10], [75, 5], [75, 7], [500, 1]] }); assert.deepEqual(r.traded, [10, 12]); assert.ok(r.stand[0] > 0);
});
