import { test } from "node:test";
import assert from "node:assert/strict";
import { Eyes, NAMES, nameOf, read } from "../core/figures.mjs";
import { DEFAULTS, TRADED, fresh, plan } from "../core/engine.mjs";
import { PaperBroker } from "../core/paper.mjs";
import { Purse } from "../core/purse.mjs";
// A path through the given prices, `n` candles for each leg, with a small noise, louder where told.
const path = (points, n = 10, loud = () => 100) => { const out = []; let o = points[0]; for (let j = 1; j < points.length; j += 1) for (let i = 1; i <= n; i += 1) { const c = points[j - 1] + (points[j] - points[j - 1]) * i / n, t = out.length; out.push({ t: t * 144e5, o, c, h: Math.max(o, c) + 0.15, l: Math.min(o, c) - 0.15, v: loud(t) }); o = c; } return out; };
const calm = [100, 101, 100, 101, 100], kinds = (ks) => read(ks).figures.filter((f) => f.kind !== "cross").map((f) => f.kind + f.side);
test("the owner's second bottom: only when the buyer has come, with a stop under it", () => {
  const ks = path([...calm, 92, 96, 92.1, 95], 10, (i) => i >= 70 ? 300 : 100), f = read(ks).figures.find((x) => x.kind === "double"); assert.ok(f, kinds(ks).join()); assert.equal(f.side, 1); assert.equal(nameOf(f), "двойное дно");
  assert.ok(f.t > ks[70].t, "called before the buyer came"); assert.ok(f.stop < 92 && f.goal > 96); assert.equal(f.marks.length, 4);
  assert.ok(!kinds(path([...calm, 92, 96, 90, 93], 10, (i) => i >= 70 ? 300 : 100)).includes("double1"), "a lower bottom is not a second one"); assert.ok(!kinds(path([...calm, 92, 96, 92.1, 95], 10, (i) => i >= 70 ? 20 : 100)).includes("double1"), "nobody buys");
  assert.ok(kinds(path([...calm, 109, 105, 108.9, 106], 10, (i) => i >= 70 ? 300 : 100)).includes("double-1"));
});
test("head and shoulders, and a long wick at the peak of the noise", () => {
  assert.ok(kinds(path([...calm, 105, 102, 109, 102, 105.2, 98])).includes("head-1")); assert.ok(kinds(path([...calm, 96, 99, 92, 99, 95.8, 103])).includes("head1"));
  const ks = path([...calm, 100, 101]), k = ks.at(-1); Object.assign(k, { o: 100.5, l: 97, c: 100.4, h: 100.8, v: 900 }); assert.ok(kinds(ks).includes("wick1")); k.v = 100; assert.ok(!kinds(ks).includes("wick1"), "a quiet wick");
});
test("the eyes do not know the future: what was seen at a candle does not change by what comes later", () => {
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, ks = []; let c = 100; for (let i = 0; i < 1500; i += 1) { const o = c; c *= 1 + (rnd() - 0.5) * 0.03; ks.push({ t: i, o, c, h: Math.max(o, c) * (1 + rnd() * 0.01), l: Math.min(o, c) * (1 - rnd() * 0.01), v: 100 * rnd() * 3 }); }
  const all = read(ks); assert.ok(all.figures.length > 20 && all.ways.length > 5); for (const n of [400, 900, 1300]) { const part = read(ks.slice(0, n)); assert.deepEqual(part.figures, all.figures.filter((f) => f.t < n)); assert.deepEqual(part.ways, all.ways.filter((w) => w.t < n)); }
  assert.ok(all.figures.every((f) => NAMES[f.kind] && (f.price - f.stop) * f.side > 0)); const e = new Eyes(); ks.forEach((k) => e.add(k)); assert.equal(e.ways.at(-1).way, all.way);
});
test("where it goes: higher and higher is up, a broken bottom ends it", () => {
  const up = path([...calm, 104, 102, 107, 105, 110, 108, 113]); assert.equal(read(up).way, 1); assert.equal(read(path([...calm, 104, 102, 107, 105, 110, 108, 113, 104])).way !== 1, true); assert.equal(read(path([...calm, 97, 99, 94, 96, 91, 93, 88])).way, -1);
});
test("a figure is taken only with the days, once, and costs no more than the owner said", () => {
  const f = { t: 5, kind: "double", side: 1, stop: 0.96, goal: 1.06 }, s = { atr: 0.01, figure: f, levels: [], regime: {} }, m = { price: 1, now: 6, tick: 0.0001, qtyStep: 0.1, minWorth: 5, bids: [], asks: [], room: 1e9 }, flat = { qty: 0 }, c = { ...DEFAULTS, mode: "figure", lever: 10, funds: 1000, risk: 0.05 };
  const [o] = plan(c, "figure", s, flat, m); assert.equal(o.side, "Buy"); assert.ok(o.qty * 0.042 <= 5.001 && o.qty * 0.042 > 4.9, "lost by a stop: " + o.qty * 0.042); assert.ok(plan({ ...c, lever: 1, funds: 100 }, "figure", s, flat, m)[0].qty <= 100); assert.ok(plan(c, "figure", s, flat, { ...m, room: 30 })[0].qty <= 30);
  assert.equal(plan(c, "figure", s, { qty: 0, took: 5 }, m).length, 0, "the same figure twice"); assert.equal(plan(c, "figure", s, flat, { ...m, price: 1.045 }).length, 0, "too late"); assert.equal(plan(c, "figure", s, flat, { ...m, price: 0.95 }).length, 0);
  const b = new PaperBroker(100); b.place(o); b.onBar({ o: 1, h: 1, l: 1, c: 1 }, 6); assert.equal(b.aim.goal, 1.06); const out = plan(c, "figure", s, b, m); assert.deepEqual(out.map((x) => [x.role, x.price]), [["TP", 1.06], ["SL", 0.96]]); assert.equal(plan(c, "figure", s, b, { ...m, now: 1e12 })[0].role, "TURN"); assert.equal(new PaperBroker(100, JSON.parse(JSON.stringify(b.save()))).aim.stop, 0.96);
  const ks = path([...calm, 92, 96, 92.1, 95], 10, (i) => i >= 70 ? 300 : 100), n = read(ks).figures.find((x) => x.kind === "double").i + 1; assert.ok(fresh(ks.slice(0, n), "up")); assert.equal(fresh(ks.slice(0, n), "down"), null); assert.equal(fresh(ks.slice(0, n), "wait"), null); assert.equal(fresh(ks.slice(0, n + 1), "up"), null); assert.deepEqual(TRADED.down, ["head", -1]);
  const p = new Purse({ coins: ["AUSDT", "BUSDT"], config: { mode: "figure", funds: 20, lever: 3 } }); assert.deepEqual([...p.engines.values()].map((e) => e.broker.funds), new Array(12).fill(20), "its own coins and the ten great ones"); assert.equal(p.equity(), 20); Object.assign(p.engines.get("AUSDT").broker, { qty: 40, avg: 1, price: 1 }); assert.equal(p.engines.get("BUSDT").room(), 20);
});
test("the owner sees a quiet double bottom too; the robot itself does not trade it, and a figure that is over is not alive", async () => {
  const { read, shown } = await import("../core/figures.mjs"), { strict } = await import("node:assert"), path = []; const go = (from, to, n) => { for (let i = 1; i <= n; i += 1) path.push(from + (to - from) * i / n); }; for (let i = 0; i < 40; i += 1) path.push(100 + (i % 2)); go(100, 80, 10); go(80, 92, 8); go(92, 80.3, 8); go(80.3, 84, 3);
  const bars = (p) => p.map((c, i) => { const o = p[i - 1] ?? c; return { t: i * 144e5, o, c, h: Math.max(o, c) + 0.3, l: Math.min(o, c) - 0.3, v: i < 40 ? 100 : 20 }; }), is = (l) => l.filter((f) => f.kind === "double" && f.side > 0);
  strict.equal(is(read(bars(path)).figures).length, 0); const f = is(shown(bars(path)).figures).at(-1); strict.ok(f && f.quiet && f.alive && f.stop < 80 && f.goal > 92); strict.equal(is(shown(bars([...path, 78])).figures).at(-1).alive, false); strict.equal(is(shown(bars([...path, 90, 99, 105])).figures).at(-1).alive, false);
});
