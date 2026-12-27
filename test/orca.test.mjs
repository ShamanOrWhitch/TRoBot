import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { OrcaWatch, PROGRAM, cleanAddress, decode, encode, gathered, inside, onCurve, outside, positionOf, readPosition, ticksOf } from "../core/orca.mjs";
const ATLAS = "ATLASXmbPQxBUYbxPsV97usA3fPQYEqzQBUHgiFCUsXx", POLIS = "poLisWXnNRwC6oBu1vHiuKQzFjGL4XDSu4g9qjz9qVk", POOL = "6jYALVrSAEw4oFXHnH5uSnx5Sgs2b6hCZgc9eequnTDy", WALLET = encode(Buffer.from("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a", "hex"));   // the public key of the first example of RFC 8032
const big = (b, x, o) => { b.writeBigUInt64LE(x & 0xffffffffffffffffn, o); b.writeBigUInt64LE(x >> 64n, o + 8); };

test("addresses are the same as the official library makes them", () => {
  assert.equal(encode(decode(ATLAS)), ATLAS); assert.equal(positionOf(ATLAS), "SnyWXdJAB8CWSqsKb3YekYSq4nTjTcLKrqgZW1jfk66"); assert.equal(ticksOf(POOL, 44499, 64), "713RncAJMhxYtwh9ZM4eisydg71q9RUPRdjb2swHsYm7"); assert.equal(onCurve(decode(positionOf(ATLAS))), false);
});
test("only a public address is taken: a phrase, a secret key and rubbish are refused", () => {
  assert.equal(cleanAddress(" " + WALLET + " "), WALLET); assert.throws(() => cleanAddress("one two three four five six seven eight nine ten eleven twelve"), /секретную фразу/); assert.throws(() => cleanAddress("5".repeat(88)), /ключ/); assert.throws(() => cleanAddress("0OIl"), /не адрес/); assert.throws(() => cleanAddress(positionOf(ATLAS)), /не адрес кошелька/);
});
test("what is inside: both tokens in the range, only one outside of it", () => {
  const p = { L: 10n ** 12n, lo: -1000, hi: 1000 }, [a, b] = inside(p, 1); assert.ok(Math.abs(a / b - 1) < 1e-9); assert.equal(inside(p, 1.0001 ** 600)[0], 0); assert.equal(inside(p, 1.0001 ** -600)[1], 0);
});
test("the fees that have gathered, also when the counter has gone round", () => {
  const one = 1n << 64n, p = { L: 1000n, lo: 0, hi: 100, was: [0n, 0n], owed: [5n, 0n] };
  assert.deepEqual(gathered(p, [10n * one, 4n * one], 50, [3n * one, one], [2n * one, one]), [5005n, 2000n]); assert.deepEqual(gathered(p, [10n * one, 4n * one], 200, [3n * one, one], [8n * one, 3n * one]), [5005n, 2000n], "above the range");
  assert.deepEqual(gathered({ ...p, was: [(1n << 128n) - one, 0n] }, [one, one], 50, [0n, 0n], [0n, 0n]), [2005n, 1000n]); assert.equal(gathered(p, [0n, 0n], 1, null, [0n, 0n]), null);
});
test("the table of ticks is read whole or with only the used ones", () => {
  const whole = Buffer.alloc(9988); big(whole, 7n, 12 + 3 * 113 + 33); big(whole, 9n, 12 + 3 * 113 + 49); assert.deepEqual(outside(whole, 3 * 64, 64), [7n, 9n]);
  const thin = Buffer.alloc(60 + 1 + 113 + 1 + 113); thin[61] = 1; const o = 60 + 1 + 113 + 1; thin[o] = 1; big(thin, 7n, o + 33); big(thin, 9n, o + 49); assert.deepEqual(outside(thin, 3 * 64, 64), [7n, 9n]); assert.equal(outside(thin, 2 * 64, 64), null);
});
test("the watch: reads, counts what was taken, forgets, and a silent net is only said", async () => {
  const dir = mkdtempSync(join(tmpdir(), "orca-")), file = join(dir, "s.json"); let grown = 10n, down = false; const asked = [];
  const place = positionOf(ATLAS), code = (n) => encode(createHash("sha256").update("global:" + n).digest().subarray(0, 8)), move = (source, destination, amount) => ({ programId: "T", parsed: { type: "transfer", info: { source, destination, amount } } });
  const record = { blockTime: Math.floor(Date.now() / 1000) - 86400 * 10, transaction: { message: { instructions: [{ programId: PROGRAM, data: code("collect_fees"), accounts: ["p", "o", place] }, { programId: PROGRAM, data: code("collect_fees"), accounts: ["p", "o", "foreign"] }] } }, meta: { innerInstructions: [{ index: 0, instructions: [move("VA", "me", "15300000000"), move("VB", "me", "1469800000000")] }, { index: 1, instructions: [move("VA", "me", "99")] }] } };
  let records = [{ signature: "s1", slot: 7, err: null }];
  const pos = Buffer.alloc(216); decode(POOL).copy(pos, 8); decode(ATLAS).copy(pos, 40); big(pos, 1000000000000n, 72); pos.writeInt32LE(0, 88); pos.writeInt32LE(6400, 92);
  const net = async (url, o) => {
    if (down) throw Error("off"); const reply = (x) => ({ ok: true, json: async () => x }); if (!o.body) return reply({ data: url.includes("/tokens/") ? { priceUsdc: "2" } : { tickSpacing: 64, tickCurrentIndex: 3200, feeGrowthGlobalA: String(grown * (1n << 64n) / 1000n), feeGrowthGlobalB: "0", sqrtPrice: String(BigInt(Math.round(1.0001 ** 1600 * 2 ** 64))), price: String(1.0001 ** 3200), liquidity: "4000000000000", protocolFeeRate: 1300, feeRate: 10000, tokenVaultA: "VA", tokenVaultB: "VB", tokenA: { address: POLIS, symbol: "POLIS", decimals: 8 }, tokenB: { address: ATLAS, symbol: "ATLAS", decimals: 8 }, stats: { "7d": { fees: "4" }, "30d": { fees: "40" } } } });
    const body = JSON.parse(o.body); if (Array.isArray(body)) { asked.push(...body.map((q) => q.method)); return reply(body.map((q) => ({ id: q.id, result: record }))); }
    const { method, params } = body; asked.push(method); if (method === "getTokenAccountsByOwner") return reply({ result: { value: params[1].programId.startsWith("Tokenz") ? [] : [{ account: { data: { parsed: { info: { mint: ATLAS, tokenAmount: { decimals: 0, amount: "1" } } } } } }, { account: { data: { parsed: { info: { mint: POLIS, tokenAmount: { decimals: 8, amount: "1" } } } } } }] } });
    if (method === "getSignaturesForAddress") return reply({ result: records });
    return reply({ result: { value: params[0].map((k) => ({ data: [(k === positionOf(ATLAS) ? pos : Buffer.alloc(9988)).toString("base64")] })) } });
  };
  try {
    const w = new OrcaWatch({ file, journal: join(dir, "s.jsonl"), net, pause: 0, tries: 2, rest: 0 }), done = async () => { while (w.reading) await new Promise((ok) => setTimeout(ok, 1)); }; await w.look(); assert.equal(asked.length, 0, "no address, no questions"); w.address = WALLET; await w.look();
    const [x] = w.view().list; assert.equal(w.error, null); assert.deepEqual(x.names, ["POLIS", "ATLAS"]); assert.equal(x.works, true); assert.equal(x.share, 0.25); assert.ok(Math.abs(x.week - 0.87) < 1e-9); assert.ok(x.fee[0] > 99.9 && x.fee[0] < 100.1); assert.ok(x.worth > 0);
    assert.ok(!JSON.stringify(w.view()).includes(WALLET), "the whole address does not leave the program"); assert.ok(!readFileSync(join(dir, "s.jsonl"), "utf8").includes(WALLET));
    await done(); let p = w.view().list[0].past; assert.deepEqual(p.all, [153, 14698], "every harvest is in the records of the net"); assert.deepEqual(p.month, p.all); assert.deepEqual(p.week, [0, 0]); assert.equal(p.times, 1, "a foreign position in the same record is not ours"); assert.equal(w.view().left, 0);
    await w.look(); await done(); assert.equal(asked.filter((m) => m === "getTransaction").length, 1, "what is read once is not asked again"); records = [{ signature: "s2", slot: 9, err: null }, ...records]; await w.look(); await done(); assert.equal(w.view().list[0].past.times, 2); assert.equal(new OrcaWatch({ file }).past[ATLAS].got.length, 2, "remembered after a restart");
    down = true; await w.look(); assert.match(w.view().error, /молчит/); assert.equal(w.view().list.length, 1, "the old picture stays"); w.forget(); assert.equal(w.view().address, null); assert.ok(!readFileSync(file, "utf8").includes(WALLET));
    assert.ok(asked.every((m) => m.startsWith("get")), "it only asks");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the SOL of the wallet: what pays, what is only locked in the cells and what comes back from the empty ones", async () => {
  const { FUEL, OrcaWatch, fuelOf } = await import("../core/orca.mjs"), f = fuelOf([{ lamports: 2039280, amount: "5" }, { lamports: 2039280, amount: "0" }], 24680000, 60);
  assert.equal(f.cells, 2); assert.equal(f.empty, 1); assert.ok(Math.abs(f.locked - 0.00407856) < 1e-12 && Math.abs(f.back - 0.00203928) < 1e-12); assert.equal(f.times, Math.floor(0.02468 / FUEL.one)); assert.equal(f.low, false); assert.equal(fuelOf([], 9e6).low, true);
  const w = Object.assign(Object.create(OrcaWatch.prototype), { fuel: f, cells: [], rpc: async () => { throw Error("сеть молчит"); }, ask: async () => null }); assert.equal(await w.gauge(), f, "the last word stays"); w.rpc = async () => ({ value: 5e6 }); assert.equal((await w.gauge()).low, true);
});
