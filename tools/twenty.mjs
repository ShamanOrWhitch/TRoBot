/* The owner's purse: 20 dollars that should become 100. The autopilot (average of 32 days, up and down) with leverage, on
   every start day of 2023-2026, for a year. The money is put in again as it grows. A candle that goes far enough against
   the position takes it all: liquidation. Orders under 5 USDT are not taken. */
import { fileURLToPath } from "node:url";
import { History, gather } from "../core/history.mjs";
import { compass } from "../core/engine.mjs";
import { COINS } from "./history.mjs";
const h = new History(fileURLToPath(new URL("../data/history", import.meta.url))), DAY = 864e5, COST = 0.0011, FROM = Date.UTC(2023, 0, 1);
const all = COINS.filter((s) => h.has(s)).map((s) => {
  const days = gather(h.candles(s), DAY), pay = new Map(); for (const [t, r] of h.info(s).funding) { const k = Math.floor(t / DAY); pay.set(k, (pay.get(k) || 0) + r); }
  let old = null; const way = days.map((_, i) => { const c = compass(days.slice(Math.max(0, i - 201), i + 1), 0.8, old); old = c.mode; return c; });
  return { s, at: new Map(days.map((k, i) => [k.t, i])), days, way, pay };
});
export function life(coins, start, lever, { from = 20, goal = 100, span = 365 } = {}) {
  let money = from; const pos = coins.map(() => 0);
  for (let d = 0; d < span; d += 1) {
    const t = start + d * DAY; let profit = 0, worst = 0, used = 0;
    coins.forEach((x, n) => {
      const i = x.at.get(t); if (i === undefined || i < 1) return;
      const k = x.days[i], w = x.way[i - 1], side = w.mode === "up" ? 1 : w.mode === "down" ? -1 : 0, size = side * money / coins.length * lever * w.share, now = Math.abs(size) >= 5 ? size : 0;
      profit += now * (k.c / k.o - 1) - Math.abs(now - pos[n]) * (Math.sign(now) !== Math.sign(pos[n]) || Math.abs(now - pos[n]) > Math.abs(pos[n]) * 0.15 ? COST : 0) - now * (x.pay.get(Math.floor(t / DAY)) || 0);
      worst += now * ((now > 0 ? k.l : k.h) / k.o - 1); used += Math.abs(now); pos[n] = now;
    });
    if (money + worst <= used * 0.01) return { end: "zero", days: d + 1, money: 0 };
    money += profit;
    if (money >= goal) return { end: "goal", days: d + 1, money };
    if (money < 5) return { end: "zero", days: d + 1, money };
  }
  return { end: "time", days: span, money };
}
const starts = []; for (let t = FROM; t < Date.now() - 366 * DAY; t += 3 * DAY) starts.push(t);
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
console.log("Стартов", starts.length, "· цель 100 из 20 за год · из ста попыток:");
for (const [name, sets] of [["одна монета", all.map((x) => [x])], ["три монеты", all.map((x, i) => [x, all[(i + 3) % all.length], all[(i + 6) % all.length]])]]) for (const lever of [1, 2, 3, 5, 10]) {
  const r = sets.flatMap((c) => starts.map((t) => life(c, t, lever))), pc = (e) => (r.filter((x) => x.end === e).length / r.length * 100).toFixed(0).padStart(3), got = r.filter((x) => x.end === "goal").map((x) => x.days);
  console.log(name.padEnd(12), "плечо", String(lever).padStart(2), "| стало 100:", pc("goal"), "| ноль:", pc("zero"), "| ни то ни сё:", pc("time"), "(осталось обычно $" + (mid(r.filter((x) => x.end === "time").map((x) => x.money)) ?? 0).toFixed(0) + ")", got.length ? "| дней до 100: " + mid(got) : "");
}
