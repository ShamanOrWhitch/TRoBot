/* How often is the trend of the days right? After every day of the ten coins: was the price a week later where the trend
   pointed, and how far did it go when it was right and when it was wrong. Printed for core/odds.mjs. */
import { fileURLToPath } from "node:url";
import { compass } from "../core/engine.mjs";
import { History, gather } from "../core/history.mjs";
import { COINS } from "./history.mjs";
export function sky() {
  const h = new History(fileURLToPath(new URL("../data/history", import.meta.url))), out = { up: [], down: [] };
  for (const s of COINS) { const d = gather(h.candles(s), 864e5); let old; d.forEach((k, i) => { const c = compass(d.slice(Math.max(0, i - 200), i + 1), 0.8, old); old = c.mode; if (d[i + 7] && out[c.mode]) out[c.mode].push((d[i + 7].c / k.c - 1) * (c.mode === "up" ? 1 : -1) * 100); }); }
  const mean = (l) => Number((l.reduce((a, x) => a + x, 0) / l.length).toFixed(1)); return Object.fromEntries(Object.entries(out).map(([k, l]) => { const a = l.filter((x) => x > 0), b = l.filter((x) => x <= 0); return [k, { hit: Math.round(a.length / l.length * 100), win: mean(a), lose: mean(b), of: l.length }]; }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(sky()));
