import { WIDE, levelAt, shareAt } from "./wide.mjs";
/* The purse of the pair: POLIS, ATLAS and dollars, nothing borrowed and nothing stopped. The owner puts in dollars, and it
   is told at once how many tokens that was (27.12.2026: "write at the entry: this was so many ATLAS and POLIS then"; "the
   coin grew and fell, and I want to be in plus from the beginning to the end").
   grid: one for the other, core/wide.mjs. cash: while both fall, all waits in dollars; when both grow again, half and half
   is bought back, and for the same dollars there are more of them. What fell is measured by the mean of the last days. */
export const COUPLE = { cost: 0.01, band: 0.05 };
export const both = (P, A) => Math.sqrt(P * A);
/** Do both grow, both fall, or neither (then as it was)? last: the last finished day, mean: of the days before. */
export const mood = (last, mean, was) => !(mean > 0) ? was : last < mean * (1 - COUPLE.band) ? false : last > mean * (1 + COUPLE.band) ? true : was;
export class Couple {
  constructor(saved) { Object.assign(this, { dollars: 0, from: null, coins: [0, 0], usd: 0, level: 0, inside: true, day: 0, spent: 0, swaps: 0, exits: 0, deals: [], track: [], price: null }, saved); }
  get begun() { return !!this.from; }
  begin(t, P, A, dollars) { this.dollars = dollars; this.from = { t, P, A, coins: [dollars / 2 / P, dollars / 2 / A] }; this.coins = [...this.from.coins]; this.price = [P, A]; this.mark(t); }
  worth(P = this.price?.[0], A = this.price?.[1]) { return this.coins[0] * P + this.coins[1] * A + this.usd; }
  hold(P = this.price[0], A = this.price[1]) { return this.from.coins[0] * P + this.from.coins[1] * A; }
  mark(t) { const [P, A] = this.price; this.track.push([t, this.worth(), this.hold(), this.usd > this.worth() / 2 ? 1 : 0]); if (this.track.length > 2600) this.track = this.track.filter((_, i) => i % 2 === 0); }
  note(d) { this.deals.push(d); if (this.deals.length > 400) this.deals.shift(); }
  /* One price of the market. known: only what was known before it: { ratio, mid, last, mean }. way: { grid, cash, shape, step }. */
  step(t, P, A, known, way) {
    this.price = [P, A]; const cost = COUPLE.cost, r = P / A, day = Math.floor(t / 864e5);
    if (way.cash && day !== this.day) {
      const inside = mood(known.last, known.mean, this.inside);
      if (inside !== this.inside) {
        const all = this.worth(); if (!inside) { const sum = this.coins[0] * P + this.coins[1] * A; this.note({ t, kind: "out", sum, coins: [...this.coins], price: r }); this.usd += sum * (1 - cost); this.spent += sum * cost; this.coins = [0, 0]; }
        else { const sum = this.usd * (1 - cost); this.spent += this.usd * cost; this.usd = 0; this.coins = [this.coins[0] + sum / 2 / P, this.coins[1] + sum / 2 / A]; this.note({ t, kind: "in", sum: all, coins: [...this.coins], price: r }); }
        this.inside = inside; this.level = 0; this.exits += 1;
      }
    }
    if (way.grid && this.inside && known.mid) {
      const level = levelAt(known.ratio, known.mid, this.level, way.step); if (level !== this.level) {
        const all = this.coins[0] * r + this.coins[1], move = shareAt(level, way.step, way.shape) * all - this.coins[0] * r;
        if (Math.abs(move) > all * 0.004) { const sum = move > 0 ? Math.min(move, this.coins[1]) : Math.min(-move, this.coins[0] * r); if (move > 0) this.coins = [this.coins[0] + sum * (1 - cost) / r, this.coins[1] - sum]; else this.coins = [Math.max(0, this.coins[0] - sum / r), this.coins[1] + sum * (1 - cost)]; this.spent += sum * cost * A; this.swaps += 1; this.note({ t, kind: move > 0 ? "buy" : "sell", sum: sum * A, coins: [sum / r, sum], price: r }); }
        this.level = level;
      }
    }
    if (day !== this.day) { this.day = day; this.mark(t); }
  }
  save() { const { dollars, from, coins, usd, level, inside, day, spent, swaps, exits, deals, track, price } = this; return { dollars, from, coins, usd, level, inside, day, spent, swaps, exits, deals, track, price }; }
  view() {
    if (!this.from) return { dollars: null }; const [P, A] = this.price, now = this.worth(), hold = this.hold();
    // equal: how many of both these dollars would be now; back: what they would be worth at the prices of the first day.
    const equal = [now / 2 / P, now / 2 / A]; return { dollars: this.dollars, from: this.from, coins: this.coins, usd: this.usd, inside: this.inside, now, hold, times: now / hold, equal, prices: [P, A], spent: this.spent, swaps: this.swaps, exits: this.exits, deals: this.deals.slice(-14).reverse() };
  }
}
/** What was known on each day of the pair's candles: c is ATLAS for one POLIS, v is dollars for one ATLAS. */
export function knowledge(candles, middles) {
  const days = [], ratio = [], index = []; for (const k of candles) { const d = Math.floor((k.t + 9e5) / 864e5), x = both(k.c * k.v, k.v); if (days.at(-1) !== d) { days.push(d); ratio.push(k.c); index.push(x); } else { ratio[ratio.length - 1] = k.c; index[index.length - 1] = x; } }
  const mids = middles(ratio), sums = [0]; for (const x of index) sums.push(sums.at(-1) + x); const at = new Map(days.map((d, i) => [d, i]));
  // For a moment of the day d everything up to the day before it is finished.
  return (t, n) => { const d = Math.floor(t / 864e5); let i = at.get(d); if (i === undefined) { i = days.length; while (i && days[i - 1] >= d) i -= 1; } i -= 1; return i < 0 ? { mid: null, last: null, mean: null } : { mid: mids[i], last: index[i], mean: i + 1 >= n ? (sums[i + 1] - sums[i + 1 - n]) / n : null }; };
}
export { WIDE };
