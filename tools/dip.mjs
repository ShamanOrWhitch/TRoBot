/* Buying the crash: a coin that has fallen by a third in three days is bought at the close of the day and sold when the
   three days are no longer that bad. The rule was chosen on 2021-2023 and has then held on 2024-2026. Here it is lived
   as an account: a few places, each worth lever * money / places, a stop, the smallest orders of the exchange. */
import { fileURLToPath } from "node:url";
import { NEW, OLD, day, load } from "./forge.mjs";
export const RULE = { drop: 0.3, span: 3, places: 4, top: 100, stop: 0.25, hold: 30 };
const COST = 0.00055 + 0.001;   // after a crash the book is thin: one side costs more than usual
export function events(m, g) {
  const { drop, span, top } = { ...RULE, ...g };
  return Array.from({ length: m.D }, (_, i) => i < 90 ? [] : m.coins.flatMap((c, n) => m.rank[n][i] < top && c.c[i] / c.c[i - span] - 1 < -drop ? [n] : []).sort((a, b) => m.rank[a][i] - m.rank[b][i]));
}
export function dip(m, ev, from, to, { money = 20, lever = 1, goal = Infinity, floor = 0, every = null, ...g } = {}) {
  const { drop, span, places, stop, hold } = { ...RULE, ...g }, held = new Map(), trades = []; let e = money, peak = e, fall = 0, busy = 0, twice = 0;
  for (let i = from; i < to; i += 1) {
    let low = e, now = e;
    for (const [n, p] of held) {
      const c = m.coins[n], end = (price, why) => { const r = price / p.price - 1 - 2 * COST - p.paid; e += p.worth * r; trades.push({ s: c.symbol, i, r, days: i - p.at, why }); held.delete(n); };
      p.paid += c.f[i] || 0; if (!(c.c[i] > 0)) { end(c.c[i - 1] * 0.97, "dead"); continue; }
      const cut = p.price * (1 - stop); if (stop && c.l[i] <= cut) { end(Math.min(cut, c.o[i]) * 0.99, "stop"); continue; }
      low += p.worth * (c.l[i] / p.price - 1); now += p.worth * (c.c[i] / p.price - 1);
      if (c.c[i] / c.c[i - span] - 1 >= -drop || i - p.at >= hold) end(c.c[i], "out");
    }
    if (low < 1) return { end: "zero", days: i - from + 1, money: 0, fall: 1, trades, twice };
    if (held.size) busy += 1; now = e; for (const [n, p] of held) now += p.worth * (m.coins[n].c[i] / p.price - 1); peak = Math.max(peak, now); fall = Math.max(fall, 1 - Math.min(now, low) / peak); if (!twice && now >= 2 * money) twice = i - from + 1;
    if (every) every(i, now); if (now >= goal) return { end: "goal", days: i - from + 1, money: now, fall, trades, twice }; if (now <= money * floor) return { end: "half", days: i - from + 1, money: now, fall, trades, twice };
    for (const n of ev[i]) { if (held.size >= places || held.has(n)) continue; const c = m.coins[n], price = c.c[i], qty = Math.floor(now * lever / places / price / c.step + 1e-9) * c.step; if (qty < c.min || qty * price < 5) continue; held.set(n, { price, worth: qty * price, at: i, paid: 0 }); }
  }
  let x = e; for (const [n, p] of held) x += p.worth * (m.coins[n].c[to - 1] / p.price - 1); return { end: "time", days: to - from, money: x, fall, trades, busy: busy / (to - from), twice };
}
export const mean = (l) => l.reduce((a, x) => a + x, 0) / (l.length || 1);
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const m = load(), pc = (x, d = 0) => (x * 100).toFixed(d).padStart(5) + "%", parts = [["2021-23", ...OLD.map(day)], ["2024-26", ...NEW.map(day)]];
  const row = (name, g) => { const ev = events(m, g); console.log(name.padEnd(26), parts.map(([p, a, b]) => { const r = dip(m, ev, a, Math.min(b, m.D), { money: 1e4, ...g }), y = (Math.min(b, m.D) - a) / 365, w = r.trades; return `${p}: в год ${pc((r.money / 1e4) ** (1 / y) - 1)} просадка ${pc(r.fall)} сделок/год ${(w.length / y).toFixed(0).padStart(3)} верных ${pc(mean(w.map((t) => t.r > 0 ? 1 : 0)))} средняя ${pc(mean(w.map((t) => t.r)), 1)} худшая ${pc(Math.min(...w.map((t) => t.r)))}`; }).join(" | ")); };
  row("как есть", {}); for (const stop of [0, 0.1, 0.15, 0.35, 0.5]) row("стоп " + stop, { stop }); for (const drop of [0.2, 0.25, 0.35, 0.4]) row("падение " + drop, { drop }); for (const span of [1, 2, 5, 7]) row("дней " + span, { span }); for (const places of [2, 3, 6, 10]) row("мест " + places, { places }); for (const top of [30, 60, 200]) row("монет " + top, { top }); for (const hold of [1, 2, 3, 5]) row("держать до " + hold, { hold });
}
