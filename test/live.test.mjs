import { test } from "node:test";
import assert from "node:assert/strict";
import { Bybit } from "../core/bybit.mjs";
import { Account, LiveBroker, Real, recognise } from "../core/live.mjs";
import { DEFAULTS, plan } from "../core/engine.mjs"; import { Purse } from "../core/purse.mjs";
import { Exchange } from "./exchange.mjs";

const KEY = { net: "live", key: "REALKEY000001", secret: "REALSECRET0000000001" };
function world(x, saved, config = {}) {
  const f = { fetch: x.fetch }, log = [], disk = {}; const w = new Real(new Bybit({ net: "live", ...f }), new Account(KEY, f), saved || { coins: ["XRPUSDT"], config: { funds: 20, mode: "auto", symbol: "XRPUSDT", tf: 240, ...config } }, (e) => log.push(e), () => { disk.state = JSON.parse(JSON.stringify(w.state())); });
  return Object.assign(w, { lines: log, disk, go: async (n = 1) => { for (let i = 0; i < n; i += 1) await w.round(); }, on: () => w.purse.set({ running: true }), xrp: () => w.purse.engines.get("XRPUSDT") });
}
const creates = (x) => x.sent.filter(([p]) => p === "order/create").map(([, b]) => b), size = (x) => x.signed("XRPUSDT").size;

