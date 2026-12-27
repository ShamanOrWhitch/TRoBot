import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../ui/chart.js", import.meta.url), "utf8"), at = src.indexOf("function pocOf("), pocOf = new Function(src.slice(at, src.indexOf("\nfunction paintChart(")) + "; return pocOf;")();
test("the point of control: where most was traded, or where the price stayed longest when there is no volume", () => {
  const k = (lo, hi, v) => [0, lo, hi, lo, hi, v], a = pocOf([k(10, 11, 5), k(10.4, 10.6, 100), k(15, 20, 30)]); assert.ok(a.price > 10.4 && a.price < 10.7 && !a.time, String(a.price)); assert.ok(a.low <= a.price && a.high >= a.price && a.high < 16);
  const b = pocOf([k(70, 75, 0), k(72, 74, 0), k(72, 73, 0), k(90, 99, 0)]); assert.ok(b.time && b.price > 72 && b.price < 73.1); const c = pocOf([], [[1, 2, 5], [2, 3, 50], [3, 4, 6]]); assert.equal(c.price, 2.5); assert.equal(c.low, 2); assert.equal(c.high, 3); assert.equal(pocOf([k(5, 5, 1)]), null);
});
