/* The robot that needs nobody's computer (the owner, 29.12.2026: "it must lie on my site and work by itself… let it look every fifteen
   minutes"). It is woken with fresh quarters of an hour, lives through every one of them since it was last awake, exactly as the time
   machine does, and falls asleep again. If it was not woken for a day, it lives through that day: nothing is skipped and nothing is done
   twice, because the hour up to which it has lived is a part of the game. */
import { pour } from "./flow.mjs"; import { revive } from "./purse.mjs"; import { Replay, prepare } from "./replay.mjs"; import { isPair, isSymbol } from "./pair.mjs"; import { coinOf } from "./hands.mjs"; import { BASE } from "./history.mjs";
export const ROOM = 62 * 864e5;   // three hundred candles of four hours want fifty days
/** saved: { config, coins, brokers…, at }; market(symbol) -> { bars: quarters without holes, days, rules } or null; now: the hour of the market.
    -> { saved, lived: quarters, trades, note } */
export function shift(saved, market, now = Date.now(), most = 2000) {
  if (saved?.config?.running !== true) return { saved, lived: 0, trades: 0, note: null };
  const kept = saved.config.levels, tame = { ...saved, brokers: Object.fromEntries(Object.entries(saved.brokers || {}).filter(([s, b]) => isSymbol(coinOf(s)) && b && Array.isArray(b.orders) && Array.isArray(b.fills)).slice(0, 96).map(([s, b]) => [s, { ...b, orders: b.orders.slice(0, 80), fills: b.fills.slice(-200) }])) };
  const p = revive(tame, () => {}, { levels: "chart" }), bad = new Set(), lives = new Map(); if (isPair(p.c.symbol)) return { saved, lived: 0, trades: 0, note: "Пара POLIS/ATLAS на сайте пока не играет" };
  const data = new Map(), of = (s) => { if (!data.has(s)) { const m = market(s); data.set(s, m?.bars?.length > 200 && m.rules ? { x: prepare(m.bars, p.c.tf, m.days), rules: m.rules, funding: m.bars.filter((k) => k.t % 288e5 === 0).map((k) => [k.t, 1e-4]) } : null); if (!data.get(s)) bad.add(s.replace("USDT", "")); } return data.get(s); };
  const life = (s, e, t) => { const old = lives.get(s); if (old?.engine === e) return old; const d = of(coinOf(s)); if (!d) return null; const r = new Replay(d.x, {}, { from: t, rules: d.rules, funding: d.funding, engine: e }); lives.set(s, r); return r; };
  const ends = [...p.engines.keys()].map((s) => of(coinOf(s))?.x.candles.at(-1)?.t).filter(Boolean), end = ends.length ? Math.min(now, Math.min(...ends) + BASE) : 0, before = trades(p);
  let t = Math.ceil((Number(saved.at) || now) / BASE) * BASE, lived = 0; const first = Math.max(0, ...[...data.values()].filter(Boolean).map((d) => d.x.candles[0].t)); if (t < first) t = first;
  for (; t + BASE <= end && lived < most; t += BASE, lived += 1) {
    for (const [s, e] of [...p.engines]) { const r = life(s, e, t); if (!r) continue; while (r.now !== undefined && r.now < t) r.i += 1; if (r.now === t) r.step(); }
    p.sweep(t); if (!p.c.running && ![...p.engines.values()].some((e) => e.broker.orders.length)) { t += BASE; lived += 1; break; }
  }
  const out = p.save(); out.config = { ...out.config, levels: kept || "both" }; out.at = lived ? t : saved.at || now;
  return { saved: out, lived, trades: Math.max(0, trades(p) - before), note: bad.size ? "Нет цен: " + [...bad].join(", ") : null };
}
const trades = (p) => [...p.engines.values()].reduce((n, e) => n + (e.broker.next || 0), 0);
/** The whole game of a cabinet: the coins of the exchange, and POLIS with ATLAS beside them. */
export function shiftAll(saved, market, pair, now = Date.now()) {
  const a = shift(saved, market, now), b = saved?.flow?.config?.running === true ? pour(saved.flow, pair(), now) : { saved: saved?.flow, lived: 0 };
  return { ...a, lived: a.lived + b.lived, saved: b.lived ? { ...a.saved, flow: b.saved, flowOn: saved.flowOn } : a.lived && saved.flow ? { ...a.saved, flow: saved.flow, flowOn: saved.flowOn } : a.saved };
}
/** Two rows of candles into one: sorted, no hour twice, the newer telling wins; holes are filled with the last price, for the exchange was silent. */
export function join(old, fresh, step, keep = Infinity) {
  const m = new Map(); for (const k of [...old, ...fresh]) if (k && k.t % step === 0 && [k.o, k.h, k.l, k.c].every((x) => x > 0 && Number.isFinite(x)) && k.h >= k.l && k.v >= 0) m.set(k.t, k);
  const l = [...m.values()].sort((a, b) => a.t - b.t), out = []; for (const k of l) { while (out.length && out.at(-1).t + step < k.t) { const c = out.at(-1).c; out.push({ t: out.at(-1).t + step, o: c, h: c, l: c, c, v: 0 }); } out.push(k); } return keep === Infinity ? out : out.filter((k) => k.t >= out.at(-1).t - keep);
}
