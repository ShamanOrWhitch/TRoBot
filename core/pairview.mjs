import { gather } from "./history.mjs";
import { runsOf } from "./couple.mjs";
import { drawn } from "./pair.mjs";
/** The pair as it goes now, for the cabinet: the history and, at its end, the price of this minute. */
export function pairAt(C, knows, rate, tf, now) {
  const r = rate.usd ? rate.usd[0] / rate.usd[1] : null, list = gather(drawn(C.slice(-360 * (tf === 1440 ? 6 : 1))), tf * 60000, true).slice(-360).map((k) => [k.t, k.o, k.h, k.l, k.c]);
  if (r) { const t = Math.floor(now / (tf * 60000)) * tf * 60000, k = list.at(-1); if (k[0] === t) { k[2] = Math.max(k[2], r); k[3] = Math.min(k[3], r); k[4] = r; } else list.push([t, k[4], Math.max(k[4], r), Math.min(k[4], r), r]); } return { tf, candles: list, price: r, at: rate.at, usd: rate.usd, ...runsOf(knows, now) };
}
