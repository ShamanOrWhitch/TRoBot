// One entry or by steps, a near stop or a far one: the robot's own purse, fees counted. node tools/enter.mjs <from> <to> <name> <patch json>
import { appendFileSync } from "node:fs";
import { History } from "../core/history.mjs";
import { Offline } from "../core/offline.mjs";
const [, , from, to, name, patch] = process.argv, h = new History("data/history"), list = ["XRP", "SOL", "DOGE", "ETC", "ADA"].map((x) => x + "USDT"), F = 100, at = {}, trips = [];
const log = (e) => {
  if (e.event !== "fill" || !e.symbol) return;
  const x = at[e.symbol] ||= { q: 0, p: 0 }; x.q = Number((x.q + (e.side === "Buy" ? 1 : -1) * e.qty).toFixed(6)); x.p += (e.profit || 0) - (e.fee || 0);
  if (Math.abs(x.q) < 1e-6) { trips.push(x.p); x.q = 0; x.p = 0; }
};
const base = { funds: F, mode: "auto", symbol: list[0], rule: true, soft: false, twin: false, knives: 0, buyers: 0, shapes: 0, whole: false, lever: 1, outof: 3, pull: 4, goals: 3, fall: 240, frame: 240, into: 1, under: 1 };
const w = new Offline(h, { coins: list, config: { ...base, ...JSON.parse(patch) }, now: Date.parse(from) }, log, () => {}); w.purse.set({ running: true });
let top = F, fall = 0, n = 0; const end = Date.parse(to), t = Date.now();
while (w.now < end && w.purse.c.running && w.step()) if (++n % 96 === 0) { const e = w.purse.equity(); top = Math.max(top, e); fall = Math.max(fall, 1 - e / top); }
const won = trips.filter((x) => x > 0), lost = trips.filter((x) => x <= 0), mean = (l) => l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0;
const row = `${from.slice(0, 7)}…${to.slice(0, 7)} | ${name.padEnd(34)} | итог ${((w.purse.equity() / F - 1) * 100).toFixed(0).padStart(5)}% | провал ${(-fall * 100).toFixed(0).padStart(4)}% | сделок ${String(trips.length).padStart(4)} | в плюс ${(won.length / (trips.length || 1) * 100).toFixed(0)}% | средний плюс $${mean(won).toFixed(2)}, минус $${mean(lost).toFixed(2)}${w.purse.c.running ? "" : " | СТОП"} | ${Math.round((Date.now() - t) / 1000)} с`;
appendFileSync("data/lab-enter.txt", row + "\n"); console.log(row);