test("until START nothing is sent; after it one order goes, with its stop, worth no more than the money", async () => {
  const x = new Exchange(), w = world(x); await w.go(3); assert.equal(x.sent.length, 0);
  w.on(); await w.go(6); const c = creates(x); assert.equal(c.filter((o) => !o.reduceOnly).length, 1); assert.equal(c[0].orderType, "Market"); assert.equal(c[0].stopLoss, "0.5"); assert.ok(size(x) > 0 && size(x) * x.price <= 20.4, size(x));
  assert.ok(Math.abs(w.purse.equity() - x.cash) < 0.01, w.purse.equity() + " and " + x.cash); assert.equal(w.xrp().broker.qty, size(x)); assert.ok(x.signed("XRPUSDT").stop > 0);
  assert.ok(x.open().some((o) => o.reduceOnly && o.triggerPrice), "the bot's own stop stands at the exchange too");
});
test("a lost answer never makes a second order", async () => {
  const x = new Exchange(), w = world(x); await w.go(); w.on(); x.lose = 3; await w.go(8); assert.equal(x.fills.length, 1); assert.equal(new Set(creates(x).filter((o) => !o.reduceOnly).map((o) => o.orderLinkId)).size, 1); assert.equal(w.xrp().broker.qty, size(x));
});
test("late fills do not open twice and are counted once", async () => {
  for (const lag of [0, 4]) { const x = new Exchange(), w = world(x); x.late = 6; x.lag = lag; await w.go(); w.on(); await w.go(12); assert.equal(x.fills.length, 1); assert.equal(w.xrp().broker.fills.length, 1); assert.ok(Math.abs(w.purse.equity() - x.cash) < 0.01); assert.equal(w.xrp().halted, null); assert.equal(w.xrp().broker.qty, size(x)); }
});
test("the power goes off: the exchange cuts the loss alone, and the bot learns it when it is back", async () => {
  const x = new Exchange(), w = world(x); await w.go(); w.on(); await w.go(4); const held = size(x), left = w.disk.state; assert.ok(held > 0);
  x.move(0.4); assert.equal(size(x), 0);
  const back = world(x, left); await back.go(3); assert.equal(back.purse.c.running, false, "it does not start by itself"); const b = back.purse.engines.get("XRPUSDT").broker; assert.equal(b.qty, 0); assert.ok(back.purse.closed < 20 - held * 0.3); assert.ok(Math.abs(back.purse.equity() - x.cash) < 0.05); assert.equal(creates(x).filter((o) => !o.reduceOnly).length, 1);
});
test("the emergency stop closes everything and takes the orders off", async () => {
  const x = new Exchange(), w = world(x); await w.go(); w.on(); await w.go(4); assert.ok(size(x) > 0); w.purse.flat("Стоп-кран"); await w.go(4); assert.equal(size(x), 0); assert.equal(x.open().length, 0); const n = x.sent.length; await w.go(3); assert.equal(x.sent.length, n);
});
test("a position that is not the bot's is left alone", async () => {
  const x = new Exchange(); x.hit({ symbol: "XRPUSDT", side: "Buy", qty: 50 }, 1); x.fills.length = 0; const w = world(x); w.on(); await w.go(4); assert.equal(size(x), 50); assert.deepEqual(creates(x), []); assert.match(w.xrp().halted, /не от бота/);
  const y = new Exchange(), v = world(y); await v.go(); v.on(); await v.go(4); const own = size(y); y.hit({ symbol: "XRPUSDT", side: "Buy", qty: 30 }, 1); await v.go(4); assert.match(v.xrp().halted, /чужая/); assert.ok(size(y) >= own + 30);
});
test("closed by hand in the exchange's own app: the bot agrees and goes on", async () => {
  const x = new Exchange(), w = world(x); await w.go(); w.on(); await w.go(4); w.purse.set({ running: false }); x.hit({ symbol: "XRPUSDT", side: "Sell", qty: size(x), reduceOnly: true }, 1.01); await w.go(3); assert.equal(w.xrp().broker.qty, 0); assert.equal(w.xrp().broker.fills.at(-1).role, "рукой"); assert.equal(w.xrp().halted, null); assert.equal(x.open().length, 0);
});
test("refused orders are not hammered, and the reason is said in words", async () => {
  const x = new Exchange(), w = world(x); await w.go(); w.on(); x.refuse["order/create"] = 110007; await w.go(6); assert.equal(creates(x).length, 1); assert.match(w.error || w.lines.map((l) => l.why).join(), /не хватает|no/); assert.equal(size(x), 0);
});
test("the ladder: levels stand as maker orders, all together within the money, and pause takes them off", async () => {
  const x = new Exchange(), w = world(x, null, { mode: "range", levels: "chart" }); await w.go(); const e = w.xrp(); w.on();
  // Levels by hand: what stands is what matters here.
  e.decide = () => { const want = [0.99, 0.98, 0.97].map((price, i) => ({ role: "L" + (i + 1), side: "Buy", type: "limit", price, qty: 9, tag: "range" })); if (e.c.running) for (const o of want) { if (!e.broker.orders.some((q) => q.role === o.role)) e.broker.place({ ...o, at: 0 }); } else e.broker.cancel((o) => !o.reduce); };
  await w.go(3); const open = x.open(); assert.equal(open.length, 2, "the third is beyond 20 USDT"); assert.ok(open.every((o) => o.timeInForce === "PostOnly" && o.stopLoss));
  w.purse.set({ running: false }); await w.go(2); assert.equal(x.open().length, 0);
});
test("a round given up by the watchdog sends nothing any more; leaving takes the openers off and keeps the stops", async () => {
  const x = new Exchange(), w = world(x); await w.go(); w.on(); const p = w.round(); w.turn += 1; await p; assert.equal(creates(x).length, 0); await w.go(4); assert.ok(size(x) > 0); await w.leave(); assert.ok(size(x) > 0 && x.signed("XRPUSDT").stop > 0); assert.ok(x.open().every((o) => o.reduceOnly));
});
test("the key tells by itself where it is from; one that can withdraw is refused; START looks at the account", async () => {
  const go = (x) => recognise(KEY, { fetch: x.fetch }); assert.equal((await go(new Exchange())).net, "live"); const d = await go(new Exchange({ net: "demo" })); assert.equal(d.net, "demo"); assert.equal(d.balance.equity, 20);
  const ro = await go(new Exchange({ net: "demo", rights: { readOnly: 1, permissions: { ContractTrade: ["Order"] } } })); assert.equal(ro.rights.trade, false);
  const only = new Account({ ...KEY, net: "demo" }, { fetch: new Exchange().fetch }); await assert.rejects(only.api.balance(), (e) => e.code === 10003);
  await assert.rejects(go(new Exchange({ rights: { readOnly: 0, permissions: { Wallet: ["Withdraw"] } } })), /выводить/); await assert.rejects(go(new Exchange({ key: "OTHER0000001" })), /не знает/);
  const x = new Exchange({ equity: 7 }), w = world(x); assert.throws(() => w.start(), /не ответила/); await w.go(); w.start(); w.balance.equity = 3; assert.throws(() => w.start(), /На счёте 3.00/); w.balance.equity = 20; w.start(); w.rights = { trade: false }; assert.throws(() => w.start(), /только для чтения/);
});
test("the smallest rung is never smaller than the exchange takes", () => {
  const s = { ma: 1, cmo: 0, rsi: 50, atr: 0.02, regime: { kind: "range", lean: 0 }, levels: [], bottom: false, top: false }, bids = [0.8007, 0.79, 0.77].map((price) => ({ price, times: 50 }));
  for (const qtyStep of [0.1, 1]) { const out = plan({ ...DEFAULTS, funds: 20, mode: "range", grid: true }, "range", s, { qty: 0, avg: 0 }, { price: 0.805, tick: 0.0001, qtyStep, minWorth: 5, bids, asks: [] }); assert.ok(out.length); for (const o of out) assert.ok(o.qty * o.price >= 5, o.qty * o.price); }
});

