/* A whale against our short (the owner, 31.12.2026: "a strong buyer has come up, stand beside him at once"). A quarter of an hour in which so many times more was bought than
   usual and which closed near its top, while the days go down. A long is taken at its close: does it earn, fees counted? node tools/whale.mjs */
import { History } from "../core/history.mjs";
const h = new History("data/history"), COINS = ["XRP", "SOL", "DOGE", "ETC", "ADA", "BTC", "ETH", "LTC", "OP", "CHZ"].map((x) => x + "USDT").filter((s) => h.has(s)), FEE = 0.0011 + 0.0003, H = 4;
const parts = [["2022-08…2024-06", 0, Date.parse("2024-07-01")], ["2024-07…2025-06", Date.parse("2024-07-01"), Date.parse("2025-07-01")], ["2025-07…2026-12", Date.parse("2025-07-01"), Infinity]];
const seen = {};
for (const s of COINS) {
  const C = h.candles(s); let v = 0, slow = 0; const N = 96 * 32; let sum = 0;
  for (let i = 0; i < C.length; i += 1) {
    const k = C[i]; sum += k.c; if (i >= N) sum -= C[i - N].c; const usual = v / 96, down = i > N && k.c < sum / N, big = usual > 0 ? k.v / usual : 0, body = k.h > k.l ? (k.c - k.l) / (k.h - k.l) : 0;
    if (i > N && down && k.c > k.o && body > 0.6 && big >= 3) {
      const at = k.c, low = Math.min(k.l, C[i - 1].l), risk = Math.max(0.004, 1 - low * 0.999 / at), w = big >= 10 ? 10 : big >= 6 ? 6 : 3;
      for (const [name, stop, goal, hold] of [["стоп под китом, цель 1:1", risk, risk, 24], ["стоп под китом, цель 1:2", risk, 2 * risk, 48], ["стоп 3%, цель 3%", 0.03, 0.03, 48], ["стоп 5%, держать сутки", 0.05, 9, 24]]) {
        let end = null; for (let j = i + 1; j < Math.min(C.length, i + 1 + hold * H) && end === null; j += 1) { if (C[j].l <= at * (1 - stop)) end = -stop; else if (C[j].h >= at * (1 + goal)) end = goal; else if (j === i + hold * H) end = C[j].c / at - 1; }
        if (end === null) continue; const p = parts.findIndex(([, a, b]) => k.t >= a && k.t < b); for (const m of [3, 6, 10]) if (w >= m) { const x = (seen[name + "|" + m] ||= [[0, 0, 0], [0, 0, 0], [0, 0, 0]])[p]; x[0] += 1; x[1] += end - FEE; if (end > FEE) x[2] += 1; }
      }
    }
    v += k.v; if (i >= 96) v -= C[i - 96].v;
  }
}
for (const [key, l] of Object.entries(seen)) { const [name, m] = key.split("|"); console.log(("×" + m).padEnd(4), name.padEnd(28), l.map(([n, x, w]) => `${String(n).padStart(5)} раз ${(x / (n || 1) * 100).toFixed(2).padStart(6)}% в плюс ${(w / (n || 1) * 100).toFixed(0)}%`).join(" | ")); }
const X = await (await fetch("https://api.bybit.com/v5/market/kline?category=linear&symbol=XRPUSDT&interval=15&limit=200")).json(), L = X.result.list.map((k) => k.map(Number)).reverse(); let u = 0; for (let i = 0; i < L.length; i += 1) { const k = L[i]; if (i >= 96) { const big = k[5] / (u / 96); if (k[0] > Date.now() - 14 * 36e5 && big > 1.8 && k[4] > k[1]) console.log("сегодня", new Date(k[0]).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }), "покупка ×" + big.toFixed(1), k[1], "→", k[4]); } u += k[5]; if (i >= 96) u -= L[i - 96][5]; }
