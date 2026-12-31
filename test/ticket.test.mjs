import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs"; import vm from "node:vm";
const w = { module: { exports: {} } }; vm.runInNewContext(readFileSync(new URL("../ui/ticket.js", import.meta.url), "utf8"), w); const T = w.module.exports, read = (t, p) => JSON.parse(JSON.stringify(T.read(t, p)));
test("a deal is understood from the owner's own words", () => {
  const a = read("Шорт рипл, стоп 0,798616, цели 0,7533 0,744977 0,7339, ступеньки 0,77 0,7745 0,777, плечо 10", 0.7636); assert.deepEqual([a.side, a.coin, a.stop, a.goals, a.adds, a.lever, a.miss, a.bad, a.odd], [-1, "XRP", 0.798616, [0.7533, 0.744977, 0.7339], [0.77, 0.7745, 0.777], 10, [], [], []]);
  const b = read("Шорт XRP. Стоп туда 0,7986, снимаем на 0,7533, потом 0,7449, лесенкой 0,77, 0,7745. x10, риск 25%", 0.7636); assert.deepEqual([b.stop, b.goals, b.adds, b.lever, b.risk, b.bad], [0.7986, [0.7533, 0.7449], [0.77, 0.7745], 10, 0.25, []]);
  assert.deepEqual([read("шорт стоп 7986 цель 7533", 0.7636).stop, read("шорт стоп 7986 цель 7533", 0.7636).goals], [0.7986, [0.7533]]); assert.equal(read("лонг эфир стоп 2900 цели 3200 3400", 3050).coin, "ETH");
});
test("what is missing or stands on the wrong side is said and not made up", () => {
  const a = read("шорт рипл", 0.76); assert.deepEqual(a.miss, ["стоп", "цели"]); assert.equal(a.stop, null); const b = read("лонг стоп 0,80 цель 0,70 ступеньки 0,79", 0.76); assert.equal(b.bad.length, 3); assert.deepEqual(b.goals, []); assert.deepEqual(read("стоп 0,8 цель 0,7", 0.76).miss, ["шорт или лонг"]); assert.deepEqual(read("шорт и лонг стоп 0,8", 0.76).side, 0);
  const p = T.patch(read("шорт стоп 0,8 цели 0,7 0,72 ступеньки 0,77 плечо 5", 0.76), "XRPUSDT", 7); assert.deepEqual(JSON.parse(JSON.stringify(p.lines)), { XRPUSDT: { up: -1, stop: 0.8, goals: [0.72, 0.7], adds: [0.77], once: true, t: 7, since: null } }); assert.equal(p.outof, 2); assert.equal(p.maxLoss, undefined, "the limit of loss stays his own");
});
