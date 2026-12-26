import { test } from "node:test";
import assert from "node:assert/strict";
import { Purse } from "../core/purse.mjs";

const rules = { tick: 0.0001, qtyStep: 0.1, minWorth: 5 }; let clock = 1e12;
const bars = Array.from({ length: 80 }, (_, i) => { const o = 1 + 0.004 * Math.sin(i / 9), c = 1 + 0.004 * Math.sin((i + 1) / 9); return { t: i, o, c, h: Math.max(o, c) + 0.001, l: Math.min(o, c) - 0.001, v: 100 }; });
const days = (way) => Array.from({ length: 201 }, (_, i) => ({ t: i, c: way === "up" ? 1 + i / 1000 : 2 - i / 1000 }));
const feed = (e, price, way = "up") => e.tick({ book: { b: [[price - 0.0001, 1e9]], a: [[price + 0.0001, 1e9]] }, trades: [], candles: bars, rules, way: days(way), stamp: 1 }, (clock += 1500));
const desk = (config = {}) => { const p = new Purse({ coins: ["AUSDT"], config: { funds: 100, symbol: "AUSDT", mode: "contra", ...config } }), e = p.engines.get("AUSDT"); feed(e, 1); return { p, e, b: e.broker }; };
const mine = (b) => b.orders.filter((o) => o.hand);

test("by hand with the bot standing: the order stays, fills, and the bot neither closes nor adds", () => {
  const { e, b } = desk(); e.hand("Buy", 0.99, 0.25); feed(e, 1); assert.equal(mine(b).length, 1); assert.ok(Math.abs(mine(b)[0].qty * 0.99 - 25) < 0.2);
  feed(e, 0.9895); assert.ok(b.qty > 0); assert.equal(b.tag, "hand"); feed(e, 1.05); feed(e, 0.97); assert.equal(b.orders.length, 0); assert.ok(b.qty > 0);
  e.configure({ running: true, mode: "down", turn: "close" }); feed(e, 1); feed(e, 1); assert.ok(b.qty > 0, "the switch has closed what the owner holds");
  e.configure({ own: true, goal: 3, stop: 6 }); feed(e, 1); assert.deepEqual(b.orders.map((o) => o.role).sort(), ["SL", "TP"]);
});
test("against a position a click only closes: never more than is held, never over to the other side", () => {
  const { e, b } = desk(); e.hand("Buy", 0.99, 0.5); feed(e, 0.9895); const held = b.qty;
  e.hand("Sell", 1.01, 0.25); assert.ok(mine(b)[0].reduce && mine(b)[0].qty < held); e.hand("Sell", 1.02, 1); assert.ok(Math.abs(mine(b).reduce((x, o) => x + o.qty, 0) - held) < 1e-6); assert.throws(() => e.hand("Sell", 1.03, 0.1), /уже стоят/);
  feed(e, 1.03); assert.equal(b.qty, 0); assert.equal(b.orders.length, 0); assert.ok(b.cash > 0);
});
test("the money of the coin times the leverage is the limit", () => {
  const { e, b } = desk({ lever: 2 }); e.hand("Buy", 0.99, 0.5); e.hand("Buy", 0.98, 1); assert.ok(mine(b).reduce((x, o) => x + o.qty * o.price, 0) <= 200); assert.throws(() => e.hand("Buy", 0.97, 0.1), /уже в деле/);
  const poor = desk({ funds: 5 }); poor.e.broker.cash = -1; assert.throws(() => poor.e.hand("Buy", 0.99, 1), /меньше наименьшего/);
});
test("a wrong click does nothing", () => {
  const { e, b } = desk(); for (const x of [["Buy", 1.01, 0.5], ["Sell", 0.99, 0.5], ["Buy", 0.5, 0.5], ["Buy", NaN, 0.5], ["Buy", 0.99, 2], ["Buy", 0.99, NaN], ["Hold", 0.99, 0.5]]) assert.throws(() => e.hand(...x)); assert.equal(b.orders.length, 0);
});
test("the bot steps aside while an order by hand waits, and comes back when it is taken off", () => {
  const { p, e, b } = desk({ mode: "auto" }); e.hand("Buy", 0.95, 0.5); p.set({ running: true }); feed(e, 1); feed(e, 1); assert.equal(b.qty, 0); assert.equal(mine(b).length, 1);
  e.unhand(mine(b)[0].id); assert.equal(b.orders.length, 0); feed(e, 1); feed(e, 1); assert.ok(b.qty > 0); assert.equal(b.tag, "auto");
});
test("added by hand to the bot's position: it stays the bot's, with its stop", () => {
  const { p, e, b } = desk({ mode: "auto", lever: 2 }); p.set({ running: true }); feed(e, 1); feed(e, 1); assert.equal(b.tag, "auto"); const was = b.qty; b.funds = 200;
  e.hand("Buy", 0.999, 0.25); feed(e, 0.9985); assert.ok(b.qty > was); assert.equal(b.tag, "auto"); feed(e, 0.9985); assert.ok(b.orders.some((o) => o.role === "SL" && Math.abs(o.qty - b.qty) < 1e-9));
});
test("pause and the stop button take the orders by hand off; the disk keeps them", () => {
  const { p, e, b } = desk(); p.set({ running: true }); e.hand("Buy", 0.95, 0.5); const again = new Purse(JSON.parse(JSON.stringify(p.save()))); assert.equal(mine(again.engines.get("AUSDT").broker).length, 1);
  p.set({ running: false }); assert.equal(mine(b).length, 0); e.hand("Buy", 0.95, 0.5); p.flat("Стоп-кран"); assert.equal(b.orders.length, 0);
});
