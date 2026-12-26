// node tools/ice.mjs [folder of the tape]
// The recorded seconds are given to the same eye the bot has, with several measures of what an iceberg is. For each: how
// many there were, how many were broken, and how far the price went their way after 1, 5, 15 and 60 minutes.
// t: the mean against its own error, one hour of one coin counted as one case, for icebergs come in flocks. Below 2 it may be luck.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { IceEye, LATER } from "../core/ice.mjs";
import { readTape } from "../core/tape.mjs";
const dir = process.argv[2] || process.env.TROBOT_TAPE || fileURLToPath(new URL("../data/tape", import.meta.url));
const kinds = [2, 3, 6].flatMap((times) => [0.1, 0.25, 1].map((part) => ({ times, part, list: [] }))); let seconds = 0;
for (const symbol of readdirSync(dir)) {
  const eyes = kinds.map((k) => new IceEye(symbol, { times: k.times, part: k.part, on: (what, e) => what === "new" && k.list.push(e) }));
  for (const f of readdirSync(join(dir, symbol)).sort()) for (const s of readTape(join(dir, symbol, f))) { seconds += 1; for (const e of eyes) e.second(s.t, s.book, s.trades, s.peak); }
}
console.log((seconds / 3600).toFixed(1), "ч записи по всем монетам. Ход цены в сторону айсберга, %; вход и выход стоят 0,11%");
for (const k of kinds) {
  const cells = LATER.map((m) => {
    const hours = new Map(); for (const e of k.list) if (Number.isFinite(e.after[m])) { const h = e.symbol + Math.floor(e.t / 36e5); if (!hours.has(h)) hours.set(h, []); hours.get(h).push(e.after[m] * 100); }
    const xs = [...hours.values()].map((l) => l.reduce((a, x) => a + x, 0) / l.length), n = xs.length; if (n < 3) return `${m}м —`;
    const mean = xs.reduce((a, x) => a + x, 0) / n, sd = Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1)); return `${m}м ${mean > 0 ? "+" : ""}${mean.toFixed(3)} (t ${(mean / (sd / Math.sqrt(n) || 1)).toFixed(1)}, часов ${n})`;
  });
  const ended = k.list.filter((e) => e.end); console.log(`съел в ${k.times} раз больше показанного, не меньше ${k.part} обычной минуты: ${k.list.length} шт., пробито ${ended.length ? Math.round(100 * ended.filter((e) => e.broken).length / ended.length) : 0}% | ` + cells.join(" | "));
}
