import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { readSafe, writeSafe } from "./disk.mjs";
/* The owner's positions in the pools of Orca on Solana. An "empty" NFT is the right to a position: whoever holds it holds
   the money. Here they are only looked at, by the public address: no key, nothing is signed, nothing is sent.
   A position: from lo to hi ticks, liquidity L; the pool changes one token for the other and leaves a fee to those inside. */
export const PROGRAM = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc", TOKENS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
const RPC = ["https://api.mainnet.solana.com", "https://api.mainnet-beta.solana.com"], ORCA = "https://api.orca.so/v2/solana", LETTERS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", BIG = 1n << 128n;
export function decode(text) {
  let n = 0n; for (const c of text) { const i = LETTERS.indexOf(c); if (i < 0) throw Error("Это не адрес"); n = n * 58n + BigInt(i); }
  const hex = n ? n.toString(16) : "", body = Buffer.from(hex.length % 2 ? "0" + hex : hex, "hex"); return Buffer.concat([Buffer.alloc(/^1*/.exec(text)[0].length), body]);
}
export function encode(b) { let n = b.length ? BigInt("0x" + (b.toString("hex") || "0")) : 0n, s = ""; while (n) { s = LETTERS[Number(n % 58n)] + s; n /= 58n; } for (const x of b) { if (x) break; s = "1" + s; } return s; }
// Is it a point of the curve ed25519? A wallet is one, an account made by a program is not.
const P = (1n << 255n) - 19n, mod = (x) => ((x % P) + P) % P, power = (b, e) => { let r = 1n; for (b = mod(b); e; e >>= 1n) { if (e & 1n) r = r * b % P; b = b * b % P; } return r; }, CURVE = mod(-121665n * power(121666n, P - 2n));
export function onCurve(b) { const y = BigInt("0x" + Buffer.from(b).reverse().toString("hex")) & ((1n << 255n) - 1n); if (y >= P) return false; const x2 = mod((y * y - 1n) * power(CURVE * y * y + 1n, P - 2n)); return x2 === 0n || power(x2, (P - 1n) / 2n) === 1n; }
export function derived(seeds, program = PROGRAM) { for (let i = 255; i >= 0; i -= 1) { const h = createHash("sha256"); for (const s of seeds) h.update(s); const b = h.update(Buffer.from([i])).update(decode(program)).update("ProgramDerivedAddress").digest(); if (!onCurve(b)) return encode(b); } throw Error("нет такого адреса"); }
export const positionOf = (mint) => derived([Buffer.from("position"), decode(mint)]);
const first = (tick, step) => Math.floor(tick / step / 88) * step * 88;
export const ticksOf = (pool, tick, step) => derived([Buffer.from("tick_array"), decode(pool), Buffer.from(String(first(tick, step)))]);
const u128 = (b, o) => b.readBigUInt64LE(o) + (b.readBigUInt64LE(o + 8) << 64n);
export function readPosition(b) { return { pool: encode(b.subarray(8, 40)), mint: encode(b.subarray(40, 72)), L: u128(b, 72), lo: b.readInt32LE(88), hi: b.readInt32LE(92), was: [u128(b, 96), u128(b, 120)], owed: [b.readBigUInt64LE(112), b.readBigUInt64LE(136)] }; }
/** What the fees were outside of this tick. The table of 88 ticks is either whole, or only the used ones are written out. */
export function outside(b, tick, step) {
  const i = Math.round((tick - first(tick, step)) / step); if (b.length === 9988) { const o = 12 + i * 113; return [u128(b, o + 33), u128(b, o + 49)]; }
  let o = 60; for (let k = 0; k < i; k += 1) o += b[o] ? 113 : 1; return b[o] === 1 ? [u128(b, o + 33), u128(b, o + 49)] : null;
}
/** The fees that have gathered since they were last taken. */
export function gathered(p, grown, now, low, high) {
  if (!low || !high) return null; const minus = (x, y) => (x - y + 2n * BIG) % BIG;
  return [0, 1].map((k) => { const below = now >= p.lo ? low[k] : minus(grown[k], low[k]), above = now < p.hi ? high[k] : minus(grown[k], high[k]); return p.owed[k] + (minus(minus(minus(grown[k], below), above), p.was[k]) * p.L >> 64n); });
}
export function inside(p, sqrt) { const at = (t) => 1.0001 ** (t / 2), s = Math.min(at(p.hi), Math.max(at(p.lo), sqrt)), L = Number(p.L); return [L * (1 / s - 1 / at(p.hi)), L * (s - at(p.lo))]; }
/** Only a public address is taken. A secret must never get here: it is refused, not kept and not written down. */
export function cleanAddress(text) {
  text = String(text || "").trim(); if (/\s/.test(text) || text.length > 60) throw Error("Похоже на секретную фразу или ключ. Сюда нужен только публичный адрес");
  let b; try { b = decode(text); } catch { throw Error("Это не адрес Solana"); } if (b.length !== 32 || !onCurve(b)) throw Error("Это не адрес кошелька Solana"); return text;
}

