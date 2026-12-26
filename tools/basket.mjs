/* How to make the falls of the basket smaller. The autopilot (average of 32 days, up and down) on daily candles, all coins
   as one purse, and several guards over it. Every guard is compared with the plain answer "give it less money": a guard that
   only earns less and falls less is worth nothing, so what counts is the year against the fall.
   Only the old part, in two halves. A guard is taken when it is better in both, for ten coins and for the bot's five; none was
   (26.12.2026), so the exam has not been spent on it. */
import { fileURLToPath } from "node:url";
import { History, gather } from "../core/history.mjs";
import { compass } from "../core/engine.mjs";
import { BASKET } from "../core/purse.mjs";
import { COINS } from "./history.mjs";
import { FROM, SPLIT, dir } from "./lab.mjs";
const DAY = 864e5, SENSES = [0.6, 0.7, 0.8, 0.9, 1], COST = 0.0011, h = new History(dir);
const all = COINS.filter((s) => h.has(s)).map((s) => {
  const days = gather(h.candles(s), DAY), pay = new Map(); for (const [t, r] of h.info(s).funding) { const k = Math.floor(t / DAY); pay.set(k, (pay.get(k) || 0) + r); }
  const ways = Object.fromEntries(SENSES.map((sense) => { let old; return [sense, days.map((_, i) => { const c = compass(days.slice(Math.max(0, i - 201), i + 1), sense, old); old = c.mode; return { side: c.mode === "up" ? 1 : c.mode === "down" ? -1 : 0, share: c.share }; })]; }));
  return { s, days, ways, pay, at: new Map(days.map((k, i) => [k.t, i])) };
});
// The usual reach in a year of the basket as it stands now: the coins together, not each for itself.
function reach(coins, hold, t, span) {
  const r = []; for (let d = 1; d <= span; d += 1) { let x = 0; coins.forEach((c, n) => { const i = c.at.get(t - d * DAY); if (i > 0) x += hold[n] * Math.log(c.days[i].c / c.days[i - 1].c); }); r.push(x); }
  return Math.sqrt(r.reduce((a, x) => a + x * x, 0) / span * 365);
}
/* g: size - part of the money; trim - a coin that begins to jump more gives money back; calm - the reach of the whole basket
   that is allowed; brake: [fall from the top, part of the money left while it lasts]; net - the most money on one side;
   mix - several speeds of the autopilot at once, each with an equal part, instead of the one of 32 days. */
export function live(coins, from, to, g = {}) {
  // Every speed of every coin is a leg of its own; a coin's money is its legs together.
  const mix = g.mix || [0.8], N = coins.length * mix.length, legs = coins.map(() => mix.map(() => 0)), base = coins.map(() => 0), pos = coins.map(() => 0); let e = 1, top = 1, fall = 0, turn = 0, q = 0, s = 0, n = 0;
  for (let t = from; t < to; t += DAY) {
    const was = e;
    coins.forEach((c, k) => {
      const i = c.at.get(t); if (!(i > 0)) return;
      mix.forEach((sense, m) => { const w = c.ways[sense][i - 1], want = w.side * w.share / N * (g.size || 1), had = legs[k][m]; if (Math.sign(had) !== w.side || g.trim && Math.abs(want) < Math.abs(had) * g.trim) legs[k][m] = want; });
      base[k] = legs[k].reduce((a, x) => a + x, 0);
    });
    let f = 1; if (g.calm) f = Math.min(1, g.calm / (reach(coins, base, t, g.span || 30) || 1e-9));
    if (g.net) f = Math.min(f, g.net / (Math.abs(base.reduce((a, x) => a + x, 0)) || 1e-9));
    if (g.brake && (top - e) / top > g.brake[0]) f *= g.brake[1];
    coins.forEach((c, k) => {
      const i = c.at.get(t); if (!(i > 0)) return; const want = base[k] * f;
      // Small changes are not worth the commission.
      if (Math.sign(want) !== Math.sign(pos[k]) || Math.abs(want - pos[k]) > Math.abs(pos[k]) * 0.2) { turn += Math.abs(want - pos[k]); e -= Math.abs(want - pos[k]) * COST; pos[k] = want; }
      const d = c.days[i]; e += pos[k] * (d.c / d.o - 1) - pos[k] * (c.pay.get(Math.floor(t / DAY)) || 0);
      // The bot holds coins, not dollars: what is held grows and shrinks with the price.
      pos[k] *= d.c / d.o; legs[k] = legs[k].map((x) => x * d.c / d.o);
    });
    top = Math.max(top, e); fall = Math.max(fall, (top - e) / top); s += e - was; q += (e - was) ** 2; n += 1;
  }
  return { year: (e - 1) / (to - from) * 365 * DAY, fall, sharp: s / n / Math.sqrt(q / n - (s / n) ** 2) * Math.sqrt(365), turn: turn / n * 365 };
}
export const GUARDS = [["как есть", {}], ...[0.75, 0.5].map((size) => ["денег " + size, { size }]), ...[0.9, 0.7, 0.5].map((trim) => ["возврат " + trim, { trim }]),
  ...[0.3, 0.25, 0.2, 0.15].flatMap((calm) => [20, 30, 60].map((span) => [`размах корзины ${calm} за ${span}`, { calm, span }])),
  ...[0.4, 0.3, 0.2].map((net) => ["в одну сторону " + net, { net }]), ...[[0.1, 0.5], [0.15, 0.5], [0.2, 0.5], [0.1, 0], [0.15, 0.25]].map((brake) => [`тормоз ${brake[0]} оставить ${brake[1]}`, { brake }]),
  ["скорости 50 и 20 дней", { mix: [0.6, 1] }], ["скорости 50, 32, 20", { mix: [0.6, 0.8, 1] }], ["все пять скоростей", { mix: SENSES }]];
const pc = (x) => (x * 100).toFixed(0).padStart(4) + "%";
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const five = all.filter((c) => BASKET.includes(c.s)), MID = Date.UTC(2024, 3, 1), rate = (r) => r.year / r.fall;
  const cells = [[all, FROM, MID], [all, MID, SPLIT], [five, FROM, MID], [five, MID, SPLIT]], plain = cells.map((c) => rate(live(...c)));
  console.log("Старая часть. Год и просадка целиком, потом год/просадка по половинам: 10 монет 1 и 2, корзина бота 1 и 2. Лучше - во скольких из четырёх обошло «как есть»");
  for (const [n, g] of GUARDS) {
    const r = cells.map((c) => rate(live(...c, g))), a = live(all, FROM, SPLIT, g), b = live(five, FROM, SPLIT, g);
    console.log(n.padEnd(30), "10 монет", pc(a.year), pc(a.fall), "| корзина", pc(b.year), pc(b.fall), "|", r.map((x) => x.toFixed(2).padStart(5)).join(" "), "| лучше", r.filter((x, k) => x > plain[k] + 1e-9).length);
  }
}
