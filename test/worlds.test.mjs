import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Purse, clean } from "../core/purse.mjs";
import { Offline } from "../core/offline.mjs";
import { Online } from "../core/online.mjs";
import { BASE, History } from "../core/history.mjs";

const rules = { tick: 0.0001, qtyStep: 0.1, minWorth: 5 }, DAY = 864e5;
// A market that rises for `turn` candles and then falls; every coin of the tests is this one.
const candle = (t, i, turn) => { const f = (n) => 1 + 0.0002 * (n < turn ? n : 2 * turn - n) + 0.004 * Math.sin(n / 9), o = f(i - 1), c = f(i); return { t, o, c, h: Math.max(o, c) + 0.001, l: Math.min(o, c) - 0.001, v: 100 }; };
const start = Date.UTC(2024, 0, 1), bars = (n, turn, from = start) => Array.from({ length: n }, (_, i) => candle(from + i * BASE, i, turn));
const hist = (n = 96 * 120, turn = 96 * 80) => ({ candles: () => bars(n, turn), info: () => ({ rules, funding: [] }), has: () => true });
const feed = (e, price, way = "up", stamp = 1) => { const days = Array.from({ length: 201 }, (_, i) => ({ t: i, c: way === "up" ? 1 + i / 100 : 5 - i / 100 })), c = bars(80, 1e9).map((k) => ({ ...k })); e.tick({ book: { b: [[price - 0.0001, 1e9]], a: [[price + 0.0001, 1e9]] }, trades: [], candles: c, rules, way: days, stamp }, (feed.t = (feed.t || 1e12) + 1500)); };

test("one purse: the autopilot shares the money, the hand gives it all to one coin, nothing is lost on the way", () => {
  const p = new Purse({ coins: ["AUSDT", "BUSDT"], config: { twin: false, funds: 200, turn: "close", symbol: "AUSDT" } }); p.set({ running: true });
  const go = (price, way) => { for (const e of [...p.engines.values()]) feed(e, price, way); p.sweep(); };
  go(1, "up"); go(1, "up"); assert.deepEqual([...p.engines.values()].map((e) => e.broker.funds), [100, 100]); assert.ok(p.held); go(1.1, "up");
  const rich = p.equity(); assert.ok(rich > 200); assert.throws(() => p.set({ funds: 300 }), /позиций нет/);
  p.set({ mode: "range" }); assert.equal(p.engines.get("BUSDT").leaving, "close"); go(1.1, "up"); go(1.1, "up");
  assert.deepEqual([...p.engines.keys()], ["AUSDT"]); assert.ok(Math.abs(p.equity() - rich) < 0.5, p.equity() + " after " + rich); assert.ok(p.done !== 0);
  const again = new Purse(JSON.parse(JSON.stringify(p.save()))); assert.ok(Math.abs(again.equity() - p.equity()) < 1e-9); assert.equal(again.c.running, false, "the bot goes on by itself after a restart");
});
test("a coin that has left the switch: kept to its end or closed at its price, never opened again", () => {
  for (const turn of ["keep", "even"]) {
    const p = new Purse({ coins: ["AUSDT", "BUSDT"], config: { twin: false, funds: 200, turn, symbol: "AUSDT" } }); p.set({ running: true }); for (let i = 0; i < 2; i += 1) for (const e of p.engines.values()) feed(e, 1);
    p.set({ mode: "up" }); const b = p.engines.get("BUSDT"); feed(b, 0.99); assert.ok(b.broker.qty > 0); assert.ok(b.broker.orders.every((o) => o.reduce)); assert.equal(b.broker.orders.some((o) => o.role === "TP"), turn === "even");
    if (turn === "even") feed(b, 1.01); else { feed(b, 0.99, "down"); feed(b, 0.99, "down"); } p.sweep(); assert.ok(!p.engines.has("BUSDT"), turn);
  }
});
test("after a stop the bot does not run back in within the same candle", () => {
  const p = new Purse({ coins: ["AUSDT"], config: { twin: false, funds: 200 } }), e = p.engines.get("AUSDT"); p.set({ running: true }); feed(e, 1); feed(e, 1); assert.ok(e.broker.qty > 0); feed(e, 0.9); assert.equal(e.broker.fills.at(-1).role, "SL");
  feed(e, 0.9); feed(e, 0.9); assert.equal(e.broker.qty, 0); feed(e, 0.9, "up", 2); feed(e, 0.9, "up", 2); assert.ok(e.broker.qty > 0);
});
test("baskets are read as the owner writes them", () => { assert.deepEqual(clean("xrp, sol  ETCUSDT xrp"), ["XRPUSDT", "SOLUSDT", "ETCUSDT"]); for (const x of ["", "../x", Array(13).fill(0).map((_, i) => "C" + i), 5]) assert.equal(clean(x), null); });