export class OrcaWatch {
  constructor({ file, journal, net = globalThis.fetch, pause = 1200, tries = 5, every = 600000 }) { const s = readSafe(file) || {}; Object.assign(this, { file, journal, net, pause, tries, every, address: s.address || null, seen: s.seen || {}, noted: s.noted || 0, list: [], at: 0, error: null, busy: false }); }
  save() { writeSafe(this.file, JSON.stringify({ address: this.address, seen: this.seen, noted: this.noted })); }
  set(address) { const a = cleanAddress(address); if (a !== this.address) { this.address = a; this.seen = {}; this.list = []; this.at = 0; } this.error = null; this.save(); this.look(); }
  forget() { this.address = null; this.seen = {}; this.list = []; this.at = 0; this.error = null; this.turn = (this.turn || 0) + 1; this.save(); }
  async rpc(method, params) {
    let why = "сеть Solana молчит"; for (let i = 0; i < this.tries; i += 1) { try { const r = await this.net(RPC[i % RPC.length], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20000) }), j = await r.json(); if (j.result !== undefined) return j.result; why = j.error?.code === 429 ? "сеть Solana занята" : j.error?.message || why; } catch { /* once more */ } await new Promise((ok) => setTimeout(ok, this.pause * (i + 1))); }
    throw Error(why);
  }
  async ask(path) { const r = await this.net(ORCA + path, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error("Orca не отвечает"); return (await r.json()).data; }
  async accounts(keys) { return keys.length ? (await this.rpc("getMultipleAccounts", [keys, { encoding: "base64" }])).value.map((v) => v && Buffer.from(v.data[0], "base64")) : []; }
  async read() {
    const mints = [];
    for (const programId of TOKENS) for (const a of (await this.rpc("getTokenAccountsByOwner", [this.address, { programId }, { encoding: "jsonParsed" }])).value) { const i = a.account.data.parsed.info; if (i.tokenAmount.decimals === 0 && i.tokenAmount.amount === "1") mints.push(i.mint); }
    const found = []; for (let k = 0; k < mints.length; k += 100) (await this.accounts(mints.slice(k, k + 100).map(positionOf))).forEach((b) => { if (b?.length >= 216) found.push(readPosition(b)); });
    const pools = new Map(), prices = new Map(); for (const p of found) if (!pools.has(p.pool)) pools.set(p.pool, await this.ask("/pools/" + p.pool));
    for (const q of pools.values()) for (const t of [q.tokenA.address, q.tokenB.address]) if (!prices.has(t)) prices.set(t, Number((await this.ask("/tokens/" + t).catch(() => null))?.priceUsdc) || null);
    const list = []; for (const p of found) {
      const q = pools.get(p.pool), step = q.tickSpacing, now = q.tickCurrentIndex, t = await this.accounts([ticksOf(p.pool, p.lo, step), ticksOf(p.pool, p.hi, step)]), fee = gathered(p, [BigInt(q.feeGrowthGlobalA), BigInt(q.feeGrowthGlobalB)], now, t[0] && outside(t[0], p.lo, step), t[1] && outside(t[1], p.hi, step));
      const d = [q.tokenA.decimals, q.tokenB.decimals], unit = 10 ** (d[0] - d[1]), usd = [prices.get(q.tokenA.address), prices.get(q.tokenB.address)], worth = (x) => usd[0] === null || usd[1] === null ? null : x[0] * usd[0] + x[1] * usd[1];
      const have = inside(p, Number(BigInt(q.sqrtPrice)) / 2 ** 64).map((x, k) => x / 10 ** d[k]), got = fee && fee.map((x, k) => Number(x) / 10 ** d[k]), works = now >= p.lo && now < p.hi, share = works && Number(q.liquidity) ? Math.min(1, Number(p.L) / Number(q.liquidity)) : 0, mine = (s) => Number(q.stats?.[s]?.fees || 0) * (1 - q.protocolFeeRate / 1e4) * share;
      list.push({ mint: p.mint, pool: p.pool, L: String(p.L), names: [q.tokenA.symbol, q.tokenB.symbol], rate: q.feeRate / 1e4, lo: 1.0001 ** p.lo * unit, hi: 1.0001 ** p.hi * unit, price: Number(q.price), works, have, worth: worth(have), fee: got, feeWorth: got && worth(got), usd, share, week: mine("7d"), month: mine("30d") });
    }
    return list.filter((x) => x.L !== "0" || x.feeWorth > 0).sort((a, b) => (b.worth || 0) - (a.worth || 0));
  }
  /* When what has gathered grows smaller, it was taken: the last sum seen is added. What came between two looks is not
     known, so the true sum is a little more. */
  count(list, now) {
    for (const x of list) { if (!x.fee) continue; const s = this.seen[x.mint] ||= { since: now, taken: [0, 0], times: 0, fee: x.fee }; if (x.fee[0] < s.fee[0] * 0.999 - 1e-9 || x.fee[1] < s.fee[1] * 0.999 - 1e-9) { s.taken = s.taken.map((t, k) => t + Math.max(0, s.fee[k])); s.times += 1; } s.fee = x.fee; }
    if (this.journal && now - this.noted > 3600000) { this.noted = now; appendFileSync(this.journal, JSON.stringify({ t: now, list: list.map(({ mint, price, have, fee, worth, share }) => ({ mint, price, have, fee, worth, share })) }) + "\n"); }
  }
  async look() {
    if (this.busy || !this.address) return; this.busy = true; const turn = this.turn = (this.turn || 0) + 1;
    try { const list = await this.read(); if (turn === this.turn) { this.count(list, Date.now()); this.list = list; this.at = Date.now(); this.error = null; this.save(); } } catch (e) { if (turn === this.turn) this.error = e.message; } finally { this.busy = false; }
  }
  run() { this.look(); this.clock = setInterval(() => this.look(), this.every); }
  view() { const a = this.address; return { place: "solana", address: a && a.slice(0, 4) + "…" + a.slice(-4), age: this.at ? Date.now() - this.at : null, busy: this.busy, error: this.error, list: this.list.map((x) => ({ ...x, L: undefined, seen: this.seen[x.mint] })) }; }
}
