import test from "node:test"; import assert from "node:assert/strict"; import { join, shift, shiftAll } from "../core/shift.mjs"; import { DEFAULTS } from "../core/engine.mjs";
/* "Оно должно лежать на сайте у меня и работать автоматически… раз в 15 минут." */
const Q = 9e5, T0 = Date.UTC(2026, 8, 1), rules = { tick: 0.0001, qtyStep: 0.1, minWorth: 5 };
function walk(seed, n = 90 * 96, p = 1) { let x = seed; const rnd = () => (x = x * 16807 % 2147483647) / 2147483647, out = []; for (let i = 0; i < n; i += 1) { const o = p, drift = Math.sin(i / 900 + seed) * 0.0006; p *= 1 + drift + (rnd() - 0.5) * 0.008; const h = Math.max(o, p) * (1 + rnd() * 0.002), l = Math.min(o, p) * (1 - rnd() * 0.002); out.push({ t: T0 + i * Q, o, h, l, c: p, v: 1e5 * (0.5 + rnd()) }); } return out; }
const bars = { XRPUSDT: walk(11), ADAUSDT: walk(77, 90 * 96, 0.5) }, market = (n) => (s) => bars[s] ? { bars: bars[s].slice(0, n), days: [], rules } : null, at = (i) => T0 + i * Q;
const start = (more = {}) => ({ config: { ...DEFAULTS, symbol: "XRPUSDT", funds: 100, mode: "auto", rule: true, frame: 240, running: true, soft: true, levels: "both", ...more }, coins: ["XRPUSDT", "ADAUSDT"], at: at(60 * 96) });
const plain = (x) => JSON.parse(JSON.stringify(x));
test("woken every quarter of an hour, or once after five days of darkness: the same game to the last cent", () => {
  const from = 60 * 96, to = from + 5 * 96; let a = start(); for (let i = from + 1; i <= to; i += 1) a = plain(shift(a, market(i), at(i) + 1000).saved); const b = plain(shift(start(), market(to), at(to) + 1000).saved);
  assert.equal(a.at, at(to)); assert.equal(b.at, a.at); assert.deepEqual(a.brokers, b.brokers); assert.equal(a.done, b.done); assert.equal(a.config.levels, "both"); assert.equal(a.config.running, true);
});
test("it trades: deals are made, orders stand, the past is not lived twice", () => {
  const to = 88 * 96, x = shift(start(), market(to), at(to), 1e9); assert.ok(x.lived === 28 * 96, String(x.lived)); const f = Object.values(x.saved.brokers).flatMap((b) => b.fills); assert.ok(f.length > 3, "deals: " + f.length); assert.ok(f.every((y) => y.time > start().at)); assert.ok(f.some((y) => y.role.startsWith("A") && y.type === "limit"), "nobody has come in by a limit order");
  const y = shift(plain(x.saved), market(to), at(to)); assert.equal(y.lived, 0); assert.deepEqual(plain(y.saved.brokers), plain(x.saved.brokers));
});
test("a robot that stands is left alone; a strange game does not break the others; no prices - no invented ones", () => {
  const still = { ...start(), config: { ...start().config, running: false } }; assert.equal(shift(still, market(6000)).saved, still); const x = shift(start({ mode: "up", symbol: "NOSUCHUSDT" }), market(60 * 96 + 10), at(60 * 96 + 10)); assert.equal(x.lived, 0); assert.match(x.note, /Нет цен: NOSUCH/);
  const evil = { ...start(), brokers: { "__proto__": 1, "../x": {}, XRPUSDT: { orders: Array(5000).fill({ price: 1, qty: 1, side: "Buy", type: "limit" }), fills: "no" } } }; const z = shift(plain(evil), market(60 * 96 + 4), at(60 * 96 + 4)); assert.ok(z.lived === 4);
});
test("candles are joined without doubles, holes are filled with the last price, rubbish is thrown out", () => {
  const k = (i, c) => ({ t: i * Q, o: c, h: c, l: c, c, v: 1 }), l = join([k(1, 5), k(2, 6)], [k(2, 7), k(5, 8), { ...k(6, 9), h: 1 }, { ...k(7, -1) }, { t: 6 * Q + 1, o: 1, h: 1, l: 1, c: 1, v: 1 }], Q); assert.deepEqual(l.map((x) => [x.t / Q, x.c, x.v]), [[1, 5, 1], [2, 7, 1], [3, 7, 0], [4, 7, 0], [5, 8, 1]]); assert.equal(join(l, [], Q, 2 * Q).length, 3);
});
test("POLIS and ATLAS on the site: poured one into the other at each new price, never sold for dollars, and a day of darkness changes nothing", async () => {
  const { pour } = await import("../core/flow.mjs"), H = 144e5, C = Array.from({ length: 1500 }, (_, i) => { const c = 80 * Math.exp(0.45 * Math.sin(i / 60)); return { t: Date.UTC(2026, 0, 1) + i * H - 9e5, o: c, h: c, l: c, c, v: 0.0001 * Math.exp(-i / 700) }; }), end = (i) => C[i].t + 9e5, game = { config: { ...DEFAULTS, mode: "auto", symbol: "POLISATLAS", running: true, atlas: 1e5, polis: 0, cash: true }, coins: ["POLISATLAS"], now: end(900) - 1 };
  let a = game; for (let i = 900; i < 1400; i += 1) a = plain(pour(a, C.slice(0, i + 1), end(i) + 5000).saved); const b = plain(pour(game, C.slice(0, 1400), end(1399) + 5000)).saved; assert.deepEqual(a.couple, b.couple); assert.ok(a.couple.swaps > 5, "it has not moved: " + a.couple.swaps); assert.equal(a.couple.usd, 0); assert.ok(a.couple.deals.every((d) => d.kind === "buy" || d.kind === "sell")); assert.equal(pour(a, C.slice(0, 1400), end(1399) + 9e6).lived, 0);
  const all = shiftAll({ ...start(), config: { ...start().config, running: false }, flowOn: true, flow: game }, () => null, () => C.slice(0, 1000), end(999) + 1); assert.equal(all.lived, 100); assert.equal(all.saved.flowOn, true); assert.equal(all.saved.config.running, false);
});
