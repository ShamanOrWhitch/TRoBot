/* Daily candles and funding of every USDT coin Bybit has ever had, the dead ones too: a laboratory that knows only the
   coins that lived flatters every rule. node tools/daily.mjs; TROBOT_DAILY says where they lie. No key is needed. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Bybit } from "../core/bybit.mjs";
export const DAY = 864e5, dailyDir = process.env.TROBOT_DAILY || fileURLToPath(new URL("../data/daily", import.meta.url));
const api = new Bybit(), again = async (f, n = 6) => { for (let i = 1; ; i += 1) try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise((r) => setTimeout(r, 800 * i)); } };
export async function coins() {
  const out = [];
  for (const status of ["Trading", "Closed"]) { let cursor = ""; do { const r = await again(() => api.read("/v5/market/instruments-info", { category: "linear", status, limit: 1000, ...(cursor ? { cursor } : {}) })); for (const x of r.list) if (/^[A-Z0-9]+USDT$/.test(x.symbol) && x.contractType === "LinearPerpetual") out.push({ symbol: x.symbol, born: +x.launchTime, dead: status === "Closed" ? +x.deliveryTime || 0 : 0, step: +x.lotSizeFilter.qtyStep, min: +x.lotSizeFilter.minOrderQty, tick: +x.priceFilter.tickSize, lever: +x.leverageFilter.maxLeverage }); cursor = r.nextPageCursor; } while (cursor); }
  return out;
}
async function pool(list, n, f) { const q = [...list]; let done = 0; await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = q.shift());) { try { await f(x); } catch (e) { console.log(x.symbol, e.message); } if (++done % 100 === 0) console.log(done, "/", list.length); } })); }
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(dailyDir, { recursive: true });
  const awake = setInterval(() => {}, 1000);   // a waiting answer alone does not keep node alive
  const list = await coins(), now = Math.floor(Date.now() / DAY) * DAY; writeFileSync(join(dailyDir, "coins.json"), JSON.stringify(list)); console.log("coins", list.length);
  await pool(list, 8, async (c) => {
    const path = join(dailyDir, c.symbol + ".json"); if (existsSync(path)) return;
    const bars = [], end = c.dead || now;
    for (let t = Math.floor(c.born / DAY) * DAY; t < end; t += 1000 * DAY) { const r = await again(() => api.read("/v5/market/kline", { category: "linear", symbol: c.symbol, interval: "D", start: t, end: Math.min(end, t + 1000 * DAY) - 1, limit: 1000 })); bars.push(...r.list.reverse().map((k) => [+k[0], +k[1], +k[2], +k[3], +k[4], +k[6]])); }
    writeFileSync(path, JSON.stringify({ bars: bars.filter((k) => k[0] < now) }));
  });
  // Funding only for coins that were ever worth trading.
  const big = list.filter((c) => { try { const { bars, pay } = JSON.parse(readFileSync(join(dailyDir, c.symbol + ".json"), "utf8")); return !pay && bars.length > 60 && [...bars.map((k) => k[5])].sort((a, b) => b - a)[30] > 2e7; } catch { return false; } });
  console.log("funding for", big.length);
  await pool(big, 8, async (c) => {
    const path = join(dailyDir, c.symbol + ".json"), d = JSON.parse(readFileSync(path, "utf8")), pay = {}; let to = c.dead || now; const from = d.bars[0][0];
    while (to > from) { const l = await again(() => api.funding(c.symbol, from, to)); for (const [t, r] of l) { const k = Math.floor(t / DAY); pay[k] = (pay[k] || 0) + r; } if (l.length < 200) break; to = Math.min(...l.map((x) => x[0])) - 1; }
    d.pay = pay; writeFileSync(path, JSON.stringify(d));
  });
  clearInterval(awake);
}
