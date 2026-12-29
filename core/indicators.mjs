// Candles: { t, o, h, l, c, v }, oldest first.
export const sma = (xs, n) => xs.length < n ? null : xs.slice(-n).reduce((a, x) => a + x, 0) / n;

// Chande Momentum Oscillator, the owner's Pine code: 100 * (ups - downs) / (ups + downs) over n changes.
export function cmo(closes, n = 9) {
  if (closes.length < n + 1) return null;
  let up = 0, down = 0;
  for (let i = closes.length - n; i < closes.length; i += 1) { const d = closes[i] - closes[i - 1]; if (d > 0) up += d; else down -= d; }
  return up + down === 0 ? 0 : 100 * (up - down) / (up + down);
}

// Wilder's RSI.
export function rsi(closes, n = 14) {
  if (closes.length < n + 1) return null;
  let up = 0, down = 0;
  for (let i = 1; i < closes.length; i += 1) {
    const d = closes[i] - closes[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
    if (i <= n) { up += u / n; down += w / n; } else { up = (up * (n - 1) + u) / n; down = (down * (n - 1) + w) / n; }
  }
  return down === 0 ? (up === 0 ? 50 : 100) : 100 - 100 / (1 + up / down);
}

export function atr(candles, n = 14) {
  if (candles.length < n + 1) return null;
  let sum = 0;
  for (let i = candles.length - n; i < candles.length; i += 1) { const k = candles[i], p = candles[i - 1].c; sum += Math.max(k.h - k.l, Math.abs(k.h - p), Math.abs(k.l - p)); }
  return sum / n;
}

// Turning points: a high or a low counts once the price has gone `step` away from it. The last one is confirmed too.
export function swings(candles, step) {
  const out = [];
  if (!candles.length || !(step > 0)) return out;
  let hi = 0, lo = 0, dir = 0;
  for (let i = 1; i < candles.length; i += 1) {
    const k = candles[i];
    if (dir >= 0 && k.h > candles[hi].h) hi = i;
    if (dir <= 0 && k.l < candles[lo].l) lo = i;
    if (dir >= 0 && candles[hi].h - k.l >= step && hi < i) { out.push({ i: hi, price: candles[hi].h, high: true }); dir = -1; lo = i; }
    else if (dir <= 0 && k.h - candles[lo].l >= step && lo < i) { out.push({ i: lo, price: candles[lo].l, high: false }); dir = 1; hi = i; }
  }
  return out;
}

/* What the market does now: "up", "down" or "range", and where a range leans (-1 down .. 1 up).
   A trend is a way that is walked straight: the distance covered against the whole path. */
export function regime(candles, n = 48) {
  if (candles.length < n + 1) return { kind: "unknown", straight: 0, lean: 0 };
  const part = candles.slice(-n - 1), closes = part.map((k) => k.c), a = atr(candles) || 1e-12;
  let path = 0, up = 0, down = 0;
  for (let i = 1; i < closes.length; i += 1) { const d = closes[i] - closes[i - 1]; path += Math.abs(d); if (d > 0) up += part[i].v; else if (d < 0) down += part[i].v; }
  const way = closes.at(-1) - closes[0], straight = path ? Math.abs(way) / path : 0;
  const kind = straight >= 0.3 ? (way > 0 ? "up" : "down") : "range";
  const lean = Math.max(-1, Math.min(1, way / (a * 8) + (up + down ? 0.5 * (up - down) / (up + down) : 0)));
  return { kind, straight, lean };
}

/* The second bottom (side 1) or the second top (side -1): two turning points at nearly one price, the second one no worse
   than the first, and the strength (RSI) better at the second. */
export function second(candles, side) {
  const a = atr(candles); if (!a) return false;
  const points = swings(candles, a * 2.5).filter((s) => s.high === side < 0).slice(-2);
  if (points.length < 2 || candles.length - points[1].i > 24) return false;
  const [p, q] = points, better = (q.price - p.price) * side;
  if (better < 0 || better > a * 2) return false;
  const at = (i) => rsi(candles.slice(0, i + 1).map((k) => k.c)) ?? 50;
  return (at(q.i) - at(p.i)) * side > 0;
}

/* The second bottom as the owner takes it (29.12.2026: "как только второе дно почувствовал, сразу бах, захожу"): the price has come back
   to its first bottom, held there and turned up a little. Nothing more is waited for. side -1: the second top. */
export function again(candles, side) {
  const a = atr(candles), n = candles.length; if (!a || n < 40) return null; const low = (k) => side > 0 ? k.l : -k.h, high = (k) => side > 0 ? k.h : -k.l;
  let q = n - 1; for (let i = n - 1; i >= n - 8; i -= 1) if (low(candles[i]) < low(candles[q])) q = i; if (q === n - 1) return null;
  const b = low(candles[q]), up = candles[n - 1].c * side - b; if (up < a * 0.7 || up > a * 2.2) return null;
  // The first bottom: the lowest one of the last weeks before it, with a way up between the two.
  let top = -Infinity, p = -1; for (let i = q - 1; i >= Math.max(0, q - 60); i -= 1) { if (top > b + a * 2.5 && q - i >= 5 && (p < 0 || low(candles[i]) < low(candles[p]))) p = i; top = Math.max(top, high(candles[i])); }
  if (p < 0 || Math.abs(low(candles[p]) - b) > a) return null; return { t: candles[p].t, base: Math.min(b, low(candles[p])) * side };
}
/** Weeks from Monday, months from the first day; days come in, finished or not. */
export function greater(days, tf) {
  const key = tf === 525600 ? (t) => Date.UTC(new Date(t).getUTCFullYear(), 0, 1) : tf === 10080 ? (t) => Math.floor((t - 3456e5) / 6048e5) * 6048e5 + 3456e5 : (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }, out = []; let k = null;
  for (const d of days) { const t = key(d.t); if (!k || k.t !== t) { k = { t, o: d.o, h: d.h, l: d.l, c: d.c, v: d.v }; out.push(k); } else { k.h = Math.max(k.h, d.h); k.l = Math.min(k.l, d.l); k.c = d.c; k.v += d.v; } } return out;
}
// A level touched several times from one side: { price, touches }. The owner's quick trade is the break at the fourth touch.
/* The few big levels a person sees on the picture, not every turn (the owner, 29.12.2026: 2605, 3061, 3210, 3420 on ETH of 12.08.2024; this
   finds 2540, 3060, 3217, 3365). A turn weighs by how far the price has gone from it, near turns are one level, and between two there is room. */
export function marks(candles, most = 12) {
  const a = atr(candles); if (!a) return [];
  const w = swings(candles, a * 2).map((s, i, l) => ({ price: s.price, i: s.i, go: Math.min(6, Math.max(i ? Math.abs(s.price - l[i - 1].price) : 0, l[i + 1] ? Math.abs(l[i + 1].price - s.price) : 0) / a) })), near = (p) => w.filter((q) => Math.abs(q.price - p.price) <= a), out = [];
  for (const [p] of w.map((p) => [p, near(p).reduce((x, q) => x + q.go * (0.6 + 0.4 * q.i / candles.length), 0)]).sort((x, y) => y[1] - x[1])) {
    if (out.some((o) => Math.abs(o.price - p.price) <= a * 2.2)) continue; const l = near(p), sum = l.reduce((x, q) => x + q.go, 0) || 1; out.push({ price: l.reduce((x, q) => x + q.price * q.go, 0) / sum || p.price, times: l.length, t: candles[Math.max(...l.map((q) => q.i))].t }); if (out.length >= most) break;
  }
  return out.sort((x, y) => x.price - y.price);
}
/* The real levels: places a price has left far behind, told in shares and not in dollars, out of all the days there are (the owner, 29.12.2026: "you
   draw by some weak local levels, micro supports; when they are broken the price flies far away"). z: how big a move makes a turn, 0.18 - a fifth. */
export function strong(days, z, most = 14) {
  const w = swings(days.map((k) => ({ h: Math.log(k.h), l: Math.log(k.l) })), z).map((s, i, l) => ({ p: s.price, i: s.i, go: Math.min(6, Math.max(i ? Math.abs(s.price - l[i - 1].price) : 0, l[i + 1] ? Math.abs(l[i + 1].price - s.price) : 0) / z) })), near = (p) => w.filter((q) => Math.abs(q.p - p.p) <= z * 0.4), out = [];
  for (const [p] of w.map((p) => [p, near(p).reduce((x, q) => x + q.go, 0)]).sort((x, y) => y[1] - x[1])) { if (out.some((o) => Math.abs(Math.log(o.price) - p.p) <= z * 0.8)) continue; const l = near(p), sum = l.reduce((x, q) => x + q.go, 0) || 1; out.push({ price: Math.exp(l.reduce((x, q) => x + q.p * q.go, 0) / sum), times: l.length, t: days[Math.max(...l.map((q) => q.i))].t }); if (out.length >= most) break; }
  return out.sort((x, y) => x.price - y.price);
}
/* Where a throw has ended and nobody has traded since (the owner, 29.12.2026: "the market goes there to trade it out; the level is drawn some percent
   short of its end"). Ten coins: such a place is reached in 30 days 75 times of 100 above and 69 below, any other price as far away 68 and 66. */
export function tails(days, most = 6) {
  const out = []; let hi = -Infinity, lo = Infinity; for (let i = days.length - 1; i >= 20 && out.length < most * 2; i -= 1) { const k = days[i]; let a = 0; for (let j = i - 20; j < i; j += 1) a += Math.log(days[j].h / days[j].l) / 20;
    for (const up of [1, -1]) { const end = up > 0 ? k.h : k.l, tail = Math.log(end / (up > 0 ? Math.max(k.o, k.c) : Math.min(k.o, k.c))) * up; if (tail < a || tail < 0.06) continue; const p = end * Math.exp(-up * tail * 0.2); if (up > 0 ? hi < p : lo > p) out.push({ price: p, t: k.t, up, tail: true }); }
    hi = Math.max(hi, k.h); lo = Math.min(lo, k.l); }
  return [...out.filter((x) => x.up > 0).slice(0, most), ...out.filter((x) => x.up < 0).slice(0, most)];
}
/* A level everybody believed in, and it is broken (the owner, 29.12.2026: "a long trading, a support, all think it is a double bottom, and it falls
   from there forty percent on all the coins"). Twenty days beside it, touched three times, and a candle closed beyond. up: 1 - broken upwards. */
export function broken(bars, up) {
  const n = 120, k = bars.at(-1); if (bars.length < n + 1) return null; const w = bars.slice(-n - 1, -1), a = w.reduce((x, q) => x + q.h - q.l, 0) / n, L = up > 0 ? Math.max(...w.map((q) => q.h)) : Math.min(...w.map((q) => q.l)), far = up > 0 ? Math.min(...w.map((q) => q.l)) : Math.max(...w.map((q) => q.h)); let t = 0, away = true;
  for (const q of w) { const d = Math.abs((up > 0 ? q.h : q.l) - L); if (d <= a * 0.7 && away) { t += 1; away = false; } if (d > a * 2.5) away = true; } return t >= 3 && Math.abs(far - L) <= a * 14 && (k.c - L) * up >= a * 0.3 ? { level: L, stop: L - up * a * 1.2, touches: t } : null;
}
/** Candles of four hours, only finished ones: by their colour a deal is led. */
export function fours(candles) {
  const n = candles.length; if (n < 3) return []; const H = 144e5, gap = candles[n - 1].t - candles[n - 2].t; if (!(gap > 0) || gap >= H) return candles.slice(-130);
  const out = []; let k = null; for (const c of candles) { const t = Math.floor(c.t / H) * H; if (!k || k.t !== t) { k = { t, o: c.o, h: c.h, l: c.l, c: c.c, end: c.t }; out.push(k); } else { k.h = Math.max(k.h, c.h); k.l = Math.min(k.l, c.l); k.c = c.c; k.end = c.t; } }
  if (out.at(-1).end + gap < out.at(-1).t + H) out.pop(); if (out[0] && candles[0].t !== out[0].t) out.shift(); return out.slice(-130);
}
/* At a new low the last year has nothing below the price, and yet the coin has been there before: the next levels are taken from as far back as
   the days go, four on each side of what is known already. */
const far = new WeakMap(), farOf = (days) => { let l = far.get(days); if (!l) far.set(days, l = marks(days, 40)); return l; };   // the days are the same list till tomorrow
export function deeper(list, days, price) {
  const a = days.length > 60 && atr(days); if (!a) return list; const low = Math.min(price, ...list.map((x) => x.price)), high = Math.max(price, ...list.map((x) => x.price)), old = farOf(days);
  return [...old.filter((x) => x.price < low - Math.max(a, low * 0.05)).slice(-4), ...list, ...old.filter((x) => x.price > high + Math.max(a, high * 0.05)).slice(0, 4)];
}
export function touches(candles, high) {
  const a = atr(candles); if (!a) return null;
  const points = swings(candles, a * 1.5).filter((s) => s.high === high), last = candles.at(-1).c;
  let best = null;
  for (const p of points) {
    const near = points.filter((s) => Math.abs(s.price - p.price) <= a * 0.6), price = near.reduce((x, s) => high ? Math.max(x, s.price) : Math.min(x, s.price), near[0].price);
    // Broken already: the price stands behind it.
    if (high ? last > price : last < price) continue;
    if (!best || near.length > best.touches) best = { price, touches: near.length };
  }
  return best;
}
