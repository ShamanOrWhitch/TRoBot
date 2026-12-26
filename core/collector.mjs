import { inside } from "./orca.mjs";
import { readSafe, writeSafe } from "./disk.mjs";
import { COUPLE, both, mood } from "./couple.mjs";
import { WIDE, ladderOf, levelAt, middle, shareAt } from "./wide.mjs";
/* The owner's own collector, with play money for now: it gives both tokens to a pool of Orca inside a range and gathers the
   fee others pay for changing them. The price and the fees are the real ones, read from the pool; only the money is not.
   rule: "stay" - the range stands where it was put; "follow" - after a day outside it is put anew around the price.
   A jump is not followed at once: on the history that lost up to a third in sixty days (docs/LAB.md). */
export const POOLS = { "6jYALVrSAEw4oFXHnH5uSnx5Sgs2b6hCZgc9eequnTDy": "0,3%", "9HfmWsAwjZpCMCfqFZz3iLtd5K6vxFAY9SmM2XbtUVbZ": "1%" };
export const WIDTHS = [0.15, 0.3, 0.6, 1.5], DAY = 864e5, OPERATION = 0.02, REINVEST = 0.5;   // dollars: what one operation costs in the net, and the fee worth putting back
/** The mean price of an exchange in this very pool: what is big for it moves it. buy: ATLAS is paid for POLIS; b: how much ATLAS it is about. */
export function inPool(m, b, buy) { const s = m.sqrt, raw = b * 10 ** m.dec[1], end = buy ? s + raw / m.L : 1 / (1 / s + raw / s ** 2 / m.L); return s * end * 10 ** (m.dec[0] - m.dec[1]) * (buy ? 1 / (1 - m.rate) : 1 - m.rate); }
const BIG = 1n << 128n, tickOf = (price) => Math.log(price) / Math.log(1.0001);
/** So much liquidity these dollars make in this range at this price. */
export function put(money, price, width, usdB, decB) { const lo = Math.round(tickOf(price / (1 + width))), hi = Math.round(tickOf(price * (1 + width))), s = Math.sqrt(price), a = 1.0001 ** (lo / 2), b = 1.0001 ** (hi / 2); return { lo, hi, L: money / usdB * 10 ** decB / (2 * s - a - price / b) }; }
export function read(q, usd) { return { price: Number(q.price), sqrt: Number(BigInt(q.sqrtPrice)) / 2 ** 64, now: q.tickCurrentIndex, grown: [BigInt(q.feeGrowthGlobalA), BigInt(q.feeGrowthGlobalB)], L: Number(q.liquidity), rate: q.feeRate / 1e6, dec: [q.tokenA.decimals, q.tokenB.decimals], names: [q.tokenA.symbol, q.tokenB.symbol], usd }; }
const raw = (m) => m.sqrt ** 2, worth = (x, usd) => x[0] * usd[0] + x[1] * usd[1];

