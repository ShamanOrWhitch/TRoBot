import { inside } from "./orca.mjs";
import { readSafe, writeSafe } from "./disk.mjs";
/* The owner's own collector, with play money for now: it gives both tokens to a pool of Orca inside a range and gathers the
   fee others pay for changing them. The price and the fees are the real ones, read from the pool; only the money is not.
   rule: "stay" - the range stands where it was put; "follow" - after a day outside it is put anew around the price.
   A jump is not followed at once: on the history that lost up to a third in sixty days (docs/LAB.md). */
export const POOLS = { "6jYALVrSAEw4oFXHnH5uSnx5Sgs2b6hCZgc9eequnTDy": "0,3%", "9HfmWsAwjZpCMCfqFZz3iLtd5K6vxFAY9SmM2XbtUVbZ": "1%" };
export const WIDTHS = [0.15, 0.3, 0.6, 1.5], DAY = 864e5, OPERATION = 0.02, REINVEST = 0.5;   // dollars: what one operation costs in the net, and the fee worth putting back
/* The wide way (the owner, 27.12.2026: "one has to learn to work with a wide sideways market; ATLAS and POLIS are the best
   example", and before: "the further from the middle, the more is taken"). Half and half at the usual price of the last 90
   days; the dearer one of the two becomes, the more of it is given for the other. Counted in tokens. In 2021-2026 one POLIS
   went between 47 and 145 ATLAS and came back every time (docs/LAB.md). shapes: how many times the price must go from the
   usual one to give all away, and how much of it is kept for the edge: "edge" is the owner's own layout, little in the
   middle and most at the very edge; gap: a smaller shift is let be, cost: what an exchange over several pools takes. */