test("offline: the same switch lives in the history, turns with the market, and can begin again", () => {
  const w = new Offline(hist(), { coins: ["AUSDT", "BUSDT"], config: { twin: false, funds: 1000 }, now: start + 40 * DAY }, () => {}, () => {}); w.purse.set({ running: true });
  const run = (day) => { while (w.now < start + day * DAY) assert.ok(w.step()); }; run(75);
  assert.ok([...w.purse.engines.values()].every((e) => e.broker.qty > 0)); assert.ok(w.purse.equity() > 1000); assert.ok(w.picture("AUSDT").candles.at(-1).t + 4 * 36e5 <= w.now, "the picture shows the future");
  run(110); assert.ok([...w.purse.engines.values()].every((e) => e.broker.qty < 0)); const twice = new Offline(hist(), w.state(), () => {}, () => {}); assert.ok(Math.abs(twice.purse.equity() - w.purse.equity()) < 1e-6);
  assert.throws(() => w.restart("1999-01-01"), /Начало/); w.restart("2024-02-20"); assert.equal(w.purse.equity(), 1000); assert.equal(w.purse.c.running, false);
  const none = new Offline({ ...hist(), candles: () => [] }, { coins: ["AUSDT"] }, () => {}, () => {}); assert.throws(() => none.step(), /Нет истории/);
});
test("offline too START goes in at once with a part, once and by the clock of the history; GO IN NOW there as well", () => {
  const w = new Offline(hist(), { coins: ["AUSDT", "BUSDT"], config: { twin: false, funds: 1000, mode: "auto", longs: true, shorts: false, enter: "bottom", knives: 0, buyers: 0, shapes: 0 }, now: start + 60 * DAY }, () => {}, () => {}), an = () => [...w.purse.engines.values()].flatMap((e) => e.broker.fills).filter((f) => f.role === "AN");
  w.purse.set({ running: true, kick: true, part: 0.3 }); for (let i = 0; i < 24; i += 1) w.step(); const l = an(); assert.equal(l.length, 2, "one for each coin, not one for each step"); assert.ok(l.every((f) => f.side === "Buy" && f.time <= w.now)); const worth = l.reduce((x, f) => x + f.qty * f.price, 0); assert.ok(worth > 50 && worth <= 1000 * 0.3 * w.purse.c.lever * 1.02, String(worth));
  w.purse.enter("AUSDT", 1, 0.1, w.now); for (let i = 0; i < 6; i += 1) w.step(); assert.equal(an().length, 3, "added once");
});
const market = (now, price, calls = []) => ({ tickers: async () => [{ symbol: "AUSDT", bid: price() - 0.0001, ask: price() + 0.0001, funding: 0.0001 }], rules: async () => rules,
  klines: async (s, i, from, to) => { calls.push([from, to]); return Array.from({ length: Math.floor((to - from) / BASE) + 1 }, (_, n) => ({ t: from + n * BASE, o: 1, c: 1, h: n === 3 ? 1.3 : 1.01, l: 0.99, v: 1 })); },
  candles: async (s, i) => i === "D" ? Array.from({ length: 202 }, (_, n) => ({ t: Math.floor(now / DAY) * DAY - (201 - n) * DAY, o: 1, h: 1, l: 1, c: 0.5 + n / 1000, v: 1 })) : bars(100, 1e9, Math.floor(now / 144e5) * 144e5 - 99 * 144e5).map((k, n) => ({ ...k, t: Math.floor(now / 144e5) * 144e5 - (99 - n) * 144e5 })), book: async () => ({ b: [[price() - 0.0001, 1e9]], a: [[price() + 0.0001, 1e9]] }), trades: async () => [] });
