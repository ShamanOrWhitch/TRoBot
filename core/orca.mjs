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

const sign = (name) => createHash("sha256").update("global:" + name).digest().subarray(0, 8).toString("hex"), KIND = new Map([["collect_fees", "got"], ["collect_fees_v2", "got"], ["increase_liquidity", "put"], ["increase_liquidity_v2", "put"], ["increase_liquidity_by_token_amounts_v2", "put"], ["decrease_liquidity", "out"], ["decrease_liquidity_v2", "out"]].map(([n, k]) => [sign(n), k]));
/** What a record of the net says about our positions: { kind: got | put | out, position, sums: [a, b] } in the smallest units.
    places: position -> [vault a, vault b] of its pool. */
export function events(record, places) {
  const out = [], list = record?.transaction?.message?.instructions || [];
  list.forEach((x, i) => {
    let now = null; for (const y of [x, ...((record.meta?.innerInstructions || []).find((q) => q.index === i)?.instructions || [])]) {
      if (y.programId === PROGRAM) { let kind; try { kind = KIND.get(decode(y.data).subarray(0, 8).toString("hex")); } catch { /* not ours */ } const position = kind && (y.accounts || []).find((a) => places.has(a)); now = position ? { kind, position, sums: [0n, 0n] } : null; if (now) out.push(now); continue; }
      const f = y.parsed?.info, sum = f?.amount ?? f?.tokenAmount?.amount; if (!now || !/^transfer/.test(y.parsed?.type || "") || sum === undefined) continue;
      const side = places.get(now.position).indexOf(now.kind === "put" ? f.destination : f.source); if (side >= 0) now.sums[side] += BigInt(sum);
    }
  });
  return out;
}

/* The SOL of the wallet (the owner, 27.12.2026: "it is eaten by crumbs and comes back, always something strange"). free: pays
   for the net; locked: a deposit in the cells, one for each token and NFT ever held; it comes back when a cell is closed, and an
   empty cell can be closed. ONE: what one record of the net has cost here, floor: under this there is not enough for a new cell. */
