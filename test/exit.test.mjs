import test from "node:test"; import assert from "node:assert/strict"; import { DEFAULTS, Engine, cleanConfig, compass, counted, plan, wayOut, partsOf } from "../core/engine.mjs"; import { again, greater, marks } from "../core/indicators.mjs"; import { PaperBroker } from "../core/paper.mjs";
/* The owner, 29.12.2026: "very short stops, and they cannot be switched off". They were the average of the days crossed by one percent. */
const days = (last) => [...Array.from({ length: 60 }, (_, i) => ({ c: 100 + (i % 2) })), { c: last }];
test("how far beyond the average the day must close is the owner's to say; the way in stays the same", () => {
  assert.equal(compass(days(97), 0.8, "up").mode, "down"); assert.equal(compass(days(97), 0.8, "up", 0.08).mode, "up"); assert.equal(compass(days(90), 0.8, "up", 0.08).mode, "down");
  assert.equal(compass(days(97), 0.8, "down", 0.08).mode, "down"); assert.equal(compass(days(104), 0.8, "wait", 0.08).mode, "up");
  assert.equal(cleanConfig(DEFAULTS, { band: 5 }).band, 0.25); assert.equal(cleanConfig(DEFAULTS, { patient: true, nostop: true }).patient, true); assert.deepEqual([DEFAULTS.band, DEFAULTS.patient, DEFAULTS.nostop], [0.01, false, false]);
});
test("patient: against the market nothing is sold at a loss, the order stands at the price of the entry; the stop goes only when it is switched off", () => {
  const s = { atr: 2, ma: 100, cmo: 0, rsi: 50, regime: { kind: "range", lean: 0 }, levels: [] }, m = { price: 90, tick: 0.1, qtyStep: 0.01, minWorth: 5, bids: [], asks: [] }, pos = { qty: 1, avg: 100, tag: "auto", atr: 2, best: 100 }, go = (c, price = 90) => plan(cleanConfig(DEFAULTS, { mode: "auto", ...c }), "down", s, pos, { ...m, price }).map((o) => [o.role, o.price]);
  assert.deepEqual(go({}).map((x) => x[0]), ["TURN"]); const p = go({ patient: true }); assert.deepEqual(p.map((x) => x[0]), ["TP", "SL"]); assert.ok(p[0][1] >= 100.1 && p[1][1] === 76); assert.deepEqual(go({ patient: true, nostop: true }).map((x) => x[0]), ["TP"]); assert.deepEqual(go({ patient: true }, 110).map((x) => x[0]), ["TURN"], "a deal in profit is closed as before");
});
/* "Просто стоп — это изначальный, от которого он зашёл… если он идёт наверх, то стопчик можно за собой тащить… цель 3 — это 3 уровня." */
const wave = (from, to, n, t = []) => { for (let i = 1; i <= n; i += 1) { const c = from + (to - from) * i / n, o = from + (to - from) * (i - 1) / n; t.push({ o, c, h: Math.max(o, c) + 0.4, l: Math.min(o, c) - 0.4, v: 1 }); } return t; };
test("the big levels are few, stand apart and lie where the price has turned", () => {
  const l = []; for (let k = 0; k < 6; k += 1) { wave(100, 130, 12, l); wave(130, 112, 10, l); wave(112, 130, 10, l); wave(130, 100, 12, l); } const m = marks(l); assert.ok(m.length >= 3 && m.length <= 6, m.map((x) => x.price).join()); for (const p of [100, 112, 130]) assert.ok(m.some((x) => Math.abs(x.price - p) < 1.5), "no level at " + p);
});
test("goal and first stop are counted in levels from the entry, on both sides; the owner's own levels come first", () => {
  const c = cleanConfig(DEFAULTS, { symbol: "ETHUSDT", rule: true, goals: 3, under: 2, by: "level", frame: 240 }), s = { marks: [2181, 2401, 2540, 2779, 3060, 3217, 3365].map((price) => ({ price })) }, up = wayOut(c, s, 2554, 1, 50), down = wayOut(c, s, 2554, -1, 50);
  assert.deepEqual([up.goal, up.level, up.stop], [3212, 2181, 2156]); assert.deepEqual([down.goal, down.level, down.stop, down.far], [2186, 3060, 3085, "levels"]);   // 2540 is the entry itself; only two levels lie below, the farther one is taken
  const mine = cleanConfig(c, { mine: { ETHUSDT: ["3420", 2605, 3061, 3210, 3061, -5, "x"], evil: [1] } }); assert.deepEqual(mine.mine, { ETHUSDT: [2605, 3061, 3210, 3420] }); assert.equal(wayOut(mine, s, 2554, 1, 50).goal, 3205); { const w = wayOut(cleanConfig(c, { goals: 0, under: 0 }), s, 2554, 1, 50); assert.deepEqual([w.goal, w.level, w.stop], [null, null, null]); }
  assert.deepEqual(cleanConfig(mine, { mine: {} }).mine, {});
});
test("the stop is drawn after the price only when it already keeps a profit, and never goes back; then the bot does not run in again at once", () => {
  const e = new Engine(new PaperBroker(100), { symbol: "ETHUSDT", mode: "auto", rule: true, goals: 0, under: 1, pull: 4, frame: 240, running: true, levels: "chart" }), days = Array.from({ length: 80 }, (_, i) => ({ c: 100 + i * 0.2 + (i % 2) })), rules = { tick: 0.01, qtyStep: 0.001, minWorth: 5 }, none = { b: [], a: [] }; let now = 0;
  const go = (price, low) => { now += 144e5; e.decide({ atr: 2, ma: 100, cmo: 0, rsi: 50, regime: { kind: "range", lean: 0 }, levels: [], marks: [{ price: 110 }, { price: 140 }], lows: [low, low, low, low], highs: [200, 200, 200, 200] }, days, price, none, none, rules, now, 0, now); return e.broker.orders.find((o) => o.role === "SL")?.price; };
  go(120, 100); const o = e.broker.orders.find((x) => x.role === "A+"); assert.ok(o, "it does not go in"); e.broker.fill(o, 120, o.qty, true, now); e.broker.cancel();
  assert.equal(go(121, 112), 109, "the first stop is not behind the level"); assert.equal(go(128, 118), 109, "drawn before there is anything to keep"); assert.equal(go(132, 125), 124.8); assert.equal(go(130, 123), 124.8, "the stop has gone back"); assert.equal(go(136, 130), 129.8);
  const sl = e.broker.orders.find((x) => x.role === "SL"); e.broker.fill(sl, 129.8, sl.qty, true, now); e.broker.cancel(); go(130, 120); go(134, 120); assert.ok(!e.broker.orders.some((x) => !x.reduce), "it runs in again at once"); go(137, 120); assert.ok(e.broker.orders.some((x) => x.role === "A+"), "a new top does not call it back");
});
/* "По правилам 1 к 3… можно набираться по чуть-чуть и по чуть-чуть сливать… остальное везёт на стопе… докупай, усредняй." */
const LOOK = { atr: 2, ma: 100, cmo: 0, rsi: 50, regime: { kind: "range", lean: 0 }, levels: [], marks: [{ price: 90 }, { price: 140 }] }, MARKET = { price: 100, tick: 0.01, qtyStep: 0.001, minWorth: 5, bids: [], asks: [] };
test("one to three: the goal stands three times as far as the first stop, on either side", () => {
  const c = cleanConfig(DEFAULTS, { rule: true, frame: 240, goals: 3 }), up = wayOut(c, LOOK, 100, 1, 2), down = wayOut(c, LOOK, 100, -1, 2); assert.deepEqual([up.stop, up.goal, up.ratio], [89, 133, 3]); assert.equal(down.stop, 141); assert.ok(down.goal > 0 && down.goal < 100 && down.far && down.ratio < 3, "a price below nothing: the real levels are taken"); assert.equal(wayOut({ ...c, goals: 2 }, LOOK, 100, -1, 2).goal, 18);
});
test("in parts and out in parts: after the first part is sold the stop stands at the entry; a share rides on", () => {
  const c = cleanConfig(DEFAULTS, { mode: "auto", rule: true, frame: 240, goals: 3, outof: 3, into: 3, funds: 300, pull: 4 }), aim = { rule: "x", from: 100, first: 100, trail: null, plan: 3, parts: 3, size: 1, ...wayOut(c, LOOK, 100, 1, 2) }, go = (more, price = 100, cc = c) => plan(cc, "up", LOOK, { qty: 1, avg: 100, tag: "auto", atr: 2, best: 100, ...more, aim: { ...aim, ...more.aim } }, { ...MARKET, price }), by = (l) => Object.fromEntries(l.map((o) => [o.role, [o.price, o.qty]]));
  const a = by(go({})); assert.deepEqual([a.A2, a.A3], [[96.33, 1], [92.66, 1]], "the parts on the way down"); assert.deepEqual([a.TP1[0], a.TP2[0], a.TP3[0]], [111, 122, 133]); assert.equal(a.SL[0], 89); assert.ok(Math.abs(a.TP1[1] + a.TP2[1] + a.TP3[1] - 1) < 1e-9);
  const b = by(go({ qty: 0.667, aim: { sold: true } }, 112)); assert.equal(b.TP1, undefined); assert.equal(b.SL[0], 100.15, "what is won may be lost again"); assert.equal(b.A2, undefined, "it buys more after it has sold");
  const r = by(go({}, 100, { ...c, ride: 0.4 })); assert.ok(Math.abs(r.TP1[1] + r.TP2[1] + r.TP3[1] - 0.6) < 0.01, "the share that rides is sold too"); const end = by(go({ qty: 0.4, aim: { sold: true, trail: 120 } }, 130, { ...c, ride: 0.4 })); assert.deepEqual(Object.keys(end), ["SL"]); assert.equal(end.SL[0], 120);
});
test("without a stop it buys more at every step down, no more often than it was told, and the goal goes after the average", () => {
  const c = cleanConfig(DEFAULTS, { mode: "auto", rule: true, frame: 240, under: 0, into: 4, dip: 0.1, goals: 1, outof: 1, pull: 0, funds: 400 }), w = wayOut(c, LOOK, 95, 1, 2); assert.equal(w.stop, null); assert.ok(Math.abs(w.goal - 104.5) < 1e-9);
  const l = plan(c, "down", LOOK, { qty: 2, avg: 95, tag: "auto", atr: 2, best: 100, aim: { rule: "x", first: 100, from: 95, trail: null, plan: 4, parts: 4, size: 2, ...w } }, { ...MARKET, price: 89 }); assert.deepEqual(l.map((o) => [o.role, o.price]), [["TP", 104.5], ["A3", 80], ["A4", 70]]);
});
test("the second bottom is felt when the price has come back to the first one and turned; weeks begin on Monday", () => {
  const l = wave(130, 100, 20); wave(100, 115, 10, l); wave(115, 100.3, 10, l); assert.equal(again(l, 1), null, "it has not turned yet"); wave(100.3, 102.2, 2, l); const x = again(l.map((k, i) => ({ ...k, t: i })), 1); assert.ok(x && Math.abs(x.base - 99.6) < 0.5, JSON.stringify(x)); assert.equal(again(wave(130, 100, 50), 1), null);
  const w = greater([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ t: Date.UTC(2024, 7, 9 + i), o: i, h: i + 1, l: i - 1, c: i + 0.5, v: 1 })), 10080); assert.deepEqual(w.map((k) => new Date(k.t).getUTCDay()), [1, 1]); assert.deepEqual([w[1].o, w[1].h, w[1].l, w[1].c, w[1].v], [3, 9, 2, 8.5, 6]); assert.equal(greater([{ t: Date.UTC(2024, 0, 31), o: 1, h: 1, l: 1, c: 1, v: 1 }, { t: Date.UTC(2024, 1, 1), o: 1, h: 1, l: 1, c: 1, v: 1 }], 43200).length, 2);
});
test("no two things on the desk have one name", async () => { const { readFileSync } = await import("node:fs"), m = {}; for (const x of readFileSync(new URL("../ui/index.html", import.meta.url), "utf8").matchAll(/ id="([^"]+)"/g)) { assert.ok(!m[x[1]], x[1]); m[x[1]] = 1; } });
test("the goal stands where it was set at the entry, whatever the price and the levels do; the deal stays on record", () => {
  const e = new Engine(new PaperBroker(100), { symbol: "ETHUSDT", mode: "auto", rule: true, goals: 3, under: 1, pull: 0, outof: 1, frame: 240, running: true, levels: "chart" }), days = Array.from({ length: 80 }, (_, i) => ({ c: 100 + i * 0.2 + (i % 2) })), rules = { tick: 0.01, qtyStep: 0.001, minWorth: 5 }, none = { b: [], a: [] }; let now = 0;
  const go = (price, marks) => { now += 144e5; e.decide({ ...LOOK, marks: marks.map((p) => ({ price: p })), lows: [], highs: [] }, days, price, none, none, rules, now, 0, now); return ["TP", "SL"].map((r) => e.broker.orders.find((o) => o.role === r)?.price); };
  go(120, [110]); const o = e.broker.orders.find((x) => x.role === "A+"); e.broker.fill(o, 120, o.qty, true, now); e.broker.cancel(); const first = go(121, [110]); assert.deepEqual(first, [153, 109]);
  for (const [p, m] of [[130, [110, 125]], [145, [128, 140]], [126, [100, 118]]]) assert.deepEqual(go(p, m), first, "it has moved at " + p); e.configure({ goals: 2 }); assert.deepEqual(go(127, [118]), [147, 109].map((x, i) => i ? go(127, [118])[1] : go(127, [118])[0]), "a change by the owner counts"); 
  const tp = e.broker.orders.find((x) => x.role === "TP"); e.broker.fill(tp, tp.price, tp.qty, false, now); e.broker.cancel(); go(tp.price, [110]); assert.equal(e.deals.length, 1); const d = e.deals[0]; assert.deepEqual([d.avg, d.role, d.parts, d.profit > 0], [120, "TP", 1, true]); assert.equal(d.goal, tp.price);
});
/* The owner, 29.12.2026: "ты всё время играешь вверх, а игра идёт чаще вниз… нет простройки графика по уровням также вниз." */
test("down is played and counted as up is: by one side only when it is told so, and the levels are numbered on the way of the deal", () => {
  const s = { ...LOOK, marks: [60, 75, 90, 112, 125].map((price) => ({ price })) }, base = { mode: "auto", rule: true, frame: 240, goals: 2, by: "level", funds: 300, outof: 1 }, go = (c, mode) => plan({ ...cleanConfig(DEFAULTS, { ...base, ...c }), share: 1 }, mode, s, { qty: 0 }, MARKET).map((o) => o.role);
  assert.deepEqual(go({}, "down"), ["A-"]); assert.deepEqual(go({}, "up"), ["A+"]); assert.deepEqual(go({ longs: false }, "up"), []); assert.deepEqual(go({ longs: false }, "down"), ["A-"]); assert.deepEqual(go({ shorts: false }, "down"), []);
  const w = wayOut(cleanConfig(DEFAULTS, base), s, 100, -1, 2); assert.deepEqual([w.goal, w.level, w.stop], [75.2, 112, 113], "the second level below, the first stop above"); assert.deepEqual(counted(s.marks, 100, -1, 2).map((x) => x.n), [3, 2, 1, -1, -2]);
  const l = plan(cleanConfig(DEFAULTS, base), "down", s, { qty: -1, avg: 100, tag: "auto", atr: 2, best: 100 }, MARKET); assert.deepEqual(l.map((o) => [o.role, o.side, o.price]), [["TP", "Buy", 75.2], ["SL", "Buy", 113]]);
  const c = cleanConfig(DEFAULTS, { longs: false, shorts: false }); assert.equal(c.longs, true, "it may do nothing at all"); assert.equal(wayOut(cleanConfig(DEFAULTS, { rule: true, frame: 240, goals: 6 }), { ...LOOK, marks: [{ price: 130 }] }, 100, -1, 2).goal, 50, "never so low before: half of the price");
  // The owner's own case: ETH 1518.91, the stop +44%, one to three and a half, four parts. Each part goes out at its own level.
  const eth = wayOut(cleanConfig(DEFAULTS, { rule: true, frame: 1440, goals: 3.5, under: 1, outof: 4 }), { marks: [2150, 1265, 1053, 880, 365, 130].map((price) => ({ price })) }, 1518.91, -1, 60);
  assert.deepEqual(eth.outs, [1271, 1059, 886, 371]); assert.equal(eth.goal, 371); assert.equal(eth.far, "levels"); assert.ok(eth.ratio > 1 && eth.ratio < 3.5);
  assert.deepEqual(partsOf(1518.91, eth, 4), eth.outs); assert.deepEqual(partsOf(1518.91, eth, 2), [1059, 371]); assert.deepEqual(partsOf(1518.91, eth, 1), [371]); assert.equal(partsOf(1518.91, eth, 6).at(-1), 371); assert.deepEqual(partsOf(100, { goal: 70 }, 3), [90, 80, 70]);
});