test("leverage at the exchange: more is bought, never above the owner's number, and the stop is nearer", async () => {
  const buy = async (lever) => { const x = new Exchange(), w = world(x, null, { lever }); await w.go(); w.on(); await w.go(6); return [x, w]; };
  const [one] = await buy(1), [x, w] = await buy(3); assert.ok(size(x) > size(one) * 2.5, size(x) + " against " + size(one)); assert.ok(size(x) * x.price <= 60 * 1.02);
  const far = (y) => 1 - y.signed("XRPUSDT").stop / y.signed("XRPUSDT").avg; assert.ok(far(x) < far(one) && far(x) * size(x) <= 20 * 0.5 * 1.05, "a stop may cost half of the money: " + far(x) * size(x));
  const set = x.sent.find(([p]) => p === "position/set-leverage")[1]; assert.equal(set.buyLeverage, "8"); assert.ok(Math.abs(w.purse.equity() - x.cash) < 0.01);
});
test("a figure keeps its own stop and goal at the exchange, after a restart too", () => {
  const b = new LiveBroker(20), o = b.place({ role: "F-", side: "Sell", type: "market", qty: 9, tag: "figure", aim: { t: 1, stop: 1.1, goal: 0.8, until: 9 } }); b.lastLink = o.link; b.drop(o); b.see({ side: "Sell", size: 9, avg: 1 });
  assert.equal(b.tag, "figure"); assert.equal(b.aim.goal, 0.8); const again = new LiveBroker(20, JSON.parse(JSON.stringify(b.save()))); again.see({ side: "Sell", size: 9, avg: 1 }); assert.equal(again.aim.stop, 1.1); again.see(null); assert.equal(again.aim, null);
});
test("the sum of the bot is the money that really lies at the exchange, not a number left from play", async () => {
  const x = new Exchange({ equity: 12.978 }), w = world(x); assert.equal(w.purse.c.funds, 20); await w.go(); assert.equal(w.purse.c.funds, 12.97); assert.equal(w.purse.equity(), 12.97); assert.equal(x.sent.length, 0, "looking sends nothing"); assert.equal(w.purse.c.running, false);
  const pick = (funds) => { w.chosen({ funds }); w.purse.set({ funds }); }; pick(8); await w.go(2); assert.equal(w.purse.c.funds, 8, "a smaller sum is the owner's own"); assert.equal(world(x, w.state()).follow, false); pick(50); await w.go(); assert.equal(w.purse.c.funds, 12.97, "more than there is there is not");
  w.start(); w.on(); await w.go(6); assert.ok(size(x) > 0 && size(x) * x.price <= 12.97 * 1.02); const funds = w.purse.c.funds; w.purse.set({ running: false }); x.hit({ symbol: "XRPUSDT", side: "Sell", qty: size(x), reduceOnly: true }, 1.05); await w.go(4); assert.equal(w.purse.c.funds, funds, "after a deal the start stays the start"); assert.ok(Math.abs(w.purse.equity() - x.cash) < 0.02, w.purse.equity() + " and " + x.cash);
});
test("the greatest leverage is what the exchange allows for the coins, not a number of ours", async () => {
  const x = new Exchange(), w = world(x); assert.equal(w.purse.c.most, 10); await w.go(2); const top = w.data.get("XRPUSDT").rules.lever; assert.equal(w.purse.c.most, top); w.purse.set({ lever: 1000 }); assert.equal(w.purse.c.lever, Math.min(150, top)); w.data.get("XRPUSDT").rules.lever = 5; await w.go(2); assert.equal(w.purse.c.lever, 5, "a coin that takes less brings it down"); assert.equal(x.sent.length, 0);
  assert.equal(world(new Exchange(), w.state()).purse.c.lever, 5); assert.equal(new Purse({ config: { lever: 50 } }).c.lever, 10, "play money stays at ten");
});
test("the owner's steps: the first part at once, the others wait as limit orders at his prices; PAUSE takes them off, START brings back only what is not taken", async () => {
  const x = new Exchange({ equity: 100 }), up = (await (async () => { const w = world(x); await w.go(2); return w.xrp().auto.mode; })()) === "down" ? -1 : 1, at = (k) => Number((1 + up * k).toFixed(4)), w = world(x, null, { rule: true, lever: 2, maxLoss: 0.5, outof: 3, lines: { XRPUSDT: { up, stop: at(-0.1), goals: [at(0.05), at(0.08), at(0.12)], adds: [at(-0.03), at(-0.01), at(-0.02), at(-0.2), at(0.02)], t: Date.now(), since: null } } });
  await w.go(2); assert.deepEqual(w.purse.c.lines.XRPUSDT.adds.length, 5); w.on(); await w.go(8); const steps = () => x.open().filter((o) => !o.reduceOnly).map((o) => Number(o.price)).sort((a, b) => (b - a) * up), one = Math.abs(size(x)); assert.deepEqual(steps(), [at(-0.01), at(-0.02), at(-0.03)], "the nearest first; none behind the stop or on the side of the goals"); assert.ok(x.open().filter((o) => !o.reduceOnly).every((o) => o.orderType === "Limit" && Math.abs(Number(o.qty) - one) < 0.11));
  x.move(at(-0.0105)); await w.go(4); assert.ok(Math.abs(Math.abs(size(x)) - 2 * one) < 0.11, "the first step is taken"); assert.deepEqual(steps(), [at(-0.02), at(-0.03)]); assert.equal(Number(x.open().find((o) => o.reduceOnly && o.triggerPrice).triggerPrice), at(-0.1), "the stop stands where he put it");
  w.purse.set({ running: false }); await w.go(3); assert.deepEqual(steps(), []); assert.ok(x.open().some((o) => o.reduceOnly && o.triggerPrice) && x.open().some((o) => o.reduceOnly && !o.triggerPrice), "on PAUSE the stop and the goals stay"); w.on(); await w.go(4); assert.deepEqual(steps(), [at(-0.02), at(-0.03)]); assert.ok(Math.abs(Math.abs(size(x)) - 2 * one) < 0.11, "not bought a second time");
});
test("out by a limit order: it stands at our side, goes after the price, the stop stays till the end, and nothing new is opened", async () => {
  const x = new Exchange(), w = world(x); await w.go(); w.on(); await w.go(5); const held = size(x); assert.ok(held); w.purse.softly(); const real = Date.now; let shift = 0; Date.now = () => real() + shift; try {
    await w.go(3); const out = () => x.open().filter((o) => o.reduceOnly && !o.triggerPrice); assert.equal(out().length, 1); assert.equal(out()[0].orderType, "Limit"); assert.equal(Number(out()[0].qty), Math.abs(held)); assert.ok(x.open().some((o) => o.triggerPrice), "the stop is still there"); const first = Number(out()[0].price), up = Math.sign(held);
    x.move(1 - up * 0.004); shift += 9000; await w.go(4); assert.equal(out().length, 1); assert.ok((Number(out()[0].price) - first) * up < 0, "it goes after the price"); x.move(Number(out()[0].price) + up * 0.001); await w.go(4); assert.equal(size(x), 0); assert.equal(x.open().length, 0); assert.equal(w.purse.c.running, false); const n = x.sent.length; await w.go(3); assert.equal(x.sent.length, n);
  } finally { Date.now = real; } });