export const FUEL = { one: 0.000007, floor: 0.01, mint: "So11111111111111111111111111111111111111112" };
export function fuelOf(cells, lamports, price = null) { const sum = (l) => l.reduce((a, x) => a + (x.lamports || 0), 0) / 1e9, empty = cells.filter((x) => x.amount === "0"), free = lamports / 1e9; return { free, price, cells: cells.length, locked: sum(cells), empty: empty.length, back: sum(empty), times: Math.floor(free / FUEL.one), low: free < FUEL.floor }; }
export class OrcaWatch {
  constructor({ file, journal, net = globalThis.fetch, pause = 1200, tries = 5, every = 600000, rest = 500 }) { const s = readSafe(file) || {}; Object.assign(this, { file, journal, net, pause, tries, every, rest, address: s.address || null, past: s.past || {}, noted: s.noted || 0, list: [], at: 0, error: null, busy: false, left: 0 }); }
  save() { writeSafe(this.file, JSON.stringify({ address: this.address, past: this.past, noted: this.noted })); }
  set(address) { const a = cleanAddress(address); if (a !== this.address) { this.forget(); this.address = a; } this.error = null; this.save(); this.look(); }
  forget() { this.address = null; this.past = {}; this.list = []; this.fuel = null; this.purse = {}; this.at = 0; this.left = 0; this.error = null; this.turn = (this.turn || 0) + 1; this.save(); }
  async rpc(method, params) {
    let why = "сеть Solana молчит"; for (let i = 0; i < this.tries; i += 1) { try { const r = await this.net(RPC[i % RPC.length], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20000) }), j = await r.json(); if (j.result !== undefined) return j.result; why = j.error?.code === 429 ? "сеть Solana занята" : j.error?.message || why; } catch { /* once more */ } await new Promise((ok) => setTimeout(ok, this.pause * (i + 1))); }
    throw Error(why);
  }
  /** Several records in one question; those the net was too busy to give are asked for again. */
  async records(signatures) {
    const got = new Map(); for (let i = 0; i < this.tries + 3 && got.size < signatures.length; i += 1) {
      const left = signatures.filter((s) => !got.has(s)); try { const r = await this.net(RPC[i % RPC.length], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(left.map((s, id) => ({ jsonrpc: "2.0", id, method: "getTransaction", params: [s, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }] }))), signal: AbortSignal.timeout(25000) }); for (const x of [await r.json()].flat()) if (x.result && left[x.id]) got.set(left[x.id], x.result); } catch { /* once more */ }
      if (got.size < signatures.length) await new Promise((ok) => setTimeout(ok, this.pause * 2));
    }
    return got;
  }
  async ask(path) { const r = await this.net(ORCA + path, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error("Orca не отвечает"); return (await r.json()).data; }
  async accounts(keys) { return keys.length ? (await this.rpc("getMultipleAccounts", [keys, { encoding: "base64" }])).value.map((v) => v && Buffer.from(v.data[0], "base64")) : []; }
  async read() {
    const mints = [], cells = [], purse = {};
    for (const programId of TOKENS) for (const a of (await this.rpc("getTokenAccountsByOwner", [this.address, { programId }, { encoding: "jsonParsed" }])).value) { const i = a.account.data.parsed.info; cells.push({ lamports: a.account.lamports, amount: i.tokenAmount.amount }); purse[i.mint] = (purse[i.mint] || 0) + Number(i.tokenAmount.uiAmountString || 0); if (i.tokenAmount.decimals === 0 && i.tokenAmount.amount === "1") mints.push(i.mint); }
    this.cells = cells; this.purse = purse;
    const found = []; for (let k = 0; k < mints.length; k += 100) (await this.accounts(mints.slice(k, k + 100).map(positionOf))).forEach((b) => { if (b?.length >= 216) found.push(readPosition(b)); });
    const pools = new Map(), prices = new Map(); for (const p of found) if (!pools.has(p.pool)) pools.set(p.pool, await this.ask("/pools/" + p.pool));
    for (const q of pools.values()) for (const t of [q.tokenA.address, q.tokenB.address]) if (!prices.has(t)) prices.set(t, Number((await this.ask("/tokens/" + t).catch(() => null))?.priceUsdc) || null);
    const list = []; for (const p of found) {
      const q = pools.get(p.pool), step = q.tickSpacing, now = q.tickCurrentIndex, t = await this.accounts([ticksOf(p.pool, p.lo, step), ticksOf(p.pool, p.hi, step)]), fee = gathered(p, [BigInt(q.feeGrowthGlobalA), BigInt(q.feeGrowthGlobalB)], now, t[0] && outside(t[0], p.lo, step), t[1] && outside(t[1], p.hi, step));
      const d = [q.tokenA.decimals, q.tokenB.decimals], unit = 10 ** (d[0] - d[1]), own = [prices.get(q.tokenA.address), prices.get(q.tokenB.address)], usd = [own[0] ?? (own[1] === null ? null : own[1] * Number(q.price)), own[1] ?? (own[0] === null ? null : own[0] / Number(q.price))], worth = (x) => usd[0] === null || usd[1] === null ? null : x[0] * usd[0] + x[1] * usd[1];
      const have = inside(p, Number(BigInt(q.sqrtPrice)) / 2 ** 64).map((x, k) => x / 10 ** d[k]), got = fee && fee.map((x, k) => Number(x) / 10 ** d[k]), works = now >= p.lo && now < p.hi, share = works && Number(q.liquidity) ? Math.min(1, Number(p.L) / Number(q.liquidity)) : 0, mine = (s) => Number(q.stats?.[s]?.fees || 0) * (1 - q.protocolFeeRate / 1e4) * share;
      list.push({ mint: p.mint, pool: p.pool, vaults: [q.tokenVaultA, q.tokenVaultB], dec: d, L: String(p.L), names: [q.tokenA.symbol, q.tokenB.symbol], rate: q.feeRate / 1e4, lo: 1.0001 ** p.lo * unit, hi: 1.0001 ** p.hi * unit, price: Number(q.price), works, have, worth: worth(have), fee: got, feeWorth: got && worth(got), usd, share, week: mine("7d"), month: mine("30d") });
    }
    return list.filter((x) => x.L !== "0" || x.feeWorth > 0).sort((a, b) => (b.worth || 0) - (a.worth || 0));
  }
  /** The SOL is only looked at. When the net does not say, the last word stays. */
  async gauge() { try { const b = await this.rpc("getBalance", [this.address]); if (!Number.isFinite(b?.value)) return this.fuel || null; const price = Number((await this.ask("/tokens/" + FUEL.mint).catch(() => null))?.priceUsdc) || null; return fuelOf(this.cells || [], b.value, price); } catch { return this.fuel || null; } }
  note(list, now) { if (this.journal && now - this.noted > 3600000) { this.noted = now; appendFileSync(this.journal, JSON.stringify({ t: now, list: list.map(({ mint, price, have, fee, worth, share }) => ({ mint, price, have, fee, worth, share })) }) + "\n"); } }
  /* All the harvests from the first day, out of the records of the net itself. They are many and the net is slow with them,
     so it goes on from where it stopped; what is read once is not asked again. */
  async remember(turn) {
    if (this.reading) return; this.reading = true;
    try {
      const places = new Map(), byPlace = new Map(), todo = new Map(); for (const x of this.list) { const k = positionOf(x.mint); places.set(k, x.vaults); byPlace.set(k, x); }
      for (const [k, x] of byPlace) { const p = this.past[x.mint] ||= { slot: 0, got: [], put: [], out: [] }; let before; for (;;) { const l = await this.rpc("getSignaturesForAddress", [k, { limit: 1000, ...(before ? { before } : {}) }]), fresh = l.filter((r) => r.slot > p.slot); for (const r of fresh) if (!r.err) { if (!todo.has(r.signature)) todo.set(r.signature, { ...r, who: [] }); todo.get(r.signature).who.push(k); } if (l.length < 1000 || fresh.length < l.length) break; before = l.at(-1).signature; } }
      const queue = [...todo.values()].sort((a, b) => a.slot - b.slot); this.left = queue.length;
      let pack = new Map(); for (const [i, r] of queue.entries()) {
        if (i % 8 === 0) { pack = await this.records(queue.slice(i, i + 8).map((q) => q.signature)); if (turn !== this.turn && !this.list.length || !this.address) return; }
        const t = pack.get(r.signature); if (!t) throw Error("сеть не отдала запись"); for (const e of events(t, places)) { if (!r.who.includes(e.position)) continue; const x = byPlace.get(e.position), sums = e.sums.map((n, i) => Number(n) / 10 ** x.dec[i]); if (sums[0] || sums[1]) this.past[x.mint][e.kind].push([(t.blockTime || r.blockTime) * 1000, ...sums]); }
        for (const k of r.who) this.past[byPlace.get(k).mint].slot = r.slot; this.left -= 1; if (i % 8 === 7) { this.save(); await new Promise((ok) => setTimeout(ok, this.rest)); }
      }
      this.save();
    } catch { /* the net is tired: it goes on in ten minutes */ this.save(); } finally { this.reading = false; }
  }
  sums(mint, now = Date.now()) {
    const p = this.past[mint]; if (!p) return null; const add = (l, from = 0) => l.filter((x) => x[0] >= from).reduce((a, x) => [a[0] + x[1], a[1] + x[2]], [0, 0]);
    return { all: add(p.got), month: add(p.got, now - 30 * 864e5), week: add(p.got, now - 7 * 864e5), put: add(p.put), out: add(p.out), times: p.got.length, first: [...p.put, ...p.got].reduce((a, x) => Math.min(a, x[0]), Infinity), when: p.got.slice(-60).map((x) => x[0]), last: p.got.at(-1) || null };
  }
  async look() {
    if (this.busy || !this.address) return; this.busy = true; const turn = this.turn = (this.turn || 0) + 1;
    try { const list = await this.read(); if (turn === this.turn) { this.note(list, Date.now()); this.list = list; this.fuel = await this.gauge(); this.at = Date.now(); this.error = null; this.save(); this.remember(turn); } } catch (e) { if (turn === this.turn) this.error = e.message; } finally { this.busy = false; }
  }
  run() { this.look(); this.clock = setInterval(() => this.look(), this.every); }
  view() { const a = this.address; return { place: "solana", address: a && a.slice(0, 4) + "…" + a.slice(-4), age: this.at ? Date.now() - this.at : null, busy: this.busy, error: this.error, fuel: this.fuel || null, left: this.left, list: this.list.map((x) => ({ ...x, L: undefined, vaults: undefined, past: this.sums(x.mint) })) }; }
}
