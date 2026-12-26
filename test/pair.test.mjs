import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plan, DEFAULTS } from "../core/engine.mjs";
import { History } from "../core/history.mjs";
import { Offline } from "../core/offline.mjs";
import { PAIR, RULES, candlesOf, drawn, isSymbol, pairCandles } from "../core/pair.mjs";
import { clean } from "../core/purse.mjs";
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`), H4 = 144e5, DAY = 864e5;

test("the pair: a price is known only at its moment, a leap of the archive is thrown out, the picture is joined", async () => {
  const p = new Map([[10, 8], [11, 8.2], [12, 20], [13, 8.1], [14, 9]]), a = new Map([[10, 0.1], [11, 0.1], [12, 0.1], [13, 0.1], [14, 0.1], [15, 0.1]]), c = candlesOf(p, a);
  assert.deepEqual(c.map((k) => Math.round(k.c)), [80, 82, 81, 90]); assert.equal(c[0].t + 9e5, 10 * H4); assert.equal(c[1].o, c[1].c, "what was decided at one price is done at the next"); assert.equal(drawn(c)[1].o, c[0].c); assert.equal(drawn(c)[3].h, 90);
  assert.ok(isSymbol(PAIR) && isSymbol("XRPUSDT") && !isSymbol("ATLASPOLIS")); assert.deepEqual(clean([PAIR, "SOL"]), [PAIR, "SOLUSDT"]);
  const asked = [], net = async (u) => { asked.push(u); return { ok: true, json: async () => ({ coins: { x: { prices: [{ timestamp: 10 * H4 / 1000 + 60, price: u.includes("poLis") ? 8 : 0.1 }] } } }) }; }; const l = await pairCandles([{ t: 9 * H4 - 9e5, o: 1, h: 1, l: 1, c: 1, v: 0 }], 11 * H4, net); assert.equal(l.length, 2); assert.equal(Math.round(l[1].c), 80); assert.ok(asked.every((u) => u.startsWith("https://coins.llama.fi/")));
});
test("the wide way: half at the usual price, sells what is dear, never more than there is", () => {
  const s = { atr: 1, usual: 80, levels: [] }, m = { price: 80, now: 0, tick: 0.001, qtyStep: 0.0001, minWorth: 0.1, bids: [], asks: [] }, c = { ...DEFAULTS, mode: "wide", funds: 1000 }, pos = (qty, price, all) => ({ qty, avg: 80, tag: qty ? "wide" : null, equity: () => all }), run = (p, x) => plan(c, "wide", s, p, { ...m, price: x });
  const [b] = run(pos(0, 80, 1000), 80); assert.equal(b.role, "W+"); near(b.qty * 80, 500, 0.1); assert.deepEqual(run(pos(6.25, 80, 1000), 88), []); const [x] = run(pos(6.25, 140, 1375), 140); assert.equal(x.role, "W-"); assert.equal(x.reduce, true); assert.ok(x.qty < 6.25);
  const [all] = run(pos(6.25, 200, 1750), 200); assert.equal(all.qty, 6.25, "at the edge all is given"); const [most] = run(pos(1, 30, 1000), 30); assert.ok(most.qty * 30 < 970); assert.deepEqual(plan(c, "wide", { ...s, usual: null }, pos(0, 80, 1000), m), []); assert.equal(plan(c, "wide", s, { ...pos(-2, 80, 1000), tag: "down" }, m)[0].role, "TURN"); assert.deepEqual(plan({ ...c, mode: "up" }, "wait", s, pos(6.25, 200, 1750), { ...m, price: 200 }), [], "another way does not touch it");
});
test("the time machine with the pair: another coin is a new run, and how each run has ended is written down", () => {
  const dir = mkdtempSync(join(tmpdir(), "pair-")); try {
    const h = new History(dir), T = Date.UTC(2021, 8, 8), wave = (i) => 80 * Math.exp(0.5 * Math.sin(i / 90)); h.write(PAIR, Array.from({ length: 6 * 500 }, (_, i) => { const c = wave(i); return { t: T + i * H4 - 9e5, o: c, h: c, l: c, c, v: 0 }; })); assert.deepEqual(h.coins, [PAIR]);
    const info = { rules: RULES, funding: [] }, src = { candles: (s) => h.candles(s), info: () => info, has: (s) => h.has(s) }, tries = { list: [], n: 0, save() { this.n += 1; } }, w = new Offline(src, { config: { funds: 1000, symbol: "XRPUSDT", mode: "wide" } }, () => {}, () => {}, tries);
    assert.equal(w.first(), Date.UTC(2022, 11, 20)); w.pick(PAIR, "2020-01-01"); assert.equal(w.now, Date.UTC(2021, 11, 8)); assert.deepEqual(w.purse.coins, [PAIR]); assert.throws(() => w.pick("../X", ""), /Нет такой/); assert.throws(() => w.restart("2021-10-01"), /Начало/);
    w.purse.set({ running: true }); for (const [s, e] of w.purse.engines) w.life(s, e); w.begin(); while (w.step()) w.follow(); w.finish("до конца");
    const [t] = tries.list; assert.equal(tries.n, 1); assert.equal(t.mode, "wide"); assert.deepEqual(t.coins, [PAIR]); assert.equal(t.why, "до конца"); assert.ok(t.end / t.start > t.hold * 1.1, "on a wave it gathers: " + t.end / t.start + " against " + t.hold); assert.ok(t.fall > 0 && t.fall < 0.5); const b = [...w.purse.engines.values()][0].broker; assert.ok(b.fills.length > 5 && b.fills.every((f) => f.fee >= f.price * f.qty * 0.009), "an exchange in the small pools is dear"); assert.ok(b.born);
    w.restart("2021-12-08"); assert.equal(w.purse.c.symbol, PAIR); assert.equal(w.trial, null); assert.equal(tries.list.length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("a coin of the basket is only looked at, a foreign one begins a new run with it alone", () => {
  const w = new Offline({ candles: () => [], info: () => ({ rules: null, funding: [] }), has: () => true }, { config: { funds: 100, symbol: "XRPUSDT", mode: "auto" }, coins: ["XRPUSDT", "ADAUSDT"], now: Date.UTC(2024, 0, 5) }, () => {}, () => {}), p = w.purse;
  w.pick("ADAUSDT", "2023-01-01"); assert.equal(w.purse, p); assert.equal(p.c.symbol, "ADAUSDT"); assert.equal(w.now, Date.UTC(2024, 0, 5)); w.pick("SOLUSDT", "2023-01-01"); assert.deepEqual(w.purse.coins, ["SOLUSDT"]); assert.equal(w.now, Date.UTC(2023, 0, 1));
});
