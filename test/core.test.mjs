import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { cmo, regime, rsi, second, swings, touches } from "../core/indicators.mjs";
import { IcebergWatch, WallWatch, ladder, roundTo, stands, walls } from "../core/density.mjs";
import { PaperBroker } from "../core/paper.mjs";
import { DEFAULTS, Engine, cleanConfig, mayGather, plan } from "../core/engine.mjs";
import { candidates, rhythm } from "../core/scan.mjs";
import { Bybit } from "../core/bybit.mjs";

const wave = (n, f, v = () => 100) => Array.from({ length: n }, (_, i) => { const c = f(i), o = f(i - 1); return { t: i * 9e5, o, c, h: Math.max(o, c) + 0.02, l: Math.min(o, c) - 0.02, v: v(i) }; });
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, a + " is not " + b);

test("the owner's ladder: 80 is 8, 12, 16, 20 and 24 stay; a dear first order makes it shorter", () => {
  assert.deepEqual(ladder(80), [8, 12, 16, 20]);
  assert.equal(80 - ladder(80).reduce((a, x) => a + x), 24);
  assert.deepEqual(ladder(80, { min: 11 }), [11, 16.5, 22]);
  for (const min of [1, 5, 9, 11, 20, 40, 56]) assert.ok(ladder(80, { min }).reduce((a, x) => a + x, 0) <= 56);
  assert.deepEqual(ladder(80, { min: 60 }), []);
  assert.deepEqual(ladder(150, { kind: "double", min: 10 }), [10, 20, 40, 80]);
  assert.deepEqual(ladder(100, { kind: "double", min: 10 }), [10, 20, 40]);
  assert.deepEqual(ladder(130, { kind: "double", min: 10 }), [10, 20, 40, 60]);
});
test("walls stand out many times, orders go before them, negative steps behind", () => {
  const bids = Array.from({ length: 100 }, (_, i) => [roundTo(1 - i * 0.001, 0.001), i === 10 || i === 11 || i === 40 ? 5000 : 10]);
  const w = walls(bids, { factor: 100 });
  assert.deepEqual(w.map((x) => x.price), [0.99, 0.989, 0.96]); assert.equal(w[0].times, 500);
  assert.deepEqual(stands(w, 1, { tick: 0.001, before: 2 }).map((s) => s.price), [0.992, 0.962]);
  assert.deepEqual(stands(w, 1, { tick: 0.001, before: -1 }).map((s) => s.price), [0.989, 0.959]);
  assert.deepEqual(stands([{ price: 1.1 }], -1, { tick: 0.001, before: 2 }).map((s) => s.price), [1.098]);
  assert.deepEqual(walls(bids, { factor: 100, from: 0.98 }).length, 2);
});
test("a wall that blinks is not trusted", () => {
  const w = new WallWatch(8000), x = [{ price: 1, size: 9 }];
  assert.equal(w.proven(w.update("b", x, 0)).length, 0); assert.equal(w.proven(w.update("b", x, 9000)).length, 1);
  w.update("b", [], 10000); assert.equal(w.proven(w.update("b", x, 11000)).length, 0);
});
test("an iceberg is found by what it has eaten, not by what it shows", () => {
  const w = new IcebergWatch({ worth: 100 }), book = { b: [[1, 50]], a: [[1.01, 50]] };
  w.update(book, [{ id: "old", price: 1, size: 9999, side: "Sell", time: 1 }], 10);
  const hit = (n, side, price) => ({ id: side + n, price, size: 60, side, time: 10 + n });
  assert.equal(w.update(book, [hit(1, "Sell", 1)], 20).b.length, 0);
  const got = w.update(book, [hit(1, "Sell", 1), hit(2, "Sell", 1), hit(3, "Sell", 1)], 30);
  assert.equal(got.b.length, 1); assert.equal(got.b[0].size, 180); assert.equal(got.a.length, 0);
  assert.equal(w.update({ b: [[0.99, 5]], a: book.a }, [], 40).b.length, 0, "a broken iceberg still counts");
});
test("indicators", () => {
  assert.equal(cmo([1, 2, 3, 4], 3), 100); assert.equal(cmo([4, 3, 2, 1], 3), -100); assert.equal(cmo([1, 1, 1, 1], 3), 0); near(cmo([1, 3, 2, 4], 3), 60); assert.equal(cmo([1], 3), null);
  assert.equal(rsi(Array.from({ length: 20 }, (_, i) => i)), 100); assert.equal(rsi(Array.from({ length: 20 }, () => 5)), 50);
  assert.equal(regime(wave(80, (i) => 10 + i * 0.1)).kind, "up"); assert.equal(regime(wave(80, (i) => 20 - i * 0.1)).kind, "down"); assert.equal(regime(wave(80, (i) => 10 + Math.sin(i / 3))).kind, "range");
  const p = swings(wave(100, (i) => 10 + Math.sin(i / 5)), 1); assert.ok(p.length >= 4); p.slice(1).forEach((x, i) => assert.notEqual(x.high, p[i].high));
});
test("the second bottom: not lower than the first, with less strength in the fall", () => {
  const path = (deep) => (i) => i < 40 ? 20 - i * 0.2 : i < 55 ? 12 + (i - 40) * 0.2 : i < 75 ? 15 - (i - 55) * (3 - deep) / 20 : 12 + deep + (i - 75) * 0.2;
  assert.equal(second(wave(85, path(0.15)), 1), true); assert.equal(second(wave(85, path(-1)), 1), false);
  const top = touches(wave(120, (i) => 10 + Math.sin(i / 5)), true); assert.ok(top.touches >= 3); near(top.price, 11, 0.05);
});

