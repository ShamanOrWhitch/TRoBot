import { FUEL, decode, derived, encode } from "./orca.mjs";
import { readSafe, writeSafe } from "./disk.mjs";
/* A real exchange, signed by the owner. The bot has no key: it prepares one exchange, takes it apart, rehearses it in the net
   and shows it; the owner signs in Phantom or does not. Then the net itself is asked what has really come.
   shown -> signing -> sent -> done | failed; lost: signed perhaps, but the page did not say; the net is asked. While one is
   not finished no other can be begun, so nothing is ever sent twice by mistake. */
export const TOKENS = { POLIS: { mint: "poLisWXnNRwC6oBu1vHiuKQzFjGL4XDSu4g9qjz9qVk", dec: 8 }, ATLAS: { mint: "ATLASXmbPQxBUYbxPsV97usA3fPQYEqzQBUHgiFCUsXx", dec: 8 }, USDC: { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", dec: 6 } };
/* The owner's rule (27.12.2026): "send all" empties the cell of a token, and a wallet may then close it; so ATLAS and POLIS go only
   in whole numbers and a little always stays. */
export const STAY = { POLIS: 10, ATLAS: 100, USDC: 0 }, whole = (name) => name !== "USDC";
export const spare = (name, have) => Math.max(0, whole(name) ? Math.floor(have - STAY[name]) : have);
const WSOL = "So11111111111111111111111111111111111111112", SOLD = { mint: WSOL, dec: 9 }, tokenOf = (n) => n === "SOL" ? SOLD : TOKENS[n];
/* How much is offered to the net for hurry: a busy net takes those who pay more first. The robot goes a step up when an exchange was not taken in time. */
export const HURRY = [["medium", 100000], ["high", 300000], ["veryHigh", 1000000]];
const JUP = "https://lite-api.jup.ag/swap/v1", TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", ROUTER = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", ALLOWED = new Set(["ComputeBudget111111111111111111111111111111", ATA, ROUTER]);
export const NONE = 1e9, LIMITS = { one: [0.1, NONE, NONE], day: [0.1, NONE, NONE], loss: [0.1, 20, 1] }, LIFE = 40000, SLIP = 50, SOL = 0.004;   // SOL: the most an exchange may take, with a new cell
export const cell = (owner, name) => derived([decode(owner), decode(TOKEN), decode(tokenOf(name).mint)], ATA);
/** What is written in an unsigned record of the net: who pays, who signs, which programs are called. */
export function takeApart(bytes) {
  let o = 0; const byte = () => { if (o >= bytes.length) throw Error("запись обрезана"); return bytes[o++]; }, size = () => { let n = 0, k = 0, x; do { x = byte(); n |= (x & 127) << k; k += 7; } while (x & 128 && k < 21); return n; }, skip = (n) => { o += n; if (o > bytes.length) throw Error("запись обрезана"); };
  const parts = [], signs = size(); skip(signs * 64); if (bytes[o] & 128) { if ((byte() & 127) !== 0) throw Error("незнакомый вид записи"); } const signers = byte(); skip(2);
  const keys = Array.from({ length: size() }, () => { skip(32); return encode(Buffer.from(bytes.subarray(o - 32, o))); }); skip(32); const programs = Array.from({ length: size() }, () => { const p = byte(), a = Array.from({ length: size() }, () => keys[byte()]), n = size(), at = o; skip(n); parts.push({ program: keys[p], keys: a, data: bytes.subarray(at, at + n) }); return keys[p] || "из таблицы"; }); return { signs, signers, payer: keys[0], programs, parts };
}
/** Only the exchange itself and nothing beside it. */
export function check(bytes, owner, native = false) {
  const x = takeApart(bytes); if (x.signs !== 1 || x.signers !== 1 || x.payer !== owner) throw Error("В обмене чужая подпись. Не показываю"); 
  // SOL comes wrapped, and its cell is closed at once: that one step is let through, only for the owner's own cell of SOL and only back to the owner.
  const shut = (p) => native && p.program === TOKEN && p.data.length === 1 && p.data[0] === 9 && p.keys[0] === cell(owner, "SOL") && p.keys[1] === owner && p.keys[2] === owner;
  const odd = x.parts.find((p) => !ALLOWED.has(p.program) && !shut(p)), name = odd && (odd.program || "из таблицы"); if (odd) throw Error("В обмене лишний шаг: " + name.slice(0, 6) + "…. Не показываю");
  if (x.programs.filter((p) => p === ROUTER).length !== 1) throw Error("В обмене нет самого обмена. Не показываю"); return x;
}
const held = (a) => a ? Buffer.from(a.data[0], "base64").readBigUInt64LE(64) : 0n, day = (t) => Math.floor(t / 864e5);
export class Swaps {
  constructor({ file, orca, net = globalThis.fetch, now = Date.now, floor = FUEL.floor }) { this.floor = floor; const s = readSafe(file) || {}; Object.assign(this, { file, orca, net, now, limits: { one: LIMITS.one[2], day: LIMITS.day[2], loss: LIMITS.loss[2], ...s.limits, ...(s.limits?.one === 2 ? { one: NONE } : {}), ...(s.limits?.day === 10 ? { day: NONE } : {}) }, list: s.list || [], push: 0, order: s.order && !["shown"].includes(s.order.state) ? s.order : null, busy: false, asked: false, note: null }); if (this.order?.state === "signing") this.order.state = "lost"; }
  save() { writeSafe(this.file, JSON.stringify({ limits: this.limits, list: this.list.slice(-500), order: this.order && { ...this.order, tx: undefined } })); }
  get open() { return this.order && ["signing", "sent", "lost"].includes(this.order.state); }
  get today() { return this.list.filter((x) => day(x.t) === day(this.now())).reduce((a, x) => a + (x.value || 0), 0); }
  setLimits(patch) { for (const [k, [lo, hi]] of Object.entries(LIMITS)) { if (patch?.[k] === undefined) continue; const x = Number(patch[k]); if (!(x >= lo && x <= hi)) throw Error("Предел: от " + lo + " до " + hi); this.limits[k] = x; } this.save(); }
  async jup(path, body) { const r = await this.net(JUP + path, { signal: AbortSignal.timeout(12000), ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => null); if (!r.ok || !j || j.error) throw Error("Jupiter не дал обмен" + (j?.error ? ": " + String(j.error).slice(0, 90) : "")); return j; }
  quote(a, b, units) { return this.jup(`/quote?inputMint=${tokenOf(a).mint}&outputMint=${tokenOf(b).mint}&amount=${units}&slippageBps=${SLIP}`); }
  async state(owner, a, b) { const l = (await this.orca.rpc("getMultipleAccounts", [[owner, cell(owner, a), cell(owner, b)], { encoding: "base64" }])).value; return { sol: l[0]?.lamports || 0, a: held(l[1]), b: held(l[2]) }; }
  /** Everything is counted and tried before the owner sees it. */
  async prepare({ from, to, amount }) {
    if (this.busy) throw Error("Уже готовлю"); if (this.open) throw Error("Прошлый обмен ещё не закончен"); const owner = this.orca.address; if (!owner) throw Error("Сначала впиши публичный адрес кошелька"); const native = to === "SOL"; if (!TOKENS[from] || !tokenOf(to) || from === to) throw Error("Выбери две разные монеты");
    const n = whole(from) ? Math.floor(Number(amount)) : Number(amount), units = Math.round(n * 10 ** TOKENS[from].dec); if (!(n > 0) || !Number.isSafeInteger(units) || units < 1) throw Error(whole(from) ? "Нужно целое число, от 1" : "Нужно число"); this.busy = true; this.order = null; this.note = null;
    try {
      const was = await this.state(owner, from, to); if (was.sol / 1e9 < this.floor) throw Error("Мало SOL на комиссии: нужно не меньше " + this.floor); if (was.a < BigInt(units)) throw Error("Столько " + from + " на кошельке нет. Свободно " + Number(was.a) / 10 ** TOKENS[from].dec); if (n > spare(from, Number(was.a) / 10 ** TOKENS[from].dec)) throw Error("Оставляю на кошельке " + STAY[from] + " " + from + ", чтобы ячейка не опустела. Можно до " + spare(from, Number(was.a) / 10 ** TOKENS[from].dec));
      const price = from === "USDC" ? 1 : Number((await this.orca.ask("/tokens/" + TOKENS[from].mint))?.priceUsdc); if (!(price > 0)) throw Error("Не знаю цены " + from); const value = n * price; if (value > this.limits.one * 1.001) throw Error("Больше предела на один обмен: $" + this.limits.one); if (this.today + value > this.limits.day * 1.001) throw Error("Больше предела на день: $" + this.limits.day);
      const q = await this.quote(from, to, units); if (q.inputMint !== TOKENS[from].mint || q.outputMint !== tokenOf(to).mint || String(q.inAmount) !== String(units)) throw Error("Jupiter ответил не про тот обмен"); const out = Number(q.outAmount), min = Number(q.otherAmountThreshold); if (!(out > 0) || !(min >= out * (1 - SLIP / 1e4) - 1)) throw Error("Плохая котировка");
      // Against the price the pools of Orca tell: a broken or a played-with pool gives far less than it is worth.
      const other = to === "USDC" ? 1 : Number((await this.orca.ask("/tokens/" + tokenOf(to).mint))?.priceUsdc); if (!(other > 0) || out / 10 ** tokenOf(to).dec * other < value * 0.97) throw Error("За " + to + " просят не ту цену, что в других пулах");
      // There and straight back: half of what is missing is what one exchange costs.
      const back = Number((await this.quote(to, from, out)).outAmount) / units, loss = Math.max(0, (1 - Math.sqrt(back)) * 100); if (!(loss <= this.limits.loss)) throw Error("Обмен теряет " + loss.toFixed(2) + "%, это больше твоего предела " + this.limits.loss + "%");
      const s = await this.jup("/swap", { quoteResponse: q, userPublicKey: owner, dynamicComputeUnitLimit: true, prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: HURRY[this.push][1], priorityLevel: HURRY[this.push][0] } } }), bytes = Buffer.from(s.swapTransaction, "base64"); check(bytes, owner, native);
      const cells = [owner, cell(owner, from), native ? owner : cell(owner, to)], sim = (await this.orca.rpc("simulateTransaction", [s.swapTransaction, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: "base64", addresses: cells } }])).value; if (sim.err || !sim.accounts) throw Error("Репетиция не прошла, обмен не показываю");
      const gave = Number(was.a - held(sim.accounts[1])), more = sim.accounts[0].lamports - was.sol, fee = 5000 + HURRY[this.push][1], got = native ? more : Number(held(sim.accounts[2]) - was.b), sol = native ? Math.max(0, out - more) / 1e9 : -more / 1e9; if (gave !== units || got < min - (native ? fee : 0) || sol > SOL) throw Error("Репетиция дала не то, что обещано. Не показываю"); const t = this.now();
      this.order = { id: t.toString(36), state: "shown", t, until: t + LIFE, from, to, give: n, get: out / 10 ** tokenOf(to).dec, min: min / 10 ** tokenOf(to).dec, value, loss, sol, left: native ? (was.sol + more) / 1e9 : was.sol / 1e9 - sol, route: (q.routePlan || []).map((x) => x.swapInfo?.label).filter(Boolean).join(" → "), last: s.lastValidBlockHeight || 0, tx: s.swapTransaction };
    } finally { this.busy = false; }
  }
  mine(id) { if (!this.order || this.order.id !== id) throw Error("Этого обмена уже нет"); return this.order; }
  /** The owner has pressed: the record is given to the page for Phantom, once. */
  sign({ id, account }) { const o = this.mine(id); if (o.state !== "shown") throw Error("Этот обмен уже отдан на подпись"); if (this.now() > o.until) { this.order = null; throw Error("Цена устарела, покажи обмен заново"); } if (account !== this.orca.address) throw Error("В Phantom открыт другой кошелёк"); const tx = o.tx; o.state = "signing"; o.asked = this.now(); this.save(); return tx; }
  refuse({ id, sure }) { const o = this.mine(id); if (o.state === "shown" || o.state === "signing" && sure === true) { this.order = null; this.note = "Не подписано, ничего не ушло"; } else if (o.state === "signing") o.state = "lost"; this.save(); }
  sent({ id, signature }) { const o = this.mine(id); if (!["signing", "lost"].includes(o.state)) throw Error("Этот обмен не ждёт подписи"); let b; try { b = decode(String(signature)); } catch { /* not a signature */ } if (b?.length !== 64) { o.state = "lost"; this.save(); throw Error("Phantom не дал номер записи, ищу в сети сам"); } o.signature = String(signature); o.state = "sent"; this.save(); }
  finish(state, more = {}) { const { tx, until, last, asked, state: old, ...o } = this.order; this.list.push({ ...o, state, ...more }); this.order = null; this.save(); }
  /** What a finished record of the net has really changed in the purse. */
  changes(t, o) { const who = this.orca.address, of = (l, name) => (l || []).filter((x) => x.owner === who && x.mint === TOKENS[name].mint).reduce((a, x) => a + Number(x.uiTokenAmount.uiAmountString), 0), d = (name) => of(t.meta.postTokenBalances, name) - of(t.meta.preTokenBalances, name), i = t.transaction.message.accountKeys.findIndex((k) => (k.pubkey || k) === who); const took = i < 0 ? 0 : (t.meta.preBalances[i] - t.meta.postBalances[i]) / 1e9; return o.to === "SOL" ? { gave: -d(o.from), got: -took, sol: (t.meta.fee || 0) / 1e9 } : { gave: -d(o.from), got: d(o.to), sol: took }; }
  record(signature) { return this.orca.rpc("getTransaction", [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]); }
  /** Asks the net about the unfinished one. Silence is not an answer: it is called failed only when its time in the net is over. */
  async poll() {
    const o = this.order; if (!this.open || this.asked) return; if (o.state === "signing") { if (this.now() - o.asked > 150000) { o.state = "lost"; this.save(); } return; } this.asked = true;
    try {
      const height = await this.orca.rpc("getBlockHeight", [{ commitment: "confirmed" }]), over = height > o.last + 20; let signature = o.signature;
      if (!signature) { const l = await this.orca.rpc("getSignaturesForAddress", [this.orca.address, { limit: 15 }]); for (const r of l) { if (r.err || (r.blockTime || 0) * 1000 < o.t - 5000 || this.list.some((x) => x.signature === r.signature)) continue; const t = await this.record(r.signature); if (!t) return; const x = this.changes(t, o); if (Math.abs(x.gave - o.give) < o.give * 1e-6 && x.got > 0) { signature = r.signature; break; } } if (!signature) { if (over && this.order === o) { this.note = "Обмен не прошёл, монеты на месте"; this.finish("failed", { value: 0, late: true }); } return; } }
      const s = (await this.orca.rpc("getSignatureStatuses", [[signature], { searchTransactionHistory: true }])).value[0]; if (this.order !== o) return; if (!s) { if (over) { this.note = "Обмен не прошёл, монеты на месте"; this.finish("failed", { value: 0, late: true }); } return; }
      if (s.err) { this.note = "Сеть отклонила обмен, монеты на месте, ушла только плата сети"; this.finish("failed", { value: 0, signature }); return; } if (!["confirmed", "finalized"].includes(s.confirmationStatus)) return;
      const t = await this.record(signature); if (!t || this.order !== o) return; const x = this.changes(t, o); this.note = null; this.finish("done", { signature, gave: x.gave, got: x.got, sol: x.sol }); this.orca.look();
    } catch { /* the net is busy: it is asked again */ } finally { this.asked = false; }
  }
  view() { const o = this.order; return { limits: this.limits, today: this.today, busy: this.busy, note: this.note, order: o && { ...o, tx: undefined, left: o.left, wait: Math.max(0, o.until - this.now()) }, list: this.list.slice(-12).reverse() }; }
}
