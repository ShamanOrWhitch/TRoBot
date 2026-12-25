import { atr, cmo, regime, rsi, second, sma, touches } from "./indicators.mjs";
import { IcebergWatch, WallWatch, ladder, roundTo, stands, walls } from "./density.mjs";

export const DEFAULTS = { symbol: "XRPUSDT", funds: 80, running: false, order: "limit",
  long: true, short: false, range: true, breakout: false,
  // min, max: the prices the bot works between; empty: `width` to each side of the price.
  min: null, max: null, width: 0.03, factor: 15, before: 2, kind: "owner", profit: 0.004, maxLoss: 0.15 };
const LIMITS = { funds: [5, 1e6], width: [0.003, 0.5], factor: [2, 100000], before: [-10, 10], profit: [0.0015, 0.5], maxLoss: [0.01, 0.9] };

export function cleanConfig(old, patch) {
  const c = { ...old };
  for (const [k, v] of Object.entries(patch || {})) {
    if (["long", "short", "range", "breakout", "running"].includes(k)) c[k] = v === true;
    else if (k === "order" && ["limit", "market", "conditional"].includes(v)) c.order = v;
    else if (k === "kind" && ["owner", "double"].includes(v)) c.kind = v;
    else if (k === "symbol" && /^[A-Z0-9]{2,20}USDT$/.test(v)) c.symbol = v;
    else if ((k === "min" || k === "max") && (v === null || Number(v) > 0 && Number.isFinite(Number(v)))) c[k] = v === null ? null : Number(v);
    else if (LIMITS[k] && Number.isFinite(Number(v))) c[k] = Math.max(LIMITS[k][0], Math.min(LIMITS[k][1], Number(v)));
  }
  if (c.min && c.max && c.min >= c.max) throw Error("Нижняя граница должна быть меньше верхней");
  return c;
}

export function signals(candles) {
  const closes = candles.map((k) => k.c);
  return { ma: sma(closes, 50), cmo: cmo(closes), rsi: rsi(closes), atr: atr(candles), regime: regime(candles), bottom: second(candles, 1), top: second(candles, -1), ceiling: touches(candles, true), floor: touches(candles, false) };
}

/* side 1: may the bot gather a long now? The owner goes against the average: below it he gathers longs, in an overheated
   market shorts, and sits it out. A straight trend is where that breaks: there the bot waits for the second bottom. */
export function mayGather(s, price, side, c) {
  if (s.ma === null || s.cmo === null) return false;
  const pushed = (price - s.ma) * side < 0, tired = s.cmo * side <= -50 || (s.rsi - 50) * side <= -20, again = side > 0 ? s.bottom : s.top;
  const against = s.regime.kind === (side > 0 ? "down" : "up");
  if (c.range && s.regime.kind === "range") return true;
  if (!c[side > 0 ? "long" : "short"]) return false;
  return pushed && (against ? again : tired || again);
}

/* The orders that should stand now. pos: { qty, avg, tag }; market: { price, tick, qtyStep, minWorth, bids, asks } with
   proven walls. The caller compares this with what stands and moves only what has changed. */
export function plan(c, s, pos, m) {
  const out = [], from = c.min ?? m.price * (1 - c.width), to = c.max ?? m.price * (1 + c.width);
  const qtyFor = (worth, price) => roundTo(worth / price, m.qtyStep, Math.floor);
  const used = Math.abs(pos.qty) * pos.avg;
  for (const side of [1, -1]) {
    if (pos.tag === "break" || pos.qty * side < 0 || !mayGather(s, m.price, side, c)) continue;
    // A range leans before it breaks: less money goes to the side that would be run over.
    const share = s.regime.kind === "range" ? Math.max(0.35, Math.min(1, 1 + s.regime.lean * side)) : 1;
    const rungs = ladder(c.funds * share, { min: m.minWorth, kind: c.kind });
    let sum = 0, skip = 0;
    // What is bought already took the first rungs: the next level broken gets the next, bigger one.
    while (skip < rungs.length && sum + rungs[skip] <= used * 1.02 + 1e-9) sum += rungs[skip++];
    if (skip < rungs.length && used > sum * 1.02 + rungs[skip] * 0.5) skip += 1;
    const spots = stands((side > 0 ? m.bids : m.asks).filter((w) => w.price >= from && w.price <= to && (!pos.qty || (pos.avg - w.price) * side > pos.avg * 0.0015)), side, { tick: m.tick, before: c.before, count: rungs.length - skip });
    spots.forEach((p, i) => {
      if ((m.price - p.price) * side <= 0) return;
      const qty = qtyFor(rungs[skip + i], p.price);
      if (qty * p.price >= m.minWorth * 0.98) out.push({ role: (side > 0 ? "L" : "S") + (skip + i + 1), side: side > 0 ? "Buy" : "Sell", price: p.price, qty, type: c.order === "limit" ? "limit" : "conditional", above: side < 0, wall: p.wall.price });
    });
  }
  if (pos.qty) {
    const side = Math.sign(pos.qty), close = { side: side > 0 ? "Sell" : "Buy", qty: Math.abs(pos.qty), reduce: true };
    if (pos.tag === "break") {
      out.push({ ...close, role: "TP", type: "limit", price: roundTo(pos.avg + side * 2 * s.atr, m.tick) });
      out.push({ ...close, role: "SL", type: "conditional", above: side < 0, price: roundTo(pos.avg - side * s.atr, m.tick) });
    } else {
      const least = pos.avg * (1 + side * c.profit), wall = stands((side > 0 ? m.asks : m.bids).filter((w) => (w.price - least) * side > 0), -side, { tick: m.tick, before: Math.max(1, c.before), count: 1 })[0];
      const aim = wall ? wall.price : s.ma !== null && (s.ma - least) * side > 0 ? s.ma : least;
      out.push({ ...close, role: "TP", type: "limit", price: roundTo((aim - least) * side > 0 ? aim : least, m.tick, side > 0 ? Math.ceil : Math.floor) });
    }
  } else if (c.breakout && s.atr) {
    const worth = Math.max(m.minWorth * 1.05, c.funds * 0.1);
    for (const [level, side] of [[s.ceiling, 1], [s.floor, -1]]) {
      if (!level || level.touches < 3 || Math.abs(level.price - m.price) > s.atr * 3) continue;
      const price = roundTo(level.price + side * s.atr * 0.15, m.tick);
      if ((price - m.price) * side > 0 && worth <= c.funds) out.push({ role: side > 0 ? "B+" : "B-", side: side > 0 ? "Buy" : "Sell", type: "conditional", above: side > 0, price, qty: qtyFor(worth, price), tag: "break" });
    }
  }
  return out;
}