const calm = { ma: 1.05, cmo: -60, rsi: 28, atr: 0.01, regime: { kind: "range", straight: 0.1, lean: 0 }, bottom: false, top: false, ceiling: null, floor: null };
const m = { price: 1, tick: 0.0001, qtyStep: 0.1, minWorth: 5, bids: [0.995, 0.99, 0.985, 0.98].map((price) => ({ price, size: 1e6 })), asks: [1.005, 1.01, 1.015, 1.02].map((price) => ({ price, size: 1e6 })) };
const flat = { qty: 0, avg: 0, tag: null }, only = (x) => ({ ...DEFAULTS, long: false, range: false, ...x });
test("long gathers below the average, short in an overheated market, a straight fall waits for the second bottom", () => {
  const long = only({ long: true }), up = { ...calm, regime: { kind: "up", straight: 0.5, lean: 1 } }, down = { ...calm, regime: { kind: "down", straight: 0.6, lean: -1 } };
  assert.equal(mayGather(up, 1, 1, long), true); assert.equal(mayGather(up, 1.1, 1, long), false); assert.equal(mayGather({ ...up, cmo: 0, rsi: 50 }, 1, 1, long), false);
  assert.equal(mayGather(down, 1, 1, long), false); assert.equal(mayGather({ ...down, bottom: true }, 1, 1, long), true);
  assert.equal(mayGather({ ...down, cmo: 70, rsi: 80 }, 1.1, -1, only({ short: true })), true); assert.equal(mayGather(up, 1, 1, only({ short: true })), false);
});
test("a range stands on both sides and puts less where it leans to break", () => {
  const p = plan(DEFAULTS, calm, flat, m), worth = (list, side) => list.filter((o) => o.side === side).reduce((a, o) => a + o.qty * o.price, 0);
  assert.equal(p.filter((o) => o.side === "Buy").length, 4); assert.equal(p.filter((o) => o.side === "Sell").length, 4); near(worth(p, "Buy"), 56, 0.6); assert.equal(p[0].price, 0.9952);
  const q = plan(DEFAULTS, { ...calm, regime: { ...calm.regime, lean: -0.8 } }, flat, m); assert.ok(worth(q, "Buy") < worth(q, "Sell") * 0.6);
  assert.equal(plan({ ...DEFAULTS, min: 0.989, max: 1.006 }, calm, flat, m).length, 3);
});
test("a level broken gets the next, bigger order; the way out is before the wall and never under the costs", () => {
  const pos = { qty: 8.1, avg: 0.9952, tag: null }, p = plan(DEFAULTS, calm, pos, { ...m, price: 0.993 }), buys = p.filter((o) => o.side === "Buy");
  assert.deepEqual(buys.map((o) => o.role), ["L2", "L3", "L4"]); near(buys[0].qty * buys[0].price, 12, 0.2);
  const tp = p.find((o) => o.role === "TP"); assert.equal(tp.reduce, true); assert.equal(tp.qty, 8.1); assert.equal(tp.price, 1.0048);
  assert.ok(plan(DEFAULTS, { ...calm, ma: 0.9 }, pos, { ...m, asks: [] }).find((o) => o.role === "TP").price >= 0.9952 * 1.004);
  assert.ok(!p.some((o) => o.side === "Sell" && !o.reduce));
  assert.equal(plan({ ...DEFAULTS, order: "conditional" }, calm, flat, m)[0].type, "conditional");
});
test("the break at the fourth touch: outside the level, with a stop", () => {
  const c = only({ breakout: true }), s = { ...calm, ceiling: { price: 1.01, touches: 3 }, floor: { price: 0.99, touches: 2 } }, p = plan(c, s, flat, m);
  assert.equal(p.length, 1); assert.equal(p[0].side, "Buy"); assert.ok(p[0].price > 1.01 && p[0].above);
  const out = plan(c, s, { qty: 8, avg: 1.012, tag: "break" }, m); assert.deepEqual(out.map((o) => o.role), ["TP", "SL"]); assert.ok(out[1].price < 1.012 && !out[1].above && out[0].price > 1.012);
});
test("play money: strict fills, fees, average, reduce-only, turning over", () => {
  const b = new PaperBroker(100), book = (bid, ask) => ({ b: [[bid, 1000]], a: [[ask, 1000]] });
  b.place({ side: "Buy", price: 1, qty: 10 }); b.onMarket(book(1, 1.01), [{ price: 1 }], 1); assert.equal(b.qty, 0, "filled by a touch");
  b.onMarket(book(1, 1.01), [{ price: 0.999 }], 2); assert.equal(b.qty, 10); near(b.cash, -0.002);
  b.place({ side: "Buy", price: 0.9, qty: 10 }); b.onMarket(book(0.89, 0.9), [], 3); near(b.avg, 0.95);
  b.place({ side: "Sell", price: 1, qty: 50, reduce: true }); b.onMarket(book(1.05, 1.06), [], 4); assert.equal(b.qty, 0); near(b.equity(), 100 + 1 - 0.002 - 0.0018 - 0.004);
  b.place({ side: "Sell", type: "market", qty: 1500 }); b.onMarket({ b: [[1, 1000], [0.9, 1000]], a: [[1.01, 1]] }, [], 5); assert.equal(b.qty, -1500); near(b.avg, (1000 + 450) / 1500);
  const c = new PaperBroker(100); c.place({ side: "Sell", type: "conditional", above: false, price: 0.95, qty: 5 }); c.onMarket(book(1, 1.01), [], 1); assert.equal(c.orders.length, 1); c.onMarket(book(0.94, 0.95), [], 2); assert.equal(c.qty, -5);
});
const bookOf = (p) => ({ b: Array.from({ length: 200 }, (_, i) => [roundTo(p - 0.0001 * (i + 1), 0.0001), (i + 1) % 50 ? 10 : 5000]), a: Array.from({ length: 200 }, (_, i) => [roundTo(p + 0.0001 * (i + 1), 0.0001), (i + 1) % 50 ? 10 : 5000]) });
const rules = { tick: 0.0001, qtyStep: 0.1, minWorth: 5 }, side = wave(200, (i) => 1 + 0.01 * Math.sin(i / 3)).map((k) => ({ ...k, h: Math.max(k.o, k.c) + 0.0005, l: Math.min(k.o, k.c) - 0.0005 }));
const run = (patch) => { const e = new Engine(new PaperBroker(80), { running: true, ...patch }); let t = 1000; const step = (p, ms = 1500) => { t += ms; e.tick({ book: bookOf(p), trades: [{ id: String(t), price: p, size: 1, side: "Sell", time: t }], candles: side, rules }, t); }; return { e, step }; };
test("the engine waits for proven walls, then stands, keeps its place, and gathers on the way down", () => {
  const { e, step } = run(); step(1); assert.equal(e.broker.orders.length, 0); step(1, 9000);
  const ids = () => e.broker.orders.map((o) => o.id).join(); const first = ids(); assert.ok(e.broker.orders.length >= 6); step(1); assert.equal(ids(), first, "orders are moved without need");
  const level = Math.max(...e.broker.orders.filter((o) => o.side === "Buy").map((o) => o.price)); step(level - 0.0002); assert.ok(e.broker.qty > 0); assert.ok(e.broker.orders.some((o) => o.role === "TP" && o.reduce)); assert.ok(!e.broker.orders.some((o) => o.side === "Sell" && !o.reduce));
  assert.throws(() => e.configure({ symbol: "BTCUSDT" }), /закрой/);
});
test("levers, another kind of orders, pause and the emergency brake", () => {
  const { e, step } = run(); step(1); step(1, 9000);
  const buys = () => e.broker.orders.filter((o) => o.side === "Buy"), n = buys().length, high = Math.max(...buys().map((o) => o.price));
  e.lever("Buy", false); assert.equal(buys().length, n - 1); assert.ok(Math.max(...buys().map((o) => o.price)) < high); step(1); assert.equal(buys().length, n - 1, "the bot puts back what the owner took off");
  e.lever("Buy", true); step(1); assert.equal(buys().length, 0); assert.ok(e.broker.orders.length > 0); step(1, 61000); assert.equal(buys().length, n);
  e.configure({ order: "conditional" }); assert.equal(e.broker.orders.length, 0); step(1); assert.ok(e.broker.orders.length && e.broker.orders.every((o) => o.type === "conditional"));
  e.configure({ running: false }); assert.equal(e.broker.orders.length, 0); step(1); assert.equal(e.broker.orders.length, 0);
  const x = run(); x.step(1); x.step(1, 9000); x.step(0.98); assert.ok(x.e.broker.qty > 0); x.e.flat("Стоп-кран"); x.step(0.98); assert.equal(x.e.broker.qty, 0); assert.equal(x.e.c.running, false); x.step(0.98); assert.equal(x.e.broker.orders.length, 0);
});
test("the loss limit closes everything and stays closed", () => {
  const { e, step } = run({ maxLoss: 0.05 }); step(1); step(1, 9000); step(0.98); step(0.9); step(0.9); step(0.9);
  assert.equal(e.broker.qty, 0); assert.equal(e.c.running, false); assert.match(e.halted, /предел убытка 5%/);
});
test("settings are cleaned", () => {
  const c = cleanConfig(DEFAULTS, { funds: 1e12, order: "x", symbol: "../../x", running: "yes", before: -3, evil: 1, factor: "abc" });
  assert.equal(c.funds, 1e6); assert.equal(c.order, "limit"); assert.equal(c.symbol, "XRPUSDT"); assert.equal(c.running, false); assert.equal(c.before, -3); assert.equal(c.factor, 15); assert.equal("evil" in c, false);
  assert.throws(() => cleanConfig(DEFAULTS, { min: 2, max: 1 }));
});
test("the coin that jumps evenly and often comes before the one that ran away", () => {
  const even = rhythm(wave(672, (i) => 10 + Math.sin(i / 5) * 0.4)), away = rhythm(wave(672, (i) => 10 + i * 0.01 + Math.sin(i / 5) * 0.4)); assert.ok(even.score > 0); assert.ok(!away || even.score > away.score * 2);
  const t = (symbol, turnover, bid = 1, ask = 1.0001) => ({ symbol, turnover, bid, ask, change: 0 });
  assert.deepEqual(candidates([t("AUSDT", 9e6), t("BTCUPUSDT", 9e6), t("BUSDT", 1e3), t("CUSDC", 9e9), t("DUSDT", 9e7), t("EUSDT", 9e7, 1, 1.1)]).map((x) => x.symbol), ["DUSDT", "AUSDT"]);
});
test("Bybit: the three kinds of orders and the signature, without the network", async () => {
  const sent = [], api = new Bybit({ net: "testnet", key: "K", secret: "S", now: () => 1700000000000, fetch: async (url, o) => { sent.push([url, o]); return { ok: true, json: async () => ({ retCode: 0, result: { orderId: "1" } }) }; } });
  await api.place("XRPUSDT", { side: "Buy", type: "limit", price: 0.5, qty: 20 }, "L1");
  const [url, o] = sent[0]; assert.equal(url, "https://api-testnet.bybit.com/v5/order/create");
  assert.equal(o.headers["X-BAPI-SIGN"], createHmac("sha256", "S").update("1700000000000K5000" + o.body).digest("hex")); assert.ok(!o.body.includes('"S"'));
  assert.equal(JSON.parse(o.body).timeInForce, "PostOnly"); const q = Bybit.order("XRPUSDT", { side: "Sell", type: "conditional", above: false, price: 0.4, qty: 1, reduce: true }, "x"); assert.equal(q.triggerDirection, 2); assert.equal(q.reduceOnly, true);
  assert.equal(Bybit.order("XRPUSDT", { side: "Buy", type: "market", qty: 1 }).orderType, "Market");
  await assert.rejects(new Bybit().place("XRPUSDT", { side: "Buy", type: "market", qty: 1 }), /Нет ключа/); await assert.rejects(Bybit.open({ ok: true, json: async () => ({ retCode: 10001, retMsg: "bad" }) }), /10001/);
});
