import { atr, regime, swings } from "./indicators.mjs";
/* The owner, 2023: gather all coins of the market and choose the one that jumps by about one amplitude and as often as it
   can. turns: how many such jumps; even: how alike they are, 0..1; drift: how far the price went in the end. */
export function rhythm(candles) {
  const a = atr(candles, candles.length - 1); if (!a) return null;
  const points = swings(candles, a * 3), jumps = points.slice(1).map((p, i) => Math.abs(p.price - points[i].price) / points[i].price);
  if (jumps.length < 4) return null;
  const mean = jumps.reduce((x, j) => x + j, 0) / jumps.length, spread = Math.sqrt(jumps.reduce((x, j) => x + (j - mean) ** 2, 0) / jumps.length) / mean;
  const even = Math.max(0, 1 - spread), drift = Math.abs(candles.at(-1).c / candles[0].c - 1), days = (candles.at(-1).t - candles[0].t) / 864e5 || 1;
  return { amplitude: mean, turns: jumps.length / days, even, drift, kind: regime(candles).kind, score: Math.max(0, mean - 0.0015) * 100 * (jumps.length / days) * even / (1 + drift / mean) };
}
// First the money: a coin without turnover cannot be left again.
export function candidates(tickers, { turnover = 5e6, count = 40 } = {}) {
  return tickers.filter((t) => /^[A-Z0-9]+USDT$/.test(t.symbol) && !/(UP|DOWN|[2-5][LS])USDT$/.test(t.symbol) && t.turnover >= turnover && t.ask > 0 && (t.ask - t.bid) / t.ask < 0.001)
    .sort((a, b) => b.turnover - a.turnover).slice(0, count);
}
// btcVsTopBuyNow.py, the owner's first bot: the coin that grew most in a day, or the one right behind it.
export const leaders = (tickers) => candidates(tickers, { count: 1e4 }).sort((a, b) => b.change - a.change).slice(0, 5);
