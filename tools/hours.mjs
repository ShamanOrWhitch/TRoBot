/* Is there a good hour? The owner: 3:20 and 4:20, Israel time, are the best to buy and to sell. Every quarter of an hour of
   the day by the clock of Israel: how far the price goes in the next two hours, where to, and whether a move of the hour
   before goes on or turns back. */
import { fileURLToPath } from "node:url";
import { History } from "../core/history.mjs";
import { COINS } from "./history.mjs";
const h = new History(fileURLToPath(new URL("../data/history", import.meta.url))), fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hourCycle: "h23" }), SPLIT = Date.UTC(2025, 6, 1), shift = new Map();
const slotOf = (t) => { const hour = Math.floor(t / 36e5); if (!shift.has(hour)) shift.set(hour, Number(fmt.format(hour * 36e5))); return shift.get(hour) * 4 + Math.floor(t % 36e5 / 9e5); };
const rows = [0, 1].map(() => Array.from({ length: 96 }, () => new Map())), N = 8;
for (const s of COINS) { const ks = h.candles(s); for (let i = 200; i < ks.length - N; i += 1) { const k = ks[i], p = k.t < SPLIT ? 0 : 1, m = rows[p][slotOf(k.t)], day = Math.floor(k.t / 864e5), next = ks[i + N - 1].c / k.o - 1, before = k.o / ks[i - 4].o - 1; let hi = k.h, lo = k.l; for (let j = i; j < i + N; j += 1) { hi = Math.max(hi, ks[j].h); lo = Math.min(lo, ks[j].l); } const x = m.get(day) || [0, 0, 0, 0]; x[0] += 1; x[1] += next; x[2] += (hi - lo) / k.o; x[3] += Math.sign(before) * next; m.set(day, x); } }
// All coins of one day are one case: they move together.
const line = (m) => { const d = [...m.values()].map((x) => [x[1] / x[0], x[2] / x[0], x[3] / x[0]]), stat = (n) => { const a = d.reduce((q, x) => q + x[n], 0) / d.length, v = d.reduce((q, x) => q + (x[n] - a) ** 2, 0) / d.length; return [a * 100, a / Math.sqrt(v / d.length)]; }; return { next: stat(0), reach: stat(1)[0], follow: stat(2) }; };
const all = rows.map((r) => r.map(line)), name = (i) => String(i >> 2).padStart(2, "0") + ":" + String(i % 4 * 15).padStart(2, "0"), usual = all.map((r) => r.reduce((a, x) => a + x.reach, 0) / 96), show = (i) => name(i) + " " + all.map((r, p) => `${p ? "| экзамен" : "старая"}: размах 2 ч ×${(r[i].reach / usual[p]).toFixed(2)}, купить и ждать 2 ч ${r[i].next[0].toFixed(3).padStart(6)}% (${r[i].next[1].toFixed(1)}), вслед за часом ${r[i].follow[0].toFixed(3).padStart(6)}% (${r[i].follow[1].toFixed(1)})`).join(" ");
console.log("Время Израиля. В скобках уверенность: меньше 3 при 96 проверках ничего не значит. Комиссия туда и обратно 0,21%");
for (const i of [13, 14, 17, 18, 61, 62, 65, 66]) console.log(show(i));
for (const [t, f] of [["самые большие ходы", (x) => x.reach], ["лучше всего покупать", (x) => x.next[1]], ["лучше всего продавать", (x) => -x.next[1]], ["ход продолжается", (x) => x.follow[1]], ["ход разворачивается", (x) => -x.follow[1]]]) { console.log("--", t); for (const i of [...Array(96).keys()].sort((a, b) => f(all[0][b]) - f(all[0][a])).slice(0, 4)) console.log(show(i)); }