test("the power was off: what stood at the exchange is lived through, and nothing new is opened by itself", async () => {
  const now = Date.now(), seen = now - 6 * 36e5, calls = [], saved = { at: seen, coins: ["AUSDT"], config: { twin: false, symbol: "AUSDT", mode: "up", running: true }, brokers: { AUSDT: { funds: 80, qty: 10, avg: 1, last: 1, price: 1, tag: "up", next: 9, orders: [{ id: 1, role: "TP", side: "Sell", type: "limit", price: 1.2, qty: 10, reduce: true, at: seen }] } } };
  const log = [], w = new Online(market(now, () => 1, calls), saved, (e) => log.push(e), () => {}); await w.round();
  assert.equal(w.error, null); const b = w.purse.engines.get("AUSDT").broker; assert.equal(b.qty, 0); assert.ok(log.some((e) => e.late && e.role === "TP" && e.price === 1.2)); assert.ok(w.purse.equity() > 81.9); assert.equal(w.purse.c.running, false); assert.equal(b.orders.length, 0); assert.ok(calls.length >= 1);
  const n = calls.length; await w.round(); assert.equal(calls.length, n, "the same hours are lived twice");
});
test("no net: the state stays, the missed time waits until the net is back", async () => {
  let down = true; const m = market(Date.now(), () => 1), api = new Proxy(m, { get: (t, k) => async (...a) => { if (down) throw Error("fetch failed"); return t[k](...a); } });
  const w = new Online(api, { at: Date.now() - 36e5, coins: ["AUSDT"], config: { twin: false, symbol: "AUSDT" }, brokers: { AUSDT: { funds: 80, qty: 10, avg: 1, price: 1, orders: [], tag: "auto" } } }, () => {}, () => {}); await assert.rejects(w.round(), /fetch failed/); assert.ok(w.seen > 0); assert.equal(w.state().at, w.seen); down = false; await w.round(); assert.equal(w.seen, 0); assert.ok(w.at > 0);
});
test("the history on the disk: brought up to date without holes and doubles", async () => {
  const d = mkdtempSync(join(tmpdir(), "trobot-")); let end = start + 2500 * BASE; const all = bars(4000, 1e9), api = { klines: async (s, i, from, to) => all.filter((k) => k.t >= from && k.t <= to), funding: async (s, from, to) => [[start + 288e5, 0.0001]].filter((f) => f[0] >= from && f[0] <= to), rules: async () => rules };
  const h = new History(d, api); let r = await h.update("AUSDT", start, end + 60000); assert.deepEqual([r.candles, r.holes, r.funding], [2500, 0, 1]); end = start + 3000 * BASE; r = await h.update("AUSDT", start, end); assert.deepEqual([r.candles, r.added, r.holes, r.funding], [3000, 500, 0, 1]); assert.deepEqual(h.candles("AUSDT").at(-1), all[2999]); assert.throws(() => h.candles("../x")); rmSync(d, { recursive: true });
});

test("a market that falls silent half way does not hold the bot for ever, and a late answer changes nothing", async () => {
  let silent = true, asked = 0, late; const api = { tickers: () => { asked += 1; return silent ? new Promise((ok) => { late = ok; }) : Promise.resolve([]); } };
  const w = new Online(api, { coins: ["AUSDT"], config: { twin: false, funds: 200, symbol: "AUSDT" } }, () => {}, () => {});
  await assert.rejects(w.guarded(20), /замолчала/); assert.equal(w.at, 0); silent = false; await w.guarded(1000); const at = w.at; assert.ok(at > 0 && asked === 2);
  w.at = 1; late([]); await new Promise((r) => setTimeout(r, 10)); assert.equal(w.at, 1, "the abandoned round went on");
});

test("a clean sheet: the money begins anew, the settings stay, the bot does not run by itself", () => {
  const w = new Online({}, { coins: ["AUSDT"], config: { twin: false, funds: 200, symbol: "AUSDT", mode: "range" } }, () => {}, () => {}), b = w.purse.engines.get("AUSDT").broker; w.purse.set({ running: true }); Object.assign(b, { qty: 5, avg: 1, cash: -30, price: 1 }); w.restart(20);
  assert.equal(w.purse.equity(), 20); assert.equal(w.purse.held, false); assert.equal(w.purse.c.mode, "range"); assert.equal(w.purse.c.running, false); w.restart(); assert.equal(w.purse.c.funds, 20);
});