export const WIDE = { days: 90, shapes: { edge: [2, 2], even: [1.7, 1] }, gap: 0.1, cost: 0.01, least: 40 };
export const middle = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
export function wanted(price, usual, shape = "edge") { const [edge, steep] = WIDE.shapes[shape] || WIDE.shapes.edge, x = Math.log(price / usual); return 0.5 - Math.sign(x) * 0.5 * Math.min(1, (Math.abs(x) / Math.log(edge)) ** steep); }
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
    const q = await this.ask("/pools/" + pool), usd = []; for (const t of [q.tokenA, q.tokenB]) { const x = Number((await this.ask("/tokens/" + t.address)).priceUsdc); if (!(x > 0)) throw Error("нет цены " + t.symbol); usd.push(x); }
    const m = read(q, usd); if (!(m.price > 0) || !(m.sqrt > 0)) throw Error("пул без цены"); this.markets.set(pool, m); return m;
  }
  have(b, m) { if (b.rule === "wide") return [...b.coins]; return inside(b, m.sqrt).map((x, k) => x / 10 ** m.dec[k]); }
  // The prices of the days gone: from the long memory of the net, and one's own for each new day.
  async remember(price) {
    const day = Math.floor(this.clock() / DAY); if (this.days.length < WIDE.least || day - this.days.at(-1)[0] > 1) if (this.clock() - this.read > 3600000 || !this.read) { this.read = this.clock(); const l = (await this.past().catch(() => [])).filter((x) => x[1] > 0); if (l.length > this.days.length) this.days = l.slice(-WIDE.days); }
    if (this.days.at(-1)?.[0] !== day) { this.days.push([day, price]); this.days = this.days.slice(-WIDE.days); }
  }
  get usual() { return this.days.length >= WIDE.least ? middle(this.days.map((x) => x[1])) : null; }
  /** One look of the exchanger. It takes the better of two prices: the market's, or this pool's when it has been jerked away. */
  change(b, m, t) {
    const usual = this.usual; if (!usual) return; const market = m.usd[0] / m.usd[1], all = b.coins[1] + b.coins[0] * market;
    for (const buy of [true, false]) {
      const about = all * WIDE.gap, best = buy ? Math.min(market / (1 - WIDE.cost), inPool(m, about, true)) : Math.max(market * (1 - WIDE.cost), inPool(m, about, false)), whole = b.coins[1] + b.coins[0] * best, now = b.coins[0] * best / whole, want = wanted(best, usual, b.shape), shift = want - now; if (buy ? shift < WIDE.gap : shift > -WIDE.gap) continue;
      const sum = Math.abs(shift) * whole, there = inPool(m, sum, buy), price = buy ? Math.min(market / (1 - WIDE.cost), there) : Math.max(market * (1 - WIDE.cost), there), coins = sum / price; if (sum * m.usd[1] < 0.5) return;
      b.coins = buy ? [b.coins[0] + coins, b.coins[1] - sum] : [b.coins[0] - coins, b.coins[1] + sum]; b.moves += 1; b.spent += OPERATION; b.deals = [...(b.deals || []), { t, buy, price, coins, sum, jerk: price === there }].slice(-30); return;
    }
  }
  async start({ pool, width, rule, money, shape = "edge" }) {
    if (!POOLS[pool] || !WIDTHS.includes(width) || !["wide", "stay", "follow"].includes(rule) || !(money >= 1 && money <= 10000)) throw Error("Сумма от 1 до 10000, пул и диапазон из списка"); if (this.bots.length >= 8) throw Error("Не больше восьми сборщиков");
    const m = await this.market(pool), t = this.clock(), b = { id: this.next++, pool, width, rule, money, t, ...put(money, raw(m), width, m.usd[1], m.dec[1]), fee: [0, 0], got: [0, 0], moves: 0, spent: OPERATION, out: null, price: m.price, last: { t, grown: m.grown.map(String), works: true } };
    if (rule === "wide") b.shape = WIDE.shapes[shape] ? shape : "edge"; if (rule === "wide") b.coins = [money / 2 / m.usd[0], money / 2 / m.usd[1]]; b.first = this.have(b, m); this.bots.push(b); if (rule === "wide") await this.remember(m.usd[0] / m.usd[1]); this.save();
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
    try { for (const pool of new Set(this.bots.map((b) => b.pool))) { const m = await this.market(pool), t = this.clock(); if (this.bots.some((b) => b.rule === "wide")) await this.remember(m.usd[0] / m.usd[1]); for (const b of this.bots) if (b.pool === pool) this.step(b, m, t); } this.at = this.clock(); this.error = null; this.save(); } catch (e) { this.error = e.message; } finally { this.busy = false; }
  }
  view() {
    return { usual: this.usual, pools: POOLS, widths: WIDTHS, error: this.error, bots: this.bots.map((b) => {
      const m = this.markets.get(b.pool), base = { id: b.id, rate: POOLS[b.pool], width: b.width, rule: b.rule, money: b.money, t: b.t, moves: b.moves }; if (!m) return base;
      const have = this.have(b, m).map((x, k) => x + b.fee[k]), hold = worth(b.first, m.usd), dec = 10 ** (m.dec[0] - m.dec[1]);
      if (b.rule === "wide") { const price = m.usd[0] / m.usd[1], u = this.usual; return { ...base, names: m.names, price, shape: b.shape, usual: u, lo: u && u / WIDE.shapes[b.shape || "edge"][0], hi: u && u * WIDE.shapes[b.shape || "edge"][0], works: true, have, first: b.first, got: have.map((x, k) => x - b.first[k]), worth: worth(have, m.usd), hold, more: worth(have, m.usd) / hold - 1, deals: (b.deals || []).slice(-4).reverse() }; }
      return { ...base, names: m.names, price: m.price, lo: 1.0001 ** b.lo * dec, hi: 1.0001 ** b.hi * dec, works: b.last.works, have, first: b.first, got: b.got, gotWorth: worth(b.got, m.usd), worth: worth(have, m.usd), hold, more: worth(have, m.usd) / hold - 1 };
    }) };
  }
}
