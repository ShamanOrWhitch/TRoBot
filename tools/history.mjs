// node tools/history.mjs XRPUSDT BTCUSDT ...   puts the history of coins on the disk, or brings it up to today.
import { fileURLToPath } from "node:url";
import { History } from "../core/history.mjs";
export const COINS = ["XRPUSDT", "BTCUSDT", "ETHUSDT", "SOLUSDT", "ETCUSDT", "OPUSDT", "CHZUSDT", "DOGEUSDT", "LTCUSDT", "ADAUSDT"];
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const h = new History(fileURLToPath(new URL("../data/history", import.meta.url)));
  for (const s of process.argv.length > 2 ? process.argv.slice(2) : COINS) { const t = Date.now(), r = await h.update(s); console.log(s, r.candles, "свечей с", new Date(r.from).toISOString().slice(0, 10), "дыр", r.holes, "funding", r.funding, ((Date.now() - t) / 1000).toFixed(0) + " с"); }
}
