import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Bybit } from "./bybit.mjs";
import { readSafe, writeSafe } from "./disk.mjs";
import { RULES, isPair, pairCandles } from "./pair.mjs";
export const BASE = 15 * 60000, START = Date.UTC(2022, 5, 1);
/* The market of the last years on this disk: 15-minute candles, funding and the rules of a coin. What is here is read
   without the net. Candles are six numbers in a row. */
export class History {
  constructor(dir, api = new Bybit()) { this.dir = dir; this.api = api; mkdirSync(dir, { recursive: true }); }
  path(symbol, what) { if (!/^[A-Z0-9]+$/.test(symbol)) throw Error("symbol"); return join(this.dir, symbol + what); }
  has(symbol) { return existsSync(this.path(symbol, "-15.bin")); }
  get coins() { return readdirSync(this.dir).filter((f) => f.endsWith("-15.bin")).map((f) => f.slice(0, -7)).sort(); }
  write(symbol, all) { const x = new Float64Array(all.length * 6); let j = 0; for (const k of all) { x[j++] = k.t; x[j++] = k.o; x[j++] = k.h; x[j++] = k.l; x[j++] = k.c; x[j++] = k.v; } writeSafe(this.path(symbol, "-15.bin"), Buffer.from(x.buffer)); }
  candles(symbol) {
    if (!this.has(symbol)) return [];
    const b = readFileSync(this.path(symbol, "-15.bin")), n = Math.floor(b.length / 48), x = new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 48)), out = new Array(n);
    for (let i = 0, j = 0; i < n; i += 1) out[i] = { t: x[j++], o: x[j++], h: x[j++], l: x[j++], c: x[j++], v: x[j++] };
    return out;
  }
  // The days before the archive, from the first one of the coin (tools/years.mjs). They lie in the repository, a coin without them has none.
  years(symbol) { if (!/^[A-Z0-9]+$/.test(symbol)) return []; this.early ||= new Map(); if (!this.early.has(symbol)) { let l = []; try { l = unfold(JSON.parse(readFileSync(new URL(`../years/${symbol}.json`, import.meta.url), "utf8"))); } catch { /* none */ } this.early.set(symbol, l); } return this.early.get(symbol); }
  info(symbol) { return readSafe(this.path(symbol, "-info.json")) || { funding: [], rules: null }; }
  async update(symbol, from = START, now = Date.now()) {
    if (isPair(symbol)) { const old = this.candles(symbol), all = await pairCandles(old, now); if (!all.length) throw Error("архив цен пуст"); if (all.length > old.length || !(old[0]?.v > 0)) this.write(symbol, all); writeSafe(this.path(symbol, "-info.json"), JSON.stringify({ rules: RULES, funding: [] })); return { candles: all.length, added: all.length - old.length, holes: 0, from: all[0].t, funding: 0 }; }
    const old = this.candles(symbol), first = old.length ? old.at(-1).t + BASE : from, end = Math.floor(now / BASE) * BASE, jobs = [], got = [];
    for (let t = first; t < end; t += 1000 * BASE) jobs.push(t);
    const work = async () => { for (let t; (t = jobs.shift()) !== undefined;) got.push(...await again(() => this.api.klines(symbol, "15", t, Math.min(end, t + 1000 * BASE) - 1))); };
    await Promise.all(Array.from({ length: 5 }, work));
    const seen = new Set(old.map((k) => k.t)), all = [...old, ...got.filter((k) => k.t < end && !seen.has(k.t) && seen.add(k.t))].sort((a, b) => a.t - b.t);
    if (all.length > old.length) this.write(symbol, all);
    const info = this.info(symbol), last = info.funding.at(-1)?.[0] || from - 1; let to = now; const pay = [];
    while (to > last) { const l = await again(() => this.api.funding(symbol, last + 1, to)); pay.push(...l); if (l.length < 200) break; to = Math.min(...l.map((f) => f[0])) - 1; }
    writeSafe(this.path(symbol, "-info.json"), JSON.stringify({ rules: await again(() => this.api.rules(symbol)), funding: [...info.funding, ...pay.sort((a, b) => a[0] - b[0])] }));
    return { candles: all.length, added: all.length - old.length, holes: all.slice(1).filter((k, i) => k.t - all[i].t !== BASE).length, from: all[0]?.t, funding: info.funding.length + pay.length };
  }
}
export const unfold = (x) => x.days.map(([o, h, l, c, v], i) => ({ t: x.t0 + i * 864e5, o, h, l, c, v }));
async function again(f, n = 5) { for (let i = 1; ; i += 1) try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise((r) => setTimeout(r, 700 * i)); } }
// Bigger candles out of small ones; an unfinished one at the end is left out.
export function gather(candles, ms, unfinished = false) {
  const out = []; let k = null;
  for (const c of candles) { const t = Math.floor(c.t / ms) * ms; if (!k || k.t !== t) { k = { t, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v, end: c.t }; out.push(k); } else { k.h = Math.max(k.h, c.h); k.l = Math.min(k.l, c.l); k.c = c.c; k.v += c.v; k.end = c.t; } }
  if (!unfinished && out.length && out.at(-1).end + BASE < out.at(-1).t + ms) out.pop();
  return out;
}