test("a goal the price has already left behind before the entry is passed over: nothing is sold at once and the steps stand", async () => {
  const x = new Exchange({ equity: 100 }), p = world(x); await p.go(2); const up = p.xrp().auto.mode === "down" ? -1 : 1, at = (k) => Number((1 + up * k).toFixed(4)), w = world(x, null, { rule: true, lever: 2, maxLoss: 0.5, outof: 3, lines: { XRPUSDT: { up, stop: at(-0.1), goals: [at(-0.004), at(0.08), at(0.12)], adds: [at(-0.02), at(-0.03)], t: Date.now(), since: null } } });
  await w.go(2); w.on(); await w.go(9); const outs = x.open().filter((o) => o.reduceOnly && !o.triggerPrice).map((o) => Number(o.price)); assert.ok(outs.length && outs.every((q) => (q - 1) * up > 0.05), outs.join()); assert.equal(x.open().filter((o) => !o.reduceOnly).length, 2); assert.equal(x.fills.length, 1);
});
test("x10 and a far stop: the reserve stop lies behind the owner's own, and the loss at it is what was allowed", async () => {
  const p0 = new Exchange({ equity: 100 }), p = world(p0); await p.go(2); const up = p.xrp().auto.mode === "down" ? -1 : 1, at = (k) => Number((1 + up * k).toFixed(4)), x = new Exchange({ equity: 100 }), w = world(x, null, { rule: true, lever: 10, maxLoss: 0.1, outof: 3, lines: { XRPUSDT: { up, stop: at(-0.05), goals: [at(0.05), at(0.08)], adds: [at(-0.01), at(-0.02), at(-0.03)], t: Date.now(), since: null } } });
  await w.go(2); w.purse.set({ lever: 10 }); w.on(); await w.go(9); assert.equal(x.open().filter((o) => !o.reduceOnly).length, 3, "three steps wait"); for (const k of [-0.0105, -0.0205, -0.0305]) { x.move(at(k)); await w.go(4); } const s = x.signed("XRPUSDT"); assert.equal(x.open().filter((o) => !o.reduceOnly).length, 0, "all is gathered"); assert.ok((at(-0.05) - s.stop) * up > 0, "the reserve " + s.stop + " is behind the stop " + at(-0.05));
  const before = x.cash; x.move(at(-0.0501)); await w.go(4); assert.equal(size(x), 0); const lost = 100 - x.cash; assert.ok(lost > 6 && lost < 10.2, "lost " + lost.toFixed(2) + " of ten allowed"); assert.ok(before);
});
test("a deal the owner has named goes in at once even against the days, is not twice as big as its stop allows, and nothing is opened after it", async () => {
  const p0 = new Exchange({ equity: 100 }), p = world(p0); await p.go(2); const up = p.xrp().auto.mode === "down" ? 1 : -1, at = (k) => Number((1 + up * k).toFixed(4)), x = new Exchange({ equity: 100 }), w = world(x, null, { rule: true, lever: 3, maxLoss: 0.2, outof: 2, longs: up > 0, shorts: up < 0, lines: { XRPUSDT: { up, stop: at(-0.05), goals: [at(0.04), at(0.06)], adds: [at(-0.01), at(-0.02)], once: true, t: Date.now(), since: null } } });
  await w.go(2); assert.equal(x.sent.length, 0); w.on(); await w.go(8); assert.ok(size(x) * up > 0, "against the trend of the days"); assert.equal(x.open().filter((o) => !o.reduceOnly).length, 2); x.move(at(-0.0105)); await w.go(4); x.move(at(-0.0205)); await w.go(4); x.move(at(-0.0501)); await w.go(4); assert.equal(size(x), 0); assert.ok(100 - x.cash < 20.5, "lost " + (100 - x.cash)); const n = x.sent.length, real = Date.now; Date.now = () => real() + 864e5; try { await w.go(6); } finally { Date.now = real; } assert.equal(size(x), 0); assert.equal(x.sent.slice(n).filter(([q, o]) => q === "order/create" && !o.reduceOnly).length, 0, "it opens nothing of its own"); assert.equal(w.purse.c.running, true);
});
test("both ways at once: a long stands beside the short, each with its own stop at the exchange; the light goes out; one is closed by its goal, the other stands on", async () => {
  const x = new Exchange({ equity: 100 }), line = (up, stop, goals, adds) => ({ up, stop, goals, ...(adds ? { adds } : {}), once: true, t: Date.now(), since: null }), base = { rule: true, lever: 3, maxLoss: 0.3, outof: 1, longs: false, shorts: true, lines: { XRPUSDT: line(-1, 1.08, [0.95], [1.02]) } }; let w = world(x, null, base);
  await w.go(2); w.on(); await w.go(6); const S = () => x.signed("XRPUSDT", 2), L = () => x.signed("XRPUSDT", 1); assert.ok(S().size < 0); assert.equal(L().size, 0); const was = S().size;
  w.purse.set({ twin: true, longs: true, shorts: true, lines2: { XRPUSDT: line(1, 0.93, [1.04]) } }); await w.go(8); assert.ok(L().size > 0, "the long stands beside"); assert.equal(S().size, was, "the short is not touched"); assert.ok(S().stop > 1 && L().stop < 1, "each has a reserve stop of its own"); const own = x.open().filter((o) => o.triggerPrice); assert.deepEqual(own.map((o) => [o.positionIdx, Number(o.triggerPrice)]).sort((a, b) => a[0] - b[0]), [[1, 0.93], [2, 1.08]]); assert.equal([...w.purse.engines.values()].filter((e) => e.halted).length, 0);
  // The light goes out and comes back: both are known again, nothing is bought twice.
  const n = x.fills.length; w = world(x, JSON.parse(JSON.stringify(w.state()))); w.on(); await w.go(5); assert.equal(x.fills.length, n); assert.deepEqual([...w.purse.engines.values()].map((e) => Math.sign(e.broker.qty)).sort(), [-1, 1]); assert.ok(Math.abs(w.purse.equity() - x.cash) < 0.05);
  x.move(1.0405); await w.go(5); assert.equal(L().size, 0, "the long has taken its goal"); assert.ok(S().size < was, "the short has taken its step and stands"); assert.equal([...w.purse.engines.values()].filter((e) => e.halted).length, 0); await w.go(4); assert.equal(L().size, 0, "no other long is opened");
  x.move(0.9495); await w.go(5); assert.equal(S().size, 0); assert.ok(x.cash > 100, "both have earned: " + x.cash.toFixed(2)); assert.ok(Math.abs(w.purse.equity() - x.cash) < 0.05); assert.equal(x.open().length, 0);
});
test("one of the two is closed by itself, and a deal without a stop has only the reserve one", async () => {
  const x = new Exchange({ equity: 100 }), line = (up, o) => ({ up, goals: [up > 0 ? 1.1 : 0.9], once: true, t: Date.now(), since: null, stop: null, ...o }), w = world(x, null, { rule: true, lever: 1, maxLoss: 0.5, outof: 1, twin: true, longs: true, shorts: true, lines: { XRPUSDT: line(-1, { none: true }) }, lines2: { XRPUSDT: line(1, { stop: 0.6 }) } }); await w.go(2); w.on(); await w.go(9); const S = () => x.signed("XRPUSDT", 2), L = () => x.signed("XRPUSDT", 1); assert.ok(S().size < 0 && L().size > 0, S().size + " " + L().size); assert.deepEqual(x.open().filter((o) => o.triggerPrice).map((o) => Number(o.triggerPrice)), [0.6]); assert.ok(S().stop > 1.2);
  const long = L().size; w.purse.softly(-1); await w.go(3); const out = x.open().filter((o) => o.reduceOnly && !o.triggerPrice && o.positionIdx === 2); assert.equal(out.length, 1); x.move(0.999); await w.go(4); assert.equal(S().size, 0); assert.equal(L().size, long); assert.equal(w.purse.c.running, true);
});
test("several ways on one coin at the exchange: each side has one master, and the trend does not wait for a resting order", async () => {
  const x = new Exchange({ equity: 100 }), w = world(x, null, { funds: 100, longs: true, shorts: false, twin: false, rule: true, lever: 2, maxLoss: 0.5, team: ["knife", "range"] }); await w.go(3); w.on(); await w.go(14);
  const long = w.brokers.filter(({ b }) => b.lq > 0), sum = w.brokers.reduce((a, { b }) => a + b.lq, 0); assert.ok(long.length <= 1, "two masters of one side"); assert.ok(Math.abs(sum - x.signed("XRPUSDT", 1).size - x.signed("XRPUSDT", 2).size) < 1e-9); assert.equal(w.brokers.filter(({ e }) => e.halted).length, 0);
  const buys = new Set(x.open().filter((o) => !o.reduceOnly && o.side === "Buy").map((o) => w.brokers.find(({ b }) => b.links[o.orderLinkId])?.symbol)); assert.ok(buys.size <= 1, [...buys].join()); assert.ok(Math.abs(w.purse.equity() - x.cash - w.brokers.reduce((a, { b }) => a + b.lq * (x.price - b.lavg), 0)) < 0.05);
});
test("GO IN NOW at the exchange: on pause, against the days, with a stop that costs no more than the owner allows; a second press adds; then nothing follows by itself", async () => {
  const x = new Exchange({ equity: 12.5 }); x.way = -1; const w = world(x, { coins: ["XRPUSDT"], config: { funds: 12.5, mode: "auto", symbol: "XRPUSDT", tf: 240, rule: true, frame: 1440, fall: 240, lever: 5, maxLoss: 0.1, longs: false, shorts: true, twin: false, enter: "bottom" }, alike: 2 }); await w.go(4); assert.equal(x.fills.length, 0); assert.equal(w.purse.c.running, false);
  assert.throws(() => w.purse.enter("XRPUSDT", 1, 0.05), /от \$5/); w.purse.enter("XRPUSDT", 1, 0.5); await w.go(6); const size = () => x.signed("XRPUSDT", 1).size; assert.ok(size() > 0, "the long is taken though only falls were switched on and the days fall"); assert.equal(x.signed("XRPUSDT", 2).size, 0); assert.ok(size() * x.price <= 12.5 * 0.5 * 5 * 1.02); assert.equal(x.fills.length, 1);
  const sl = x.open().find((o) => o.triggerPrice && o.reduceOnly); assert.ok(sl, "its stop lies at the exchange on pause too"); const risk = (x.price - Number(sl.triggerPrice)) * size(); assert.ok(risk <= 1.25, "at the stop " + risk.toFixed(2)); assert.ok(x.signed("XRPUSDT", 1).stop > 0 && x.signed("XRPUSDT", 1).stop <= Number(sl.triggerPrice) + 1e-9, "the reserve is behind it");
  const back = world(x, JSON.parse(JSON.stringify(w.state()))); await back.go(4); assert.equal(x.fills.length, 1, "after a restart it is neither lost nor doubled"); assert.equal(back.brokers.find(({ symbol }) => symbol.endsWith(":P")).b.qty, size()); const was = size(); back.purse.enter("XRPUSDT", 1, 0.5); await back.go(6); assert.ok(size() > was, "added"); assert.equal(back.purse.engines.size, 2);
  back.purse.softly(); for (let i = 0; i < 6 && size(); i += 1) { await back.go(2); x.move(x.price * 1.001); } await back.go(4); assert.equal(size(), 0); const n = x.fills.length; await back.go(8); assert.equal(x.fills.length, n, "nothing follows"); assert.ok(![...back.purse.engines.keys()].some((k) => k.endsWith(":P"))); assert.ok(Math.abs(back.purse.equity() - x.cash) < 0.05);
});
test("START with a part at once: one side pressed goes there whatever the days say", async () => {
  const x = new Exchange({ equity: 50 }), w = world(x, { coins: ["XRPUSDT"], config: { funds: 50, mode: "auto", symbol: "XRPUSDT", tf: 240, rule: true, frame: 240, lever: 3, maxLoss: 0.3, longs: false, shorts: true, twin: false, enter: "bottom" }, alike: 2 }); await w.go(4); w.purse.set({ running: true }); await w.go(6); assert.equal(x.fills.length, 0, "without the tick it waits for its bottom"); w.purse.set({ running: false }); await w.go(1);
  w.purse.set({ running: true, kick: true, part: 0.3 }); await w.go(8); assert.equal(x.fills.length, 1); assert.ok(x.signed("XRPUSDT", 2).size < 0, "the days go up, he has pressed DOWN"); assert.ok(Math.abs(x.signed("XRPUSDT", 2).size) * x.price <= 50 * 0.3 * 3 * 1.02); await w.go(6); assert.equal(x.fills.length, 1);
});
test("at the exchange: one deal is closed at once and the robot goes on; a limit of his own lies there on pause, is taken off, and the same when it is filled has its stop", async () => {
  const x = new Exchange({ equity: 50 }), w = world(x, { coins: ["XRPUSDT"], config: { funds: 50, mode: "auto", symbol: "XRPUSDT", tf: 240, rule: true, frame: 240, lever: 3, maxLoss: 0.3, longs: true, shorts: true, twin: false, enter: "bottom" }, alike: 2 }); await w.go(4); const open = () => x.open().filter((o) => !o.reduceOnly && !o.triggerPrice);
  w.purse.enter("XRPUSDT", 1, 0.4); await w.go(6); assert.ok(x.signed("XRPUSDT", 1).size > 0); w.purse.shut("XRPUSDT:P", true); await w.go(6); assert.equal(x.signed("XRPUSDT", 1).size, 0, "out"); assert.ok(![...w.purse.engines.values()].some((e) => e.halted), "nothing is stopped by it");
  const at = Number((x.price * 0.97).toFixed(4)); w.purse.enter("XRPUSDT", 1, 0.4, undefined, undefined, { kind: "limit", price: at }); await w.go(6); assert.equal(open().length, 1); assert.equal(Number(open()[0].price), at); await w.go(6); assert.equal(open().length, 1, "neither lost nor doubled"); w.purse.unbid("XRPUSDT:P"); await w.go(4); assert.equal(open().length, 0);
  w.purse.enter("XRPUSDT", 1, 0.4, undefined, undefined, { kind: "limit", price: at }); await w.go(4); x.move(at * 0.999); await w.go(6); assert.ok(x.signed("XRPUSDT", 1).size > 0, "filled"); assert.ok(x.open().some((o) => o.triggerPrice && o.reduceOnly), "its stop lies there"); w.purse.shut("XRPUSDT:P", false); await w.go(4); for (let i = 0; i < 6 && x.signed("XRPUSDT", 1).size; i += 1) { x.move(x.price * 1.002); await w.go(3); } assert.equal(x.signed("XRPUSDT", 1).size, 0, "out by a limit");
});
