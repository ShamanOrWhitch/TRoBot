import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plan, DEFAULTS, Engine } from "../core/engine.mjs";
import { PaperBroker } from "../core/paper.mjs";
import { Couple, knowledge, mood } from "../core/couple.mjs";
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
  const asked = [], net = async (u) => { asked.push(u); return { ok: true, json: async () => ({ coins: { x: { prices: [{ timestamp: 10 * H4 / 1000 + 60, price: u.includes("poLis") ? 8 : 0.1 }] } } }) }; }; const l = await pairCandles([{ t: 9 * H4 - 9e5, o: 1, h: 1, l: 1, c: 1, v: 0.1 }], 11 * H4, net); assert.equal(l.length, 2); assert.equal(Math.round(l[1].c), 80); assert.ok(asked.every((u) => u.startsWith("https://coins.llama.fi/")));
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
test("the purse of the pair: dollars are told in tokens at once; the grid gathers; both fall - it waits in dollars, both grow - it has more of them", () => {
  const w = new Couple(); w.begin(0, 8, 0.1, 20); assert.deepEqual(w.from.coins, [1.25, 100]); near(w.worth(), 20, 1e-9); const way = { grid: true, cash: true, shape: "edge", step: 0.05 }, calm = { mid: 80, last: 1, mean: 1, ratio: 80 };
  w.step(DAY, 8, 0.1, calm, way); assert.deepEqual(w.coins, [1.25, 100]); w.step(DAY * 2, 12, 0.1, { ...calm, ratio: 120 }, way); assert.ok(w.coins[0] < 1.25 && w.coins[1] > 100, "POLIS is dear: a part is given"); w.step(DAY * 3, 8, 0.1, { ...calm, ratio: 79.9 }, way); assert.ok(w.coins[0] >= 1.25 && w.worth() > w.hold(), "at the middle it is taken back, and there is more"); assert.equal(w.swaps, 2);
  w.step(DAY * 4, 8, 0.1, { ...calm, last: 0.9 }, way); assert.deepEqual(w.coins, [0, 0]); const usd = w.usd; near(usd, w.worth(), 1e-9); assert.ok(usd > 19.5); w.step(DAY * 5, 0.8, 0.01, { ...calm, last: 0.9 }, way); near(w.worth(), usd, 1e-9, "it fell tenfold, the dollars stand"); assert.ok(w.view().times > 9); w.step(DAY * 6, 0.8, 0.01, { ...calm, last: 1.2 }, way); assert.equal(w.usd, 0); assert.ok(w.coins[0] > 12 && w.coins[1] > 950); assert.equal(w.exits, 2);
  assert.ok(w.deals.map((d) => d.kind).join() === "sell,buy,out,in"); near(new Couple(w.save()).worth(), w.worth(), 1e-9); const h = new Couple(); h.begin(0, 8, 0.1, 20); h.step(DAY, 4, 0.05, { ...calm, last: 0.1, ratio: 160 }, { ...way, grid: false, cash: false }); assert.deepEqual(h.coins, [1.25, 100]); assert.equal(mood(0.97, 1, true), true); assert.equal(mood(0.5, null, true), true, "it does not know yet");
  const k = knowledge([1, 2, 3, 4].flatMap((d) => [0, 1].map((q) => ({ t: d * DAY + q * 4e7 - 9e5, c: d * 10 + q, v: 1 }))), (l) => l.map(() => 7)); assert.equal(k(3 * DAY + 5e7, 2).last, Math.sqrt(21), "the day that is not over is not known"); assert.equal(k(1 * DAY, 2).last, null);
});
test("the time machine with the pair: another coin is a new run, and how each run has ended is written down in dollars and in tokens", () => {
  const dir = mkdtempSync(join(tmpdir(), "pair-")); try {
    const h = new History(dir), T = Date.UTC(2021, 8, 8); h.write(PAIR, Array.from({ length: 3000 }, (_, i) => { const c = 80 * Math.exp(0.5 * Math.sin(i / 90)); return { t: T + i * H4 - 9e5, o: c, h: c, l: c, c, v: 0.1 * Math.exp(-i / 1500 + 0.6 * Math.sin(i / 200)) }; })); assert.deepEqual(h.coins, [PAIR]);
    const src = { candles: (s) => h.candles(s), info: () => ({ rules: RULES, funding: [] }), has: (s) => h.has(s) }, tries = { list: [], n: 0, save() { this.n += 1; } }, w = new Offline(src, { config: { funds: 1000, dollars: 50, symbol: "XRPUSDT", mode: "knife" } }, () => {}, () => {}, tries);
    assert.equal(w.first(), Date.UTC(2022, 11, 20)); w.pick(PAIR, "2020-01-01"); assert.equal(w.purse.c.mode, "wide", "a way that is not for the pair is changed for its own"); assert.equal(w.now, Date.UTC(2021, 11, 8)); assert.throws(() => w.pick("../X", ""), /Нет такой/); assert.throws(() => w.restart("2021-10-01"), /Начало/);
    const run = (patch) => { w.purse.set(patch); w.restart("2021-12-08"); w.begin(); while (w.step()) w.follow(); w.finish("до конца"); return tries.list.at(-1); }, both = run({}), coins = run({ cash: false }), hold = run({ mode: "hold" }); assert.equal(tries.n, 3); assert.equal(both.start, 50); assert.deepEqual(both.coins, [PAIR]); near(hold.end / 50, hold.hold, 1e-9); near(hold.times, 1, 1e-9); assert.ok(coins.times > 1.2, "the grid gathers tokens: " + coins.times); assert.ok(both.end > coins.end * 1.2 && both.times > coins.times, "with dollars there is more of both: " + both.times); assert.ok(w.state().couple.track.length > 100);
    w.purse.set({ symbol: "XRPUSDT" }); w.match(); assert.equal(w.couple, null); w.purse.set({ symbol: PAIR }); w.match(); assert.ok(w.couple && !w.couple.begun);
    w.data.clear(); assert.ok(w.source().candles[0].v > 0, "the prices are there before START"); assert.ok(w.data.get(PAIR + w.purse.c.tf)?.candles.length > 2000);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("a coin of the basket is only looked at, a foreign one begins a new run with it alone", () => {
  const w = new Offline({ candles: () => [], info: () => ({ rules: null, funding: [] }), has: () => true }, { config: { funds: 100, symbol: "XRPUSDT", mode: "auto" }, coins: ["XRPUSDT", "ADAUSDT"], now: Date.UTC(2024, 0, 5) }, () => {}, () => {}), p = w.purse;
  w.pick("ADAUSDT", "2023-01-01"); assert.equal(w.purse, p); assert.equal(p.c.symbol, "ADAUSDT"); assert.equal(w.now, Date.UTC(2024, 0, 5)); w.pick("SOLUSDT", "2023-01-01"); assert.deepEqual(w.purse.coins, ["SOLUSDT"]); assert.equal(w.now, Date.UTC(2023, 0, 1));
});