test("leverage: more is bought for the same money, and the loss limit comes before the exchange takes all", () => {
  const buy = (lever, maxLoss = 0.5) => { const p = new Purse({ coins: ["AUSDT"], config: { twin: false, funds: 100, lever, maxLoss, own: true, goal: 0, stop: 0 } }), e = p.engines.get("AUSDT"); p.set({ running: true }); feed(e, 1); feed(e, 1); return [p, e.broker]; };
  const one = buy(1)[1].qty, [p, b] = buy(5); assert.ok(Math.abs(b.qty / one - 5) < 0.05, b.qty + " against " + one);
  const far = b.far(0.5, b.qty * b.avg), all = b.funds / (b.qty * b.avg); assert.ok(far < all, "the stop lies behind the liquidation"); assert.ok(Math.abs(b.last_resort(0.5, 1e-6) - b.avg * (1 - far)) < 1e-5);
  b.onBar({ o: 1, h: 1, l: 1 - far - 0.02, c: 1 }, 5); assert.equal(b.qty, 0); assert.equal(b.fills.at(-1).role, "СТОП"); p.sweep(); assert.ok(p.equity() > 48 && p.equity() <= 50.01, p.equity()); const e = p.engines.get("AUSDT"); assert.equal(e.halted, null); assert.equal(p.c.running, true, "with play money it goes on"); assert.ok(Math.abs(e.broker.funds - p.equity()) < 0.01 && e.broker.cash === 0, "and knows only what it has now");
  assert.ok(buy(10, 0.9)[1].last_resort(0.9, 1e-6) > 0.9, "ten times: a tenth down is the end");
});
test("what is earned works too, in all coins; a part of a new profit goes into the box and stays there", () => {
  const make = (c) => { const p = new Purse({ coins: ["AUSDT", "BUSDT"], config: { twin: false, funds: 100, ...c } }); p.engines.get("AUSDT").broker.cash = 20; p.sweep(); return p; };
  let p = make({}); assert.equal(p.equity(), 120); assert.deepEqual([...p.engines.values()].map((e) => e.broker.funds), [60, 60]);
  p = make({ save: 0.5 }); assert.equal(p.box, 10); assert.equal(p.equity(), 120); assert.equal(p.money, 110); p.sweep(); assert.equal(p.box, 10, "the same profit is saved twice");
  p.engines.get("BUSDT").broker.cash -= 30; p.sweep(); assert.equal(p.box, 10); assert.equal(p.money, 80); const again = new Purse(JSON.parse(JSON.stringify(p.save()))); assert.equal(again.box, 10); assert.equal(again.equity(), 90); assert.equal(again.money, 80);
  p = make({ grow: false }); assert.deepEqual([...p.engines.values()].map((e) => e.broker.funds), [50, 50]); assert.equal(p.equity(), 120);
});

test("the leverage regulates itself: less after losses, never below the own money, the whole of it again at the top", () => {
  const p = new Purse({ config: { twin: false, funds: 100, mode: "auto", lever: 5, grow: true }, coins: ["AUSDT"] }); assert.equal(p.c.smart, true); assert.equal(p.ease, 1);
  p.done = -25; p.sweep(); assert.equal(p.ease, 0.5); p.done = -45; assert.equal(p.ease, 0.2, "own money only"); p.done = 100; p.sweep(); assert.equal(p.ease, 1);
  p.done = 50; assert.equal(p.ease, 0.5, "counted from the highest, not from the beginning"); const q = new Purse(p.save()); assert.equal(q.ease, 0.5, "it is remembered after a restart");
  p.set({ smart: false }); assert.equal(p.ease, 1); p.set({ smart: true, lever: 1 }); assert.equal(p.ease, 1, "without leverage there is nothing to take away");
});

