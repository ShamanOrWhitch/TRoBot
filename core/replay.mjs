import { Engine, buyerAt, signals } from "./engine.mjs";
import { read } from "./figures.mjs"; import { threeAt } from "./three.mjs"; import { afterAt } from "./after.mjs";
import { PaperBroker } from "./paper.mjs";
import { BASE, gather } from "./history.mjs";
import { isPair } from "./pair.mjs";
import { middles } from "./wide.mjs";
const DAY = 864e5;
/* The time machine: the same engine lives through the candles on the disk. Everything it sees at a moment was finished
   by then. */
// old: the days before the first candle, for the levels only.
export function prepare(candles, tf, old = []) {
  const ms = tf * 60000, bars = gather(candles, ms), days = [...old.filter((k) => k.t < Math.floor((candles[0]?.t ?? 0) / DAY) * DAY), ...gather(candles, DAY)];
  return { candles, tf, ms, bars, days, sig: new Array(bars.length), way: null, wayAt: -1 };
}
const upTo = (list, ms, now, from) => { let i = from; while (i < list.length && list[i].t + ms <= now) i += 1; return i; };
// The figures of the whole history, read once. They are read candle by candle, so none knows what comes after it.
function seenAt(x, i) { if (!x.seen) { x.seen = new Map(); for (const f of read(x.bars).figures) { if (!x.seen.has(f.t)) x.seen.set(f.t, []); x.seen.get(f.t).push(f); } } return x.seen.get(x.bars[i].t) || []; }
/* A box is looked for only where a blow has been: an hour's way of every candle is known beforehand. */
function blowAt(x, i, hit) { const C = x.candles; if (!x.blow) { x.blow = new Float64Array(C.length); for (let k = 4; k < C.length; k += 1) { const r = C[k - 4].c; x.blow[k] = Math.max(1 - C[k].l / r, C[k].h / r - 1); } } for (let k = Math.max(0, i - 200); k <= i; k += 1) if (x.blow[k] >= hit) return afterAt(C, i, hit); return null; }
export class Replay {
  constructor(data, config, { funding = [], rules, from = 0, engine } = {}) {
    Object.assign(this, { data, funding, rules, i: Math.max(0, data.candles.findIndex((k) => k.t >= from)), b: 0, d: 0, f: 0 });
    this.engine = engine || new Engine(new PaperBroker(config.funds), { ...config, levels: "chart", tf: data.tf });
    const t = data.candles[this.i]?.t || 0; while (this.f < funding.length && funding[this.f][0] < t) this.f += 1;
  }
  get now() { return this.data.candles[this.i]?.t; }
  // One 15-minute candle; false when the history is over.
  step() {
    const { data: x, engine: e } = this, k = x.candles[this.i]; if (!k) return false;
    const now = k.t + BASE, fills = e.broker.fills.length, last = e.broker.fills.at(-1);
    e.now = now; e.slow = true;   // here a step is a quarter of an hour: what he has told to do now lives for an hour and is thought of at once
    while (this.f < this.funding.length && this.funding[this.f][0] <= k.t) e.broker.funding(this.funding[this.f++][1], k.o);
    e.broker.onBar(k, now);
    const filled = e.broker.fills.length !== fills || e.broker.fills.at(-1) !== last;
    if (filled) for (const f of e.broker.fills.slice(last ? e.broker.fills.indexOf(last) + 1 : 0)) e.log({ event: "fill", ...f });
    this.b = upTo(x.bars, x.ms, now, this.b); this.d = upTo(x.days, DAY, now, this.d);
    if (this.b > 60 && (filled || e.push || e.easing || ["knife", "spike", "trap", "three", "buyer", "range"].includes(e.c.mode) || ["knife", "spike", "trap", "three", "buyer", "range"].includes(e.broker.tag) || x.bars[this.b - 1].t + x.ms === now)) {
      const s = x.sig[this.b - 1] ||= signals(x.bars.slice(Math.max(0, this.b - 300), this.b));
      if (x.wayAt !== this.d) { x.way = x.days.slice(Math.max(0, this.d - 5000), this.d); x.wayAt = this.d; }
      const none = { b: [], a: [] }; e.decide(e.c.mode === "figure" ? { ...s, seen: seenAt(x, this.b - 1) } : isPair(e.c.symbol) ? { ...s, usual: (x.mids ||= middles(x.days.map((k) => k.c)))[this.d - 1] || null } : e.c.mode === "buyer" ? { ...s, buyer: buyerAt(x.candles, this.i) } : e.c.mode === "range" || e.c.mode === "trap" ? { ...s, after: blowAt(x, this.i, e.c.hit) } : e.c.mode === "three" ? { ...s, three: threeAt(x.candles, this.i, x.way) } : s, x.way, k.c, none, none, this.rules, now, 0, x.bars[this.b - 1].t);
    } else e.broker.watch(k.c, e.broker.atr);
    this.i += 1;
    return true;
  }
}
// A whole life from `from` to `to`, and what came out of it. Percent are of the money given to the bot.
export function live(data, config, { from, to, funding, rules }) {
  const r = new Replay(data, { ...config, running: true }, { from, funding, rules }), b = r.engine.broker, months = {}; b.keep = 1e9;
  let top = b.funds, fall = 0, busy = 0, n = 0, start = null, month = null, atMonth = b.funds, first = null; const curve = [];
  while (r.now !== undefined && r.now < to) {
    const k = data.candles[r.i]; first ??= k.o; r.step(); const e = b.equity(k.c); top = Math.max(top, e); fall = Math.max(fall, (top - e) / top); if (b.qty) busy += 1; n += 1; if (k.t % DAY === DAY - BASE) curve.push(Number((e / b.funds).toFixed(5)));
    const name = new Date(k.t).toISOString().slice(0, 7); if (name !== month) { if (month) { months[month] = [(atMonth === null ? 0 : last - atMonth) / b.funds, start && lastC / start - 1]; } atMonth = n === 1 ? b.funds : last; start = k.o; month = name; }
    var last = e, lastC = k.c;
  }
  if (month) months[month] = [(last - atMonth) / b.funds, lastC / start - 1];
  const done = b.fills.filter((f) => f.profit !== null), win = done.filter((f) => f.profit > 0), lose = done.filter((f) => f.profit <= 0), sum = (l) => l.reduce((a, f) => a + Math.abs(f.profit), 0);
  return { result: (last - b.funds) / b.funds, fall, trades: done.length, won: done.length ? win.length / done.length : 0, factor: sum(lose) ? sum(win) / sum(lose) : win.length ? 99 : 0, fees: b.fees / b.funds, funding: b.paid / b.funds, busy: busy / (n || 1), halted: r.engine.halted || null, hold: lastC / first - 1, months, curve };
}
