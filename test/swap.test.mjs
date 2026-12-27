import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decode, encode } from "../core/orca.mjs";
import { LIFE, Swaps, TOKENS, check, takeApart } from "../core/swap.mjs";
const ME = encode(Buffer.alloc(32, 7)), OTHER = encode(Buffer.alloc(32, 9)), JUP = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", FEE = "ComputeBudget111111111111111111111111111111", SYSTEM = "11111111111111111111111111111111", SIG = encode(Buffer.alloc(64, 5));
const record = (programs, { payer = ME, signers = 1 } = {}) => { const keys = [payer, ...new Set(programs)]; return Buffer.concat([Buffer.from([signers]), Buffer.alloc(64 * signers), Buffer.from([128, signers, 0, 1, keys.length]), ...keys.map((k) => { const b = decode(k); return Buffer.concat([Buffer.alloc(32 - b.length), b]); }), Buffer.alloc(32), Buffer.from([programs.length]), ...programs.map((p) => Buffer.from([keys.indexOf(p), 1, 0, 2, 1, 2])), Buffer.from([0])]); };
const held = (n) => { const b = Buffer.alloc(165); b.writeBigUInt64LE(BigInt(Math.round(n * 1e8)), 64); return { data: [b.toString("base64"), "base64"], lamports: 2039280 }; };
/* A net of play: nothing goes out of the test. */
function make(over = {}) {
  const dir = mkdtempSync(join(tmpdir(), "swap-")), w = { t: Date.UTC(2026, 11, 27, 12), sol: 24e6, polis: 110, atlas: 1000, back: 0.997, programs: [FEE, JUP], gives: 100, status: null, height: 100, sigs: [], got: 846, calls: [], ...over };
  const orca = { address: ME, looked: 0, look() { this.looked += 1; }, ask: async () => ({ priceUsdc: "0.01" }), async rpc(method) { w.calls.push(method);
    if (method === "getMultipleAccounts") return { value: [{ lamports: w.sol }, held(w.polis), held(w.atlas)] }; if (method === "simulateTransaction") return { value: w.simErr ? { err: "x" } : { err: null, accounts: [{ lamports: w.sol - 5000 }, held(w.polis - w.gives), held(w.atlas + (w.simGot ?? 846))] } };
    if (method === "getBlockHeight") return w.height; if (method === "getSignatureStatuses") return { value: [w.status] }; if (method === "getSignaturesForAddress") return w.sigs; const bal = (mint, a) => ({ owner: ME, mint, uiTokenAmount: { uiAmountString: String(a) } });
    if (method === "getTransaction") return { transaction: { message: { accountKeys: [{ pubkey: ME }] } }, meta: { preBalances: [w.sol], postBalances: [w.sol - 5000], preTokenBalances: [bal(TOKENS.POLIS.mint, 100), bal(TOKENS.ATLAS.mint, 1000)], postTokenBalances: [bal(TOKENS.POLIS.mint, 0), bal(TOKENS.ATLAS.mint, 1000 + w.got)] } }; throw Error(method); } };
  const net = async (url, init) => { const u = new URL(url), ok = (j) => ({ ok: true, json: async () => j }); w.calls.push(u.pathname); if (u.pathname.endsWith("/swap")) { w.body = JSON.parse(init.body); return ok({ swapTransaction: record(w.programs, w.record).toString("base64"), lastValidBlockHeight: 150 }); } const q = u.searchParams, n = Number(q.get("amount")), there = q.get("inputMint") === TOKENS.POLIS.mint; return ok({ inputMint: q.get("inputMint"), outputMint: q.get("outputMint"), inAmount: String(n), outAmount: String(Math.round(there ? n * 8.5 : n / 8.5 * w.back)), otherAmountThreshold: String(Math.round((there ? n * 8.5 : n / 8.5) * 0.995)), routePlan: [{ swapInfo: { label: "Pool" } }] }); };
  const file = join(dir, "swaps.json"), s = new Swaps({ file, orca, net, now: () => w.t }); return { s, w, orca, file, again: () => new Swaps({ file, orca, net, now: () => w.t }), end: () => rmSync(dir, { recursive: true, force: true }) };
}
const ASK = { from: "POLIS", to: "ATLAS", amount: 100 };
test("an exchange is taken apart: one signature, the owner pays, only the exchange itself", () => {
  assert.deepEqual(takeApart(record([FEE, JUP])).programs, [FEE, JUP]); check(record([FEE, JUP]), ME); assert.throws(() => check(record([FEE, JUP]), OTHER), /чужая подпись/); assert.throws(() => check(record([FEE, JUP], { signers: 2 }), ME), /чужая подпись/); assert.throws(() => check(record([FEE, JUP, SYSTEM]), ME), /лишний шаг/); assert.throws(() => check(record([FEE]), ME), /нет самого обмена/); assert.throws(() => check(record([JUP, JUP]), ME)); assert.throws(() => takeApart(record([JUP]).subarray(0, 90)), /обрезана/);
});
test("the owner sees an exchange only after every check", async () => {
  const x = make(); try {
    await x.s.prepare({ ...ASK, amount: 100.9 }); const o = x.s.view().order; assert.equal(o.state, "shown"); assert.equal(o.give, 100); assert.equal(o.get, 850); assert.ok(o.min >= 845.7 && o.min <= 846); assert.ok(o.loss > 0.1 && o.loss < 0.2); assert.equal(o.tx, undefined, "the record is not shown around"); assert.equal(x.w.body.userPublicKey, ME); assert.ok(!readFileSync(x.file, { encoding: "utf8", flag: "a+" }).includes(ME), "the address is not written down");
    for (const [name, over, ask, why] of [["no SOL", { sol: 9e6 }, ASK, /Мало SOL/], ["not so many", { polis: 50 }, ASK, /нет/], ["the limit of one", {}, { ...ASK, amount: 300 }, /предела на один/], ["it loses", { back: 0.95 }, ASK, /теряет/], ["a foreign step", { programs: [FEE, JUP, SYSTEM] }, ASK, /лишний шаг/], ["a rehearsal that fails", { simErr: true }, ASK, /Репетиция/], ["less than promised", { simGot: 700 }, ASK, /не то, что обещано/], ["more is taken", { gives: 100.5, polis: 200 }, ASK, /не то, что обещано/], ["the same", {}, { ...ASK, to: "POLIS" }, /разные/], ["no number", {}, { ...ASK, amount: "x" }, /число/], ["less than one", {}, { ...ASK, amount: 0.7 }, /целое/], ["the last ones", { polis: 105 }, ASK, /ячейка не опустела/]]) { const y = make({ ...(name === "the limit of one" ? { polis: 1000 } : {}), ...over }); try { if (name === "the limit of one") y.s.setLimits({ one: 2 }); await assert.rejects(y.s.prepare(ask), why, name); assert.equal(y.s.view().order, null, name); assert.equal(y.s.view().busy, false); } finally { y.end(); } }
  } finally { x.end(); }
});
test("signed once, asked of the net, written down as it really was", async () => {
  const x = make(); try {
    await x.s.prepare(ASK); const id = x.s.order.id; assert.throws(() => x.s.sign({ id, account: OTHER }), /другой кошелёк/); assert.throws(() => x.s.sign({ id: "z", account: ME }), /уже нет/); assert.ok(x.s.sign({ id, account: ME }).length > 50); assert.throws(() => x.s.sign({ id, account: ME }), /уже отдан/, "never twice"); await assert.rejects(x.s.prepare(ASK), /ещё не закончен/);
    x.s.sent({ id, signature: SIG }); await x.s.poll(); assert.equal(x.s.order.state, "sent", "the net does not know it yet"); x.w.status = { err: null, confirmationStatus: "processed" }; await x.s.poll(); assert.equal(x.s.order.state, "sent"); x.w.status.confirmationStatus = "confirmed"; await x.s.poll(); const [d] = x.s.view().list; assert.equal(d.state, "done"); assert.equal(d.got, 846, "what came, not what was promised"); assert.equal(d.gave, 100); assert.equal(d.sol, 0.000005); assert.equal(x.orca.looked, 1); assert.equal(x.s.order, null); assert.equal(x.s.today, 1);
    x.s.setLimits({ day: 1.5 }); await assert.rejects(x.s.prepare(ASK), /предела на день/); x.w.t += 864e5; await x.s.prepare(ASK); assert.throws(() => x.s.setLimits({ one: -1 }), /Предел/); assert.ok(!readFileSync(x.file, "utf8").includes(ME));
  } finally { x.end(); }
});
test("a price grows old; a refusal leaves nothing; a silence is asked of the net and never sent again", async () => {
  const x = make(); try {
    await x.s.prepare(ASK); x.w.t += LIFE + 1; assert.throws(() => x.s.sign({ id: x.s.order.id, account: ME }), /устарела/); await x.s.prepare(ASK); let id = x.s.order.id; x.s.sign({ id, account: ME }); x.s.refuse({ id, sure: true }); assert.equal(x.s.order, null);
    await x.s.prepare(ASK); id = x.s.order.id; x.s.sign({ id, account: ME }); x.s.refuse({ id }); assert.equal(x.s.order.state, "lost", "Phantom did not say clearly"); await x.s.poll(); assert.equal(x.s.order.state, "lost"); await assert.rejects(x.s.prepare(ASK), /не закончен/); x.w.height = 171; await x.s.poll(); assert.equal(x.s.order, null); assert.equal(x.s.view().list[0].state, "failed"); assert.equal(x.s.today, 0, "it does not count");
    // The power went off right after the signature: it is found in the net by what it changed.
    x.w.height = 100; await x.s.prepare(ASK); x.s.sign({ id: x.s.order.id, account: ME }); const y = x.again(); assert.equal(y.order.state, "lost"); x.w.sigs = [{ signature: SIG, err: null, blockTime: x.w.t / 1000 + 3 }]; x.w.status = { err: null, confirmationStatus: "finalized" }; await y.poll(); assert.equal(y.view().list[0].state, "done"); assert.equal(y.view().list[0].got, 846);
    await y.prepare(ASK); y.sign({ id: y.order.id, account: ME }); y.sent({ id: y.order.id, signature: SIG }); x.w.status = { err: { InstructionError: 1 } }; await y.poll(); assert.equal(y.view().list[0].state, "failed"); assert.match(y.view().note, /отклонила/);
  } finally { x.end(); }
});
test("the page starts beside a real Phantom, that nails its names to the window", async () => {
  const { runInContext, createContext, Script } = await import("node:vm"), at = (n) => readFileSync(new URL("../ui/" + n, import.meta.url), "utf8");
  for (const file of ["chart.js", "track.js", "ledger.js", "app.js", "solana.js", "swap.js"]) { const page = createContext({}); runInContext('for (const n of ["phantom", "solana", "ethereum", "phantomSolana"]) Object.defineProperty(globalThis, n, { value: {}, writable: false })', page); try { new Script(at(file)).runInContext(page); } catch (e) { assert.notEqual(e.name, "SyntaxError", file + ": " + e.message); } }
  const page = createContext({}); runInContext('Object.defineProperty(globalThis, "phantom", { value: {}, writable: false })', page); assert.throws(() => new Script("const phantom = 1;").runInContext(page), (e) => e.name === "SyntaxError", "the test itself sees such a clash");
});