export class Engine {
  constructor(broker, config, log = () => {}) { this.broker = broker; this.c = { ...DEFAULTS, ...config }; this.log = log; this.reset(); }
  reset() { this.wallWatch = new WallWatch(); this.ice = new IcebergWatch(); this.view = null; this.seen = 0; this.quiet = new Map(); }
  configure(patch) {
    const old = this.c, c = cleanConfig(old, patch);
    if (c.symbol !== old.symbol && this.broker.qty) throw Error("Сначала закрой позицию по " + old.symbol);
    if (c.funds !== old.funds && this.broker.qty) throw Error("Сумму можно менять, когда позиции нет");
    this.c = c;
    if (c.funds !== old.funds) this.broker.funds = c.funds;
    // The owner's rule of 2023: another kind of orders takes the old ones off.
    if (c.symbol !== old.symbol || c.order !== old.order || !c.running && old.running) this.pull("смена режима");
    if (c.symbol !== old.symbol) this.reset();
    if (c.running && !old.running) this.halted = null;
  }
  pull(why, filter) { const n = this.broker.cancel(filter); if (n) this.log({ event: "cancel", n, why }); return n; }
  // The owner's four levers: the nearest order or all of them, on the buying or on the selling side.
  // What was taken off by hand stays off for a minute.
  lever(side, all) {
    const mine = this.broker.orders.filter((o) => o.side === side).sort((a, b) => side === "Buy" ? b.price - a.price : a.price - b.price);
    const gone = all ? mine : mine.slice(0, 1);
    for (const o of gone) this.quiet.set(o.role, (this.now || 0) + 60000);
    return this.pull("рычаг", (o) => gone.includes(o));
  }
  flat(why) {
    this.c = { ...this.c, running: false }; this.halted = why; this.broker.cancel();
    if (this.broker.qty) this.broker.place({ role: "FLAT", type: "market", reduce: true, side: this.broker.qty > 0 ? "Sell" : "Buy", qty: Math.abs(this.broker.qty) });
    this.log({ event: "flat", why });
  }
  tick({ book, trades, candles, rules }, now) {
    this.now = now;
    if (!book.a.length || !book.b.length) return;
    const fresh = trades.filter((t) => t.time > this.seen), first = !this.seen;
    this.seen = Math.max(this.seen, ...trades.map((t) => t.time), 0);
    const before = this.broker.fills.length;
    this.broker.onMarket(book, first ? [] : fresh, now);
    this.broker.fills.slice(before).forEach((f) => this.log({ event: "fill", ...f }));
    const price = (book.a[0][0] + book.b[0][0]) / 2, c = this.c, s = signals(candles), ice = this.ice.update(book, trades, now);
    const span = { factor: c.factor, from: c.min ?? price * (1 - c.width), to: c.max ?? price * (1 + c.width) };
    const all = { b: this.wallWatch.update("b", walls(book.b, span), now), a: this.wallWatch.update("a", walls(book.a, span), now) };
    const join = (k) => [...all[k].filter((w) => !ice[k].some((i) => i.price === w.price)), ...ice[k]];
    const m = { price, ...rules, bids: this.wallWatch.proven(join("b")), asks: this.wallWatch.proven(join("a")) };
    if (c.running && this.broker.equity(price) <= this.broker.funds * (1 - c.maxLoss)) this.flat("Достигнут предел убытка " + Math.round(c.maxLoss * 100) + "%");
    if (this.c.running) this.settle(plan(c, s, this.broker, m), rules.tick, now);
    this.view = { price, s, walls: { b: join("b"), a: join("a") }, from: span.from, to: span.to };
  }
  // Only what has really moved is moved: every new place in the queue costs time.
  settle(want, tick, now) {
    want = want.filter((w) => !(this.quiet.get(w.role) > now));
    for (const o of [...this.broker.orders]) {
      const w = want.find((x) => x.role === o.role), moved = !w || w.type !== o.type || w.side !== o.side || Math.abs(w.qty - o.qty) > o.qty * 0.02;
      const far = w && Math.abs(w.price - o.price) > tick * 1.5 && now - o.at >= 5000;
      if (moved || far) this.broker.cancel((x) => x === o);
    }
    for (const w of want) if (!this.broker.orders.some((o) => o.role === w.role)) this.broker.place({ ...w, at: now });
  }
}
