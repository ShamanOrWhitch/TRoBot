import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plan, DEFAULTS, Engine } from "../core/engine.mjs";
import { PaperBroker } from "../core/paper.mjs";
import { ladderOf, levelAt, middles, shareAt } from "../core/wide.mjs";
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
test("the owner's grid: one line in the middle, little near it, the most at the edge; each step out sells, at the middle all is taken back", () => {
  near(shareAt(0), 0.5, 1e-9); near(shareAt(14), 0, 1e-9); near(shareAt(-14), 1, 1e-9); const l = ladderOf(74), up = l.filter((x) => x.k > 0); assert.equal(up.length, 14); near(up[0].price, 146.5, 0.5); assert.ok(up[0].part > up.at(-1).part * 10, "the further the bigger"); near(l.reduce((x, y) => x + y.part, 0), 1, 1e-9); assert.ok(ladderOf(74, 0, 0.05, "even").filter((x) => x.k).every((x, _, m) => Math.abs(x.part - m[0].part) < 1e-9));
  assert.equal(levelAt(74 * 1.04, 74, 0), 0); assert.equal(levelAt(74 * 1.051, 74, 0), 1); assert.equal(levelAt(74 * 1.02, 74, 5), 5, "nothing is taken back on the way"); assert.equal(levelAt(74 * 0.999, 74, 5), 0, "all of it at the middle"); assert.equal(levelAt(74, 74, 5), 0); assert.equal(levelAt(74 * 1.3, 74, 1), 5); assert.equal(levelAt(74 * 0.5, 74, 3), -14); assert.equal(levelAt(1000, 74, 0), 14); assert.deepEqual(middles([5, 1, 3].concat(Array(60).fill(2))).slice(-1), [2]); assert.equal(middles([1, 2])[1], null);
});
test("the grid in the engine: spot, never more than there is; at the edge all is given", () => {
  const s = { atr: 1, usual: 80, levels: [] }, m = { price: 80, now: 0, tick: 0.001, qtyStep: 0.0001, minWorth: 0.1, bids: [], asks: [] }, c = { ...DEFAULTS, mode: "wide", funds: 1000 }, pos = (qty, all, level) => ({ qty, level, avg: 80, tag: qty ? "wide" : null, equity: () => all }), run = (p, x) => plan(c, "wide", s, p, { ...m, price: x });
  const [b] = run(pos(0, 1000), 80); assert.equal(b.role, "W+"); assert.equal(b.level, 0); near(b.qty * 80, 500, 0.1); assert.deepEqual(run(pos(6.25, 1000, 0), 83), []); const [x] = run(pos(6.25, 1375, 0), 120); assert.equal(x.role, "W-"); assert.equal(x.level, 8); assert.ok(x.reduce && x.qty < 6.25);
  const [all] = run(pos(6.25, 1750, 3), 200); assert.equal(all.qty, 6.25); const [most] = run(pos(1, 1000, 0), 30); assert.equal(most.level, -14); assert.ok(most.qty * 30 < 970); assert.deepEqual(plan(c, "wide", { ...s, usual: null }, pos(0, 1000), m), []); assert.equal(plan(c, "wide", s, { ...pos(-2, 1000), tag: "down" }, m)[0].role, "TURN");
});
test("nothing stops the pair and nothing is borrowed for it, in any way; an isolated deal loses its stake and no more", () => {
  const b = new PaperBroker(100), e = new Engine(b, { symbol: PAIR, mode: "up", lever: 5, funds: 100, running: true }), s = { ma: 70, atr: 1, levels: [], candles: [], regime: { kind: "flat", lean: 0 }, cmo: 0, rsi: 50, usual: 74 }, go = (x, c = e, y = s) => { c.decide(y, [], x, { b: [], a: [] }, { b: [], a: [] }, RULES, 1, 0, x); return c.broker.orders; };
  go(75); assert.ok(b.orders.every((o) => o.price * o.qty <= 100)); b.onBar({ o: 75, h: 75, l: 75, c: 75 }, 2); assert.ok(b.qty > 0); go(75); assert.ok(!b.orders.some((o) => o.role === "SL")); b.onBar({ o: 20, h: 20, l: 20, c: 20 }, 3); assert.ok(b.qty > 0, "it is held"); const r = new Engine(new PaperBroker(100), { symbol: PAIR, mode: "range", funds: 100, running: true }); assert.equal(go(75, r)[0].role, "W+", "a sideways market of the pair is the grid"); const d = new Engine(new PaperBroker(100), { symbol: PAIR, mode: "down", funds: 100, running: true }); assert.ok(!go(75, d).some((o) => o.side === "Sell" && !o.reduce), "there is no short");
  const i = new Engine(new PaperBroker(100), { symbol: "XRPUSDT", mode: "hold", lever: 20, iso: true, stake: 1, funds: 100, running: true }), k = i.broker, q = { ...RULES, tick: 0.0001, qtyStep: 0.1, minWorth: 5, toll: 0 }, step = (x) => i.decide({ ...s, ma: 1 }, [], x, { b: [], a: [] }, { b: [], a: [] }, q, 1, 0, x); assert.equal(i.c.lever, 20); step(1); k.onBar({ o: 1, h: 1, l: 1, c: 1 }, 2); near(k.qty, 19.8, 0.2); step(1); assert.ok(!k.orders.some((o) => o.role === "SL")); k.onBar({ o: 1, h: 1, l: 0.96, c: 0.97 }, 3); assert.ok(k.qty > 0); k.onBar({ o: 0.97, h: 0.97, l: 0.9, c: 0.9 }, 4); assert.equal(k.qty, 0); assert.equal(k.fills.at(-1).role, "ЛИКВИД"); near(k.equity(), 99, 0.05);
  assert.equal(new Engine(new PaperBroker(100), { lever: 50 }).c.lever, 10, "so much only for an isolated deal");
});
test("the time machine with the pair: another coin is a new run, and how each run has ended is written down", () => {
  const dir = mkdtempSync(join(tmpdir(), "pair-")); try {
    const h = new History(dir), T = Date.UTC(2021, 8, 8), wave = (i) => 80 * Math.exp(0.5 * Math.sin(i / 90)); h.write(PAIR, Array.from({ length: 6 * 500 }, (_, i) => { const c = wave(i); return { t: T + i * H4 - 9e5, o: c, h: c, l: c, c, v: 0 }; })); assert.deepEqual(h.coins, [PAIR]);
    const info = { rules: RULES, funding: [] }, src = { candles: (s) => h.candles(s), info: () => info, has: (s) => h.has(s) }, tries = { list: [], n: 0, save() { this.n += 1; } }, w = new Offline(src, { config: { funds: 1000, symbol: "XRPUSDT", mode: "wide" } }, () => {}, () => {}, tries);
    assert.equal(w.first(), Date.UTC(2022, 11, 20)); w.pick(PAIR, "2020-01-01"); assert.equal(w.now, Date.UTC(2021, 11, 8)); assert.deepEqual(w.purse.coins, [PAIR]); assert.throws(() => w.pick("../X", ""), /Нет такой/); assert.throws(() => w.restart("2021-10-01"), /Начало/);
    w.purse.set({ running: true }); for (const [s, e] of w.purse.engines) w.life(s, e); w.begin(); while (w.step()) w.follow(); w.finish("до конца");
    const [t] = tries.list; assert.equal(tries.n, 1); assert.equal(t.mode, "wide"); assert.deepEqual(t.coins, [PAIR]); assert.equal(t.why, "до конца"); assert.ok(t.end / t.start > t.hold * 1.5, "on a wave it gathers: " + t.end / t.start + " against " + t.hold); assert.ok(t.fall > 0 && t.fall < 0.6); const b = [...w.purse.engines.values()][0].broker; assert.ok(b.fills.length > 5 && b.fills.every((f) => f.fee >= f.price * f.qty * 0.009), "an exchange in the small pools is dear"); assert.ok(b.born);
    w.restart("2021-12-08"); assert.equal(w.purse.c.symbol, PAIR); assert.equal(w.trial, null); assert.equal(tries.list.length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("a coin of the basket is only looked at, a foreign one begins a new run with it alone", () => {
  const w = new Offline({ candles: () => [], info: () => ({ rules: null, funding: [] }), has: () => true }, { config: { funds: 100, symbol: "XRPUSDT", mode: "auto" }, coins: ["XRPUSDT", "ADAUSDT"], now: Date.UTC(2024, 0, 5) }, () => {}, () => {}), p = w.purse;
  w.pick("ADAUSDT", "2023-01-01"); assert.equal(w.purse, p); assert.equal(p.c.symbol, "ADAUSDT"); assert.equal(w.now, Date.UTC(2024, 0, 5)); w.pick("SOLUSDT", "2023-01-01"); assert.deepEqual(w.purse.coins, ["SOLUSDT"]); assert.equal(w.now, Date.UTC(2023, 0, 1));
});