export class Collector {
  constructor({ file, ask, past = async () => [], now = Date.now }) { const s = readSafe(file) || {}; Object.assign(this, { file, ask, past, days: s.days || [], read: 0, clock: now, bots: Array.isArray(s.bots) ? s.bots : [], next: s.next || 1, markets: new Map(), error: null, at: 0 }); }
  save() { writeSafe(this.file, JSON.stringify({ bots: this.bots, next: this.next, days: this.days })); }
  async market(pool) {
    const q = await this.ask("/pools/" + pool), usd = []; for (const t of [q.tokenA, q.tokenB]) { const x = Number((await this.ask("/tokens/" + t.address).catch(() => null))?.priceUsdc); usd.push(x > 0 ? x : null); }
    // Sometimes one of the two has no price of its own: then the pool itself tells it.
    if (!usd[0] && usd[1]) usd[0] = usd[1] * Number(q.price); if (!usd[1] && usd[0]) usd[1] = usd[0] / Number(q.price); if (!usd[0]) throw Error("нет цены " + q.tokenA.symbol);
    const m = read(q, usd); if (!(m.price > 0) || !(m.sqrt > 0)) throw Error("пул без цены"); this.markets.set(pool, m); return m;
  }
  have(b, m) { if (b.rule === "wide") return [...b.coins]; return inside(b, m.sqrt).map((x, k) => x / 10 ** m.dec[k]); }
  // The prices of the days gone: from the long memory of the net, and one's own for each new day.
  async remember(price = null, index = null) {
    const day = Math.floor(this.clock() / DAY); if (this.days.length < 400 || !this.days.at(-2)?.[2] || day - this.days.at(-1)[0] > 1) if (this.clock() - this.read > 3600000 || !this.read) { this.read = this.clock(); const l = (await this.past().catch(() => [])).filter((x) => x[1] > 0); if (l.length >= this.days.length) this.days = l; }
    if (price && !(this.days.at(-1)?.[0] >= day)) { this.days.push([day, price, index]); }
    if (price && this.days.at(-1)?.[0] === day) this.days[this.days.length - 1] = [day, price, index];
  }
  get usual() { return this.days.length >= WIDE.least ? middle(this.days.map((x) => x[1])) : null; }
  /** Both fall: all waits in dollars. Both grow again: half and half is bought back. By finished days only, once a day. */
  aside(b, m, t) {
    const day = Math.floor(t / DAY), done = this.days.filter((x) => x[0] < day && x[2] > 0); if (!b.cash || b.day === day || done.length < 32) return false; b.day = day; const mean = done.slice(-32).reduce((a, x) => a + x[2], 0) / 32, inside = mood(done.at(-1)[2], mean, b.inside !== false); if (inside === (b.inside !== false)) return false;
    const sum = worth(b.coins, m.usd), all = sum + (b.usd || 0); b.inside = inside; b.level = 0; b.moves += 1; b.spent += OPERATION; if (inside) { const x = b.usd * (1 - COUPLE.cost) / 2; b.coins = [b.coins[0] + x / m.usd[0], b.coins[1] + x / m.usd[1]]; b.usd = 0; } else { b.usd = (b.usd || 0) + sum * (1 - COUPLE.cost); b.coins = [0, 0]; }
    b.deals = [...(b.deals || []), { t, kind: inside ? "in" : "out", usd: all, coins: b.coins[0], sum: b.coins[1] }].slice(-30); return true;
  }
  /** One look of the grid. It takes the better of two prices: the market's, or this pool's when it has been jerked away. */
  change(b, m, t) {
    if (this.aside(b, m, t) || b.inside === false) return;
    const usual = this.usual; if (!usual) return; const market = m.usd[0] / m.usd[1], all = b.coins[1] + b.coins[0] * market, was = b.level || 0;
    for (const buy of [true, false]) {
      const about = all * 0.03, best = buy ? Math.min(market, inPool(m, about, true)) : Math.max(market, inPool(m, about, false)), level = levelAt(best, usual, was, b.step); if (buy ? level >= was : level <= was) continue;
      const whole = b.coins[1] + b.coins[0] * best, shift = shareAt(level, b.step, b.shape) - b.coins[0] * best / whole, sum = Math.min(Math.abs(shift) * whole, buy ? b.coins[1] : b.coins[0] * best); if ((shift > 0) !== buy || sum * m.usd[1] < 0.02) { b.level = level; return; }
      const there = inPool(m, sum, buy), price = buy ? Math.min(market / (1 - WIDE.cost), there) : Math.max(market * (1 - WIDE.cost), there), coins = sum / price;
      b.coins = buy ? [b.coins[0] + coins, b.coins[1] - sum] : [Math.max(0, b.coins[0] - coins), b.coins[1] + sum]; b.level = level; b.moves += 1; b.spent += OPERATION; b.deals = [...(b.deals || []), { t, buy, price, coins, sum, level, jerk: price === there && Math.abs(Math.log(there / market)) > 0.05 }].slice(-30); return;
    }
  }
  async start({ pool, width, rule, money, shape = "edge", step = 0.05, cash = false }) {
    if (!POOLS[pool] || !WIDTHS.includes(width) || !["wide", "stay", "follow"].includes(rule) || !(money >= 1 && money <= 10000)) throw Error("Сумма от 1 до 10000, пул и диапазон из списка"); if (this.bots.length >= 8) throw Error("Не больше восьми сборщиков");
    const m = await this.market(pool), t = this.clock(), b = { id: this.next++, pool, width, rule, money, t, ...put(money, raw(m), width, m.usd[1], m.dec[1]), fee: [0, 0], got: [0, 0], moves: 0, spent: OPERATION, out: null, price: m.price, last: { t, grown: m.grown.map(String), works: true } };
    if (rule === "wide") Object.assign(b, { shape: shape in WIDE.shapes ? shape : "edge", step: WIDE.steps.includes(step) ? step : 0.05, level: 0, cash: cash === true, inside: true, usd: 0 }); if (rule === "wide") b.coins = [money / 2 / m.usd[0], money / 2 / m.usd[1]]; b.first = this.have(b, m); this.bots.push(b); if (rule === "wide") await this.remember(m.usd[0] / m.usd[1], both(...m.usd)); this.save();
  }
  stop(id) { const n = this.bots.length; this.bots = this.bots.filter((b) => b.id !== id); if (n !== this.bots.length) this.save(); }
  /** What has happened in the pool since the last look. Ours was not there, so the others' fee is divided anew with us in. */
  step(b, m, t) {
    if (b.rule === "wide") return this.change(b, m, t);
    const works = m.now >= b.lo && m.now < b.hi, part = (works + b.last.works) / 2;
    if (part) for (const k of [0, 1]) { const d = Number((m.grown[k] - BigInt(b.last.grown[k]) + BIG) % BIG) / 2 ** 64 * b.L / 10 ** m.dec[k] * part * m.L / (m.L + b.L); b.fee[k] += d; b.got[k] += d; }
    b.last = { t, grown: m.grown.map(String), works }; b.out = works ? null : b.out || t;
    const fee = worth(b.fee, m.usd), again = b.rule === "follow" && b.out && t - b.out >= DAY; if (!again && !(works && fee >= REINVEST)) return;
    // Put anew: everything is taken out, half is changed at the pool's own fee, and it is given back around the price.
    const all = this.have(b, m).map((x, k) => x + b.fee[k]), total = worth(all, m.usd), change = again ? Math.abs(all[0] * m.usd[0] - total / 2) : fee / 4, left = total - change * (m.rate + 0.003) - 2 * OPERATION; if (!(left > 0)) return;
    if (again) { Object.assign(b, put(left, raw(m), b.width, m.usd[1], m.dec[1])); b.moves += 1; b.out = null; b.last.works = true; } else b.L *= left / worth(this.have(b, m), m.usd);
    b.fee = [0, 0]; b.spent += 2 * OPERATION + change * (m.rate + 0.003);
  }
  async look() {
    if (!this.bots.length || this.busy) return; this.busy = true;
    try { for (const pool of new Set(this.bots.map((b) => b.pool))) { const m = await this.market(pool), t = this.clock(); if (this.bots.some((b) => b.rule === "wide")) await this.remember(m.usd[0] / m.usd[1], both(...m.usd)); for (const b of this.bots) if (b.pool === pool) this.step(b, m, t); } this.at = this.clock(); this.error = null; this.save(); } catch (e) { this.error = e.message; } finally { this.busy = false; }
  }
  view() {
    return { usual: this.usual, pools: POOLS, widths: WIDTHS, error: this.error, bots: this.bots.map((b) => {
      const m = this.markets.get(b.pool), base = { id: b.id, rate: POOLS[b.pool], width: b.width, rule: b.rule, money: b.money, t: b.t, moves: b.moves }; if (!m) return base;
      const have = this.have(b, m).map((x, k) => x + b.fee[k]), hold = worth(b.first, m.usd), dec = 10 ** (m.dec[0] - m.dec[1]);
      if (b.rule === "wide") { const price = m.usd[0] / m.usd[1], u = this.usual; return { ...base, names: m.names, price, shape: b.shape, step: b.step || 0.05, usual: u, lo: u && u / WIDE.edge, hi: u && u * WIDE.edge, ladder: u && ladderOf(u, b.level || 0, b.step, b.shape), works: true, have, first: b.first, cash: !!b.cash, inside: b.inside !== false, usd: b.usd || 0, equal: m.usd.map((x) => (worth(have, m.usd) + (b.usd || 0)) / 2 / x), got: have.map((x, k) => x - b.first[k]), worth: worth(have, m.usd) + (b.usd || 0), hold, more: (worth(have, m.usd) + (b.usd || 0)) / hold - 1, deals: (b.deals || []).slice(-4).reverse() }; }
      return { ...base, names: m.names, price: m.price, lo: 1.0001 ** b.lo * dec, hi: 1.0001 ** b.hi * dec, works: b.last.works, have, first: b.first, got: b.got, gotWorth: worth(b.got, m.usd), worth: worth(have, m.usd), hold, more: worth(have, m.usd) / hold - 1 };
    }) };
  }
}
