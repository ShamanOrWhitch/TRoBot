/* The years before the archive: days of every coin from its first one on Binance to 1.06.2022, where the quarters of an hour of Bybit begin.
   Only for the levels and the picture (the owner, 29.12.2026: "there are days lower down there further back"). node tools/years.mjs
   Written to years/COIN.json: { t0, days: [[open, high, low, close, volume], ...] } without holes. */
import { writeFileSync } from "node:fs"; const DAY = 864e5, END = Date.UTC(2022, 5, 1), short = (x) => Number(Number(x).toPrecision(6));
const COINS = ["XRPUSDT", "SOLUSDT", "DOGEUSDT", "ETCUSDT", "ADAUSDT", "BTCUSDT", "ETHUSDT", "LTCUSDT", "CHZUSDT"];
await Promise.all(COINS.map(async (s) => {
  const got = []; for (let t = 0; t < END;) { const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${s}&interval=1d&startTime=${t}&endTime=${END - 1}&limit=1000`); if (!r.ok) throw Error(s + " " + r.status); const l = await r.json(); if (!l.length) break; got.push(...l); t = l.at(-1)[0] + DAY; }
  const t0 = got[0][0], days = []; for (const k of got) { while (t0 + days.length * DAY < k[0]) { const c = days.at(-1)[3]; days.push([c, c, c, c, 0]); } days.push([k[1], k[2], k[3], k[4], k[5]].map(short)); }
  writeFileSync(new URL(`../years/${s}.json`, import.meta.url), JSON.stringify({ t0, days })); console.log(s, new Date(t0).toISOString().slice(0, 10), days.length, "низ", Math.min(...days.map((d) => d[2])));
}));