test("nothing makes the bot sit: it counts the money of now, takes from the box when the working money is over, and stops only with nothing", () => {
  const p = new Purse({ config: { twin: false, funds: 100, mode: "auto", save: 1 }, coins: ["AUSDT", "BUSDT"] }); p.set({ running: true }); p.done = 60; p.sweep(); assert.equal(p.box, 60); assert.equal(p.money, 100); const e = p.engines.get("AUSDT");
  e.broker.cash = -40; p.sweep(); assert.equal(p.money, 60); assert.deepEqual([...p.engines.values()].map((x) => [x.broker.funds, x.broker.cash]), [[30, 0], [30, 0]], "both have an equal part of what there is"); assert.equal(p.c.running, true);
  p.engines.get("BUSDT").broker.cash = -57; p.sweep(); assert.equal(p.box, 0); assert.equal(p.taken, 60); assert.equal(p.money, 63); assert.equal(p.equity(), 63, "no money appears"); assert.equal(p.c.running, true); assert.equal(new Purse(p.save()).taken, 60);
  e.broker.cash = -60; p.sweep(); assert.equal(p.c.running, false); assert.match(e.halted, /кончились/);
  const fixed = new Purse({ config: { twin: false, funds: 100, mode: "up", symbol: "AUSDT", grow: false } }); fixed.set({ running: true }); fixed.engines.get("AUSDT").broker.cash = -50; fixed.sweep(); assert.equal(fixed.engines.get("AUSDT").broker.funds, 50); fixed.engines.get("AUSDT").broker.cash = 80; fixed.sweep(); assert.equal(fixed.engines.get("AUSDT").broker.funds, 100, "never more than it was given");
});
test("with real money a coin that has lost its part waits for its market to turn, and the limit of the whole purse stops", () => {
  const p = new Purse({ config: { twin: false, funds: 100, mode: "auto" }, coins: ["AUSDT", "BUSDT"] }); p.strict = true; p.set({ running: true }); const e = p.engines.get("AUSDT");
  e.broker.cash = -30; e.flat("Достигнут предел убытка 50%"); e.lost = "up"; e.sky = { mode: "up" }; p.sweep(); assert.ok(e.halted, "the same market: it waits");
  e.sky = { mode: "wait" }; p.sweep(); assert.ok(e.halted); e.sky = { mode: "down" }; p.sweep(); assert.equal(e.halted, null); assert.equal(e.c.running, true); assert.equal(Math.round(e.broker.funds), 35); assert.equal(Math.round(p.equity()), 70, "no money appears or is lost");
  e.flat("Стоит: чужая сделка"); e.sky = { mode: "up" }; p.sweep(); assert.ok(e.halted, "another reason is the owner's to look at");
  e.lost = "down"; p.flat("Достигнут предел убытка 50%"); p.sweep(); assert.ok(e.halted); assert.equal(p.c.running, false);
  const up = new Purse({ config: { twin: false, funds: 100, mode: "up", symbol: "AUSDT" } }); up.strict = true; up.set({ running: true }); up.done = 60; up.sweep(); const u = up.engines.get("AUSDT"); u.broker.cash = -80; u.flat("Достигнут предел убытка 50%"); u.lost = "up"; u.sky = { mode: "up" }; u.view = { price: 1, s: { ma: 1.1 } }; up.sweep(); assert.equal(up.c.running, true, "the account is not stopped by one crash"); assert.ok(u.halted); u.view.price = 1.2; up.sweep(); assert.equal(u.halted, null, "the price goes up again"); assert.equal(Math.round(up.equity()), 80);
  const one = new Purse({ config: { twin: false, funds: 100, mode: "hold", symbol: "AUSDT" } }); one.strict = true; one.set({ running: true }); one.done = 60; one.sweep(); const x = one.engines.get("AUSDT"); x.broker.cash = -80; x.flat("Достигнут предел убытка 50%"); x.lost = "up"; one.sweep(); assert.equal(one.c.running, false, "chosen by hand: it stops openly and does not pretend to work"); assert.match(x.halted, /от последней доли/);
});
test("a long and a short of one coin at once: two engines, two moneys, never for the pair, never at the real exchange", async () => {
  const { Purse } = await import("../core/purse.mjs"), { DOWN } = await import("../core/pair.mjs"), p = new Purse({ config: { funds: 100, mode: "auto" }, coins: ["AUSDT"] }), up = p.engines.get("AUSDT"), down = p.engines.get("AUSDT" + DOWN); assert.ok(up && down); assert.deepEqual([up.c.longs, up.c.shorts, down.c.longs, down.c.shorts], [true, false, false, true]); assert.equal(down.c.symbol, "AUSDT");
  p.set({ running: true }); assert.equal(up.broker.funds, 100); assert.equal(down.broker.funds, 100); up.broker.price = down.broker.price = 10; up.broker.fill({ side: "Buy", tag: "auto", role: "A+" }, 10, 5, false, 1); down.broker.fill({ side: "Sell", tag: "auto", role: "A-" }, 10, 5, false, 2); assert.ok(up.broker.qty > 0 && down.broker.qty < 0); const at = p.equity(); up.broker.price = down.broker.price = 12; assert.ok(Math.abs(p.equity() - at) < 1e-9, "one against the other");
  const again = new Purse(p.save()); assert.ok(again.engines.get("AUSDT" + DOWN).broker.qty < 0, "both are remembered"); assert.equal(p.lead("AUSDT"), up);
  const small = new Purse({ config: { funds: 100, mode: "auto" }, coins: ["AUSDT"] }); small.engines.get("AUSDT").broker.cash = -30; small.sweep(); assert.ok(small.each < 0.75 && small.each > 0.5, "after losses less is in work");
  for (const c of [{ mode: "auto", twin: false }, { mode: "auto", shorts: false }, { mode: "range" }]) assert.ok(![...new Purse({ config: { funds: 100, symbol: "AUSDT", ...c }, coins: ["AUSDT"] }).engines.keys()].some((k) => k.endsWith(DOWN))); assert.ok(![...new Purse({ config: { funds: 100, symbol: "POLISATLAS", mode: "auto" }, coins: ["POLISATLAS"] }).engines.keys()].some((k) => k.endsWith(DOWN)), "POLIS and ATLAS are spot"); assert.equal(new Purse({ coins: ["AUSDT"] }, () => {}, { twin: false }).twins, false);
  p.set({ twin: false }); assert.ok(p.engines.has("AUSDT" + DOWN), "a deal that stands is led to its end"); assert.ok(p.engines.get("AUSDT" + DOWN).leaving);
});
test("standing still with both sides at once loses neither of them, and the desk goes on (30.12.2026: it fell on STOP)", () => {
  const p = new Purse({ config: { funds: 100, symbol: "AUSDT", mode: "auto", running: false }, coins: ["AUSDT", "BUSDT"] }), all = ["AUSDT", "AUSDT:D", "BUSDT", "BUSDT:D"];
  for (let i = 0; i < 3; i += 1) { p.sweep(); assert.deepEqual([...p.engines.keys()].sort(), all); } p.set({ running: true }); p.sweep(); p.set({ running: false }); p.sweep(); p.sweep(); assert.equal(p.engines.size, 4); p.set({ twin: false }); p.sweep(); assert.deepEqual([...p.engines.keys()], ["AUSDT", "BUSDT"]);
});
test("the hands beside the autopilot: a part waits for a crash, a part for a strong buyer; their money is taken from the two sides, never at the real exchange, never for the pair", async () => {
  const { Purse } = await import("../core/purse.mjs"), make = (c, fixed) => new Purse({ config: { funds: 90, mode: "auto", ...c }, coins: ["AUSDT"] }, () => {}, fixed), p = make({ knives: 0.3, buyers: 0.3 }); p.set({ running: true });
  assert.deepEqual([...p.engines.keys()], ["AUSDT", "AUSDT:D", "AUSDT:K", "AUSDT:B"]); assert.deepEqual([...p.engines.values()].map((e) => e.c.mode), ["auto", "auto", "knife", "buyer"]); assert.ok([...p.engines.values()].every((e) => e.c.symbol === "AUSDT"));
  const money = [...p.engines.values()].map((e) => Math.round(e.broker.funds)); assert.deepEqual(money, [36, 36, 54, 54]); assert.equal(money.reduce((a, b) => a + b), 180, "as much at work as with two sides alone");
  const one = make({ knives: 0.3, buyers: 0.3, twin: false }); one.set({ running: true }); assert.deepEqual([...one.engines.values()].map((e) => Math.round(e.broker.funds)), [36, 27, 27]);
  for (const x of [{ shorts: false }, { longs: false }]) assert.equal(make({ knives: 0.3, buyers: 0.3, ...x }).engines.size, 1, "UP alone and DOWN alone are not touched");
  const knife = p.engines.get("AUSDT:K"); knife.broker.fill({ side: "Buy", tag: "knife", role: "K+", aim: { ref: 11 } }, 10, 5, false, 1); const again = new Purse(p.save()); assert.equal(again.engines.get("AUSDT:K").c.mode, "knife"); assert.equal(again.engines.get("AUSDT:K").broker.qty, 5, "it is remembered");
  p.set({ knives: 0, buyers: 0 }); p.sweep(); assert.deepEqual([...p.engines.keys()], ["AUSDT", "AUSDT:D", "AUSDT:K"], "a deal that stands is led to its end"); assert.ok(knife.leaving); assert.deepEqual([p.others("AUSDT", p.lead("AUSDT")).length], [2]);
  assert.equal(make({ knives: 0.3, buyers: 0.3 }, { twin: false, knives: 0, buyers: 0 }).engines.size, 1); assert.equal(new Purse({ config: { funds: 100, symbol: "POLISATLAS", mode: "auto", knives: 0.3, buyers: 0.3 }, coins: ["POLISATLAS"] }).engines.size, 1); assert.equal(make({ knives: 0.3, mode: "range", symbol: "AUSDT" }).engines.size, 1);
  const poor = make({ knives: 0.3, buyers: 0.3, funds: 15 }); poor.set({ running: true }); assert.deepEqual([...poor.engines.keys()], ["AUSDT", "AUSDT:D"]); assert.equal(Math.round(poor.engines.get("AUSDT").broker.funds), 15, "too little for four: all of it stays with the two sides"); assert.equal(make({ knives: 0.3, buyers: 0.3, funds: 15, lever: 3 }).engines.size, 4, "with leverage the same money is enough"); for (const [lever, n] of [[2, 2], [20, 4]]) assert.equal(make({ knives: 0.3, buyers: 0.3, funds: 15, iso: true, stake: 1, lever }).engines.size, n);
});
test("all at once: the hands take nothing from the two sides, together no more is in work; a robot from before joins in, UP alone does not", async () => {
  const { Purse } = await import("../core/purse.mjs"), make = (c) => { const p = new Purse({ config: { funds: 20, mode: "auto", whole: true, knives: 0.5, buyers: 0.5, ...c }, coins: ["AUSDT", "BUSDT"] }); p.set({ running: true }); return p; }, p = make({});
  assert.deepEqual([...p.engines.values()].map((e) => Math.round(e.broker.funds)), new Array(10).fill(10), "two sides, knives, a whale and figures for each of the two coins"); const up = p.engines.get("AUSDT"), k = p.engines.get("AUSDT:K"); for (const e of [up, k]) { e.broker.price = 10; e.broker.fill({ side: "Buy", tag: e.c.mode, role: "A+", aim: { ref: 11 } }, 10, 1, false, 1); } assert.ok(Math.abs(p.engines.get("BUSDT").room() - 20) < 0.1, "more in work than the purse allows");
  const old = p.save(); for (const key of ["whole", "knives", "buyers", "spikes"]) delete old.config[key]; assert.equal(new Purse(old).c.whole, true); old.config.shorts = false; assert.equal(new Purse(old).hands.length, 0, "UP alone stays as it was"); assert.equal(new Purse({ config: { funds: 20, mode: "auto" }, coins: ["AUSDT"] }).c.whole, false);
});
test("the mirror of the knife sells far over the price and buys back lower; it is only for the laboratory", async () => {
  const { plan, DEFAULTS } = await import("../core/engine.mjs"), m = { price: 100, ref: 100, tick: 0.1, qtyStep: 0.001, minWorth: 5, now: 0, bids: [], asks: [] }, c = { ...DEFAULTS, mode: "spike", funds: 90 }, w = plan(c, "spike", { atr: 1 }, { qty: 0, avg: 0 }, m); assert.deepEqual(w.map((o) => [o.side, o.price]), [["Sell", 105], ["Sell", 108], ["Sell", 112]]);
  const h = plan(c, "spike", { atr: 1 }, { qty: -0.3, avg: 105, tag: "spike", since: 0, aim: { ref: 100 } }, m), tp = h.find((o) => o.role === "TP"), sl = h.find((o) => o.role === "SL"); assert.equal(tp.side, "Buy"); assert.ok(tp.price < 105 && tp.price > 100); assert.equal(sl.above, true); assert.equal(sl.price, 125);
});
test("the catcher of squeezes: the known coins of the market, one order for each five per cent under, a fifteenth of the money, as many coins as orders the exchange takes", async () => {
  const { Purse } = await import("../core/purse.mjs"), { plan, DEFAULTS, TRAP } = await import("../core/engine.mjs"), make = (funds, lever = 1) => { const p = new Purse({ config: { funds, lever, mode: "trap", symbol: "XRPUSDT" }, coins: ["XRPUSDT"] }); p.set({ running: true }); return p; };
  const big = make(150); assert.equal(big.engines.size, 22); assert.ok([...big.engines.values()].every((e) => Math.abs(e.broker.funds - 10) < 0.01 && e.c.mode === "trap")); const small = make(20); assert.equal(small.engines.size, 5); assert.ok([...small.engines.values()].every((e) => e.broker.funds >= 5.3)); assert.equal(make(20, 4).engines.size, 22);
  const m = { price: 100, ref: 100, tick: 0.1, qtyStep: 0.001, minWorth: 5, now: 0, bids: [], asks: [] }, c = { ...DEFAULTS, mode: "trap", funds: 30 }, w = plan(c, "trap", { atr: 1 }, { qty: 0, avg: 0 }, m); assert.deepEqual(w.map((o) => [o.side, o.price]), [["Buy", 95]]);
  const held = { qty: 0.3, avg: 95, tag: "trap", since: 0, aim: { ref: 100 } }, h = plan(c, "trap", { atr: 1 }, held, m); assert.deepEqual(h.filter((o) => /^TP/.test(o.role)).map((o) => [o.price, o.qty]), [[96.5, 0.1], [97.5, 0.1], [100, 0.1]], "not let go by parts"); const third = plan(c, "trap", { atr: 1 }, { ...held, qty: 0.2, fills: [{ role: "TP", time: 5, qty: 0.1 }] }, m).filter((o) => /^TP/.test(o.role)); assert.deepEqual(third.map((o) => o.price), [97.5, 100], "the first part is sold twice"); assert.deepEqual(plan(c, "trap", { atr: 1 }, { ...held, qty: 0.06 }, m).filter((o) => /^TP/.test(o.role)).map((o) => o.price), [97.5], "a small deal goes out whole"); assert.equal(h.find((o) => o.role === "SL").price, 75); assert.equal(plan(c, "trap", { atr: 1 }, held, { ...m, now: (TRAP.hours + 1) * 36e5 })[0].role, "TURN");
});
test("the years of more coins come while the robot stands or works: it takes them in and does not fall", async () => {
  const { Purse } = await import("../core/purse.mjs"), have = new Set(["XRPUSDT"]), p = new Purse({ config: { funds: 150, mode: "trap", symbol: "XRPUSDT" }, coins: ["XRPUSDT"] }); p.knows = (s) => have.has(s); p.sync(); p.sweep(); assert.equal(p.engines.size, 1); for (const s of ["SOLUSDT", "DOGEUSDT"]) have.add(s); p.sweep(); assert.equal(p.engines.size, 3); p.set({ running: true }); have.add("ADAUSDT"); p.sweep(); assert.equal(p.engines.size, 4); assert.equal(p.engines.get("ADAUSDT").c.running, true); p.sweep();
});
test("three charts: the day gives a level held three times and the side, 4 hours prick it and close back, a limit waits on the way back; stop behind the wick, one to three", async () => {
  const { THREE, levelsOfDays, threeAt } = await import("../core/three.mjs"), { plan, DEFAULTS } = await import("../core/engine.mjs"), Q = 9e5, DAY = 864e5, T0 = Date.UTC(2026, 0, 1);
  // Days that climb slowly and turn at 100 again and again.
  const days = Array.from({ length: 90 }, (_, i) => { const w = i % 9, low = w === 4 ? 100 : 103 + Math.abs(w - 4) * 0.5; return { t: T0 + i * DAY, o: low + 2, h: low + 6 + i * 0.001, l: low, c: low + 4, v: 1 }; }), L = levelsOfDays(days).levels.find((z) => Math.abs(z.p - 100) < 0.3); assert.ok(L && L.n >= THREE.touch, "the level is not seen");
  const start = T0 + 90 * DAY, C = Array.from({ length: 480 }, (_, i) => ({ t: start - 464 * Q + i * Q, o: 110, h: 110.6, l: 109.4, c: 110, v: 1 })); const end = 463; for (let i = end - 15; i <= end; i++) C[i] = { t: C[i].t, o: 110, h: 110.2, l: i === end - 6 ? 100.1 : 108.8, c: 110, v: 1 };
  const x = threeAt(C, end, days); assert.ok(x && x.side === 1 && Math.abs(x.level - 100) < 0.3, JSON.stringify(x)); assert.ok(x.stop < 100.1 && x.price > 100.1 && x.price < 110); assert.ok(Math.abs((x.goal - x.price) / (x.price - x.stop) - 3) < 1e-6); assert.equal(threeAt(C, end - 1, days), null, "a candle that is not closed yet"); assert.ok(threeAt(C, end + 10, days), "the chance lives for some hours"); C[end + 5] = { ...C[end + 5], l: x.stop - 1 }; assert.equal(threeAt(C, end + 10, days), null, "gone through the stop");
  const m = { price: 110, ref: 110, tick: 0.1, qtyStep: 0.001, minWorth: 5, now: 0, bids: [], asks: [] }, c = { ...DEFAULTS, mode: "three", funds: 30, longs: true, shorts: true }, [o] = plan(c, "three", { atr: 1, three: x }, { qty: 0, avg: 0 }, m); assert.deepEqual([o.side, o.type, o.role], ["Buy", "limit", "T+"]); assert.equal(plan(c, "three", { atr: 1, three: x }, { qty: 0, avg: 0, took: x.t }, m).length, 0, "one deal for one chance"); assert.equal(plan({ ...c, longs: false }, "three", { atr: 1, three: x }, { qty: 0, avg: 0 }, m).length, 0);
  const h = plan(c, "three", { atr: 1 }, { qty: 0.2, avg: o.price, tag: "three", since: 0, aim: o.aim }, m); assert.deepEqual(h.map((q) => q.role), ["TP", "SL"]); assert.equal(plan(c, "three", { atr: 1 }, { qty: 0.2, avg: o.price, tag: "three", since: 0, aim: o.aim }, { ...m, now: 169 * 36e5 })[0].role, "TURN");
});
test("figures are looked for on the ten great coins, and stand as one more hand beside the autopilot; never at the real exchange", async () => {
  const { Purse } = await import("../core/purse.mjs"), p = new Purse({ config: { funds: 100, mode: "figure" }, coins: ["XRPUSDT", "ADAUSDT"] }); p.set({ running: true }); assert.equal(p.engines.size, 10); const a = new Purse({ config: { funds: 200, mode: "auto", whole: true, shapes: 0.5 }, coins: ["XRPUSDT"] }); a.set({ running: true }); assert.ok(a.engines.has("XRPUSDT:F") && a.engines.get("XRPUSDT:F").c.mode === "figure"); assert.equal(new Purse({ config: { funds: 200, mode: "auto", shapes: 0.5 }, coins: ["XRPUSDT"] }, () => {}, { twin: false, knives: 0, buyers: 0, spikes: 0, shapes: 0 }).engines.size, 1);
});
