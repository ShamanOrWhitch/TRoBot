import { ticksOf } from "./orca.mjs";
/* Where the volumes are (the owner: "look at the levels where more volume appears, and place yourself there"). For each line
   of the grid: how much stands in the pools of Orca, told in ATLAS, and how much has been changed there in the last months. */
const SPAN = 88, u128 = (b, o) => b.readBigUInt64LE(o) + (b.readBigUInt64LE(o + 8) << 64n), i128 = (b, o) => { const x = u128(b, o); return x >> 127n ? x - (1n << 128n) : x; };
/** The used ticks of one table: [tick, how the liquidity changes when the price goes up through it]. */
export function netOf(b, step) { const start = b.readInt32LE(8), out = []; if (b.length === 9988) { for (let i = 0; i < SPAN; i += 1) { const o = 12 + i * 113; if (b[o]) out.push([start + i * step, i128(b, o + 1)]); } return out; } let o = 60; for (let i = 0; i < SPAN && o < b.length; i += 1) { if (b[o] === 1) { out.push([start + i * step, i128(b, o + 1)]); o += 113; } else o += 1; } return out; }
/** How much stands between the lines, in ATLAS. L, now: the liquidity and the tick of this moment. lines: prices, rising. */
export function standing(net, L, now, lines, unit = 1) {
  const ticks = [...net].sort((a, b) => a[0] - b[0]), tick = (p) => Math.log(p / unit) / Math.log(1.0001), root = (t) => 1.0001 ** (t / 2), out = new Array(lines.length - 1).fill(0), edges = [-Infinity, ...ticks.map((x) => x[0]), Infinity], at = []; let i = edges.findIndex((e, k) => now >= e && now < edges[k + 1]); at[i] = Number(L);
  let v = BigInt(L); for (let k = i + 1; k < edges.length - 1; k += 1) { v += ticks[k - 1][1]; at[k] = Number(v); } v = BigInt(L); for (let k = i - 1; k >= 0; k -= 1) { v -= ticks[k][1]; at[k] = Number(v); }
  for (let n = 0; n < out.length; n += 1) { const lo = tick(lines[n]), hi = tick(lines[n + 1]); for (let k = 0; k < edges.length - 1; k += 1) { const a = Math.max(lo, edges[k]), b = Math.min(hi, edges[k + 1]); if (b <= a || !(at[k] > 0)) continue; const mid = Math.min(b, Math.max(a, now)); out[n] += at[k] * ((root(mid) - root(a)) + (1 / root(mid) - 1 / root(b)) * root(a) * root(b)); } }
  return out;
}
export async function levels({ rpc, ask, pools, lines, trades }) {
  const stand = new Array(lines.length - 1).fill(0), traded = new Array(lines.length - 1).fill(0);
  for (const pool of pools) { const q = await ask("/pools/" + pool), step = q.tickSpacing, dec = q.tokenB.decimals, wide = SPAN * step, first = (p) => Math.floor(Math.log(p) / Math.log(1.0001) / wide) * wide, keys = []; for (let t = first(lines[0]); t <= first(lines.at(-1)); t += wide) keys.push(ticksOf(pool, t, step)); const net = []; for (let k = 0; k < keys.length; k += 100) for (const v of (await rpc("getMultipleAccounts", [keys.slice(k, k + 100), { encoding: "base64" }])).value) if (v) net.push(...netOf(Buffer.from(v.data[0], "base64"), step)); standing(net, BigInt(q.liquidity), q.tickCurrentIndex, lines).forEach((x, i) => { stand[i] += x / 10 ** dec; }); }
  for (const [price, sum] of await trades().catch(() => [])) { const i = lines.findIndex((p, k) => price >= p && price < lines[k + 1]); if (i >= 0) traded[i] += sum; }
  return { stand, traded };
}
/** The trades of a pool hour by hour, as far back as the open archive of GeckoTerminal gives them: [price, ATLAS, the hour, the price at its end]. */
export async function hoursOf(pool, { net = globalThis.fetch, pages = 4, pause = 3000 } = {}) {
  const out = []; let before = ""; for (let i = 0; i < pages; i += 1) { const r = await net(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${pool}/ohlcv/hour?aggregate=1&limit=1000&currency=token${before}`, { signal: AbortSignal.timeout(20000) }); if (!r.ok) break; const l = (await r.json()).data.attributes.ohlcv_list; if (!l.length) break; for (const h of l) out.push([(h[2] + h[3] + 2 * h[4]) / 4, h[5], h[0] * 1000, h[4]]); before = "&before_timestamp=" + l.at(-1)[0]; await new Promise((ok) => setTimeout(ok, pause)); }
  return out;
}
