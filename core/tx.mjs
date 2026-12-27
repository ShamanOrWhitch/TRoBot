import { createPrivateKey, createPublicKey, generateKeyPairSync, sign as put } from "node:crypto";
import { decode, encode } from "./orca.mjs";
import { TOKENS, cell } from "./swap.mjs";
/* Records of Solana made here, without a foreign library: moving tokens between the owner's wallet and the wallet of the robot,
   and the signature of the robot itself. */
const SYSTEM = "11111111111111111111111111111111", TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", SEED = Buffer.from("302e020100300506032b657004220420", "hex");
const key32 = (a) => { const b = decode(a); if (b.length !== 32) throw Error("не адрес"); return b; }, size = (n) => { const out = []; do { let x = n & 127; n >>= 7; if (n) x |= 128; out.push(x); } while (n); return Buffer.from(out); }, u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const k = (pubkey, writable = false, signer = false) => ({ pubkey, writable, signer });
export const openCell = (payer, owner, name) => ({ program: ATA, keys: [k(payer, true, true), k(cell(owner, name), true), k(owner), k(TOKENS[name].mint), k(SYSTEM), k(TOKEN)], data: Buffer.from([1]) });   // does nothing when it is there
export const moveToken = (from, to, name, units) => ({ program: TOKEN, keys: [k(cell(from, name), true), k(TOKENS[name].mint), k(cell(to, name), true), k(from, false, true)], data: Buffer.concat([Buffer.from([12]), u64(units), Buffer.from([TOKENS[name].dec])]) });
export const closeCell = (owner, to, name) => ({ program: TOKEN, keys: [k(cell(owner, name), true), k(to, true), k(owner, false, true)], data: Buffer.from([9]) });
export const moveSol = (from, to, lamports) => ({ program: SYSTEM, keys: [k(from, true, true), k(to, true)], data: Buffer.concat([Buffer.from([2, 0, 0, 0]), u64(lamports)]) });
/** An unsigned record with one signature to come: the payer's. */
export function compile(payer, list, blockhash) {
  const all = new Map([[payer, { s: true, w: true }]]), add = (a, s, w) => { const x = all.get(a) || { s: false, w: false }; all.set(a, { s: x.s || s, w: x.w || w }); }; for (const i of list) { for (const x of i.keys) add(x.pubkey, x.signer, x.writable); add(i.program, false, false); }
  const rank = ([a, x]) => a === payer ? -1 : (x.s ? 0 : 2) + (x.w ? 0 : 1), keys = [...all].sort((a, b) => rank(a) - rank(b)), at = new Map(keys.map(([a], i) => [a, i])), n = (f) => keys.filter(([, x]) => f(x)).length; if (n((x) => x.s) !== 1) throw Error("нужна ровно одна подпись");
  const message = Buffer.concat([Buffer.from([1, 0, n((x) => !x.s && !x.w)]), size(keys.length), ...keys.map(([a]) => key32(a)), key32(blockhash), size(list.length), ...list.flatMap((i) => [Buffer.from([at.get(i.program)]), size(i.keys.length), Buffer.from(i.keys.map((x) => at.get(x.pubkey))), size(i.data.length), i.data])]); const whole = Buffer.concat([Buffer.from([1]), Buffer.alloc(64), message]); if (whole.length > 1232) throw Error("запись слишком длинная"); return whole;
}
/** A new key of the robot: 32 secret bytes and the address they give. */
export function fresh() { const { privateKey } = generateKeyPairSync("ed25519"), seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32); return { seed: Buffer.from(seed), address: addressOf(seed) }; }
const secret = (seed) => createPrivateKey({ key: Buffer.concat([SEED, seed]), format: "der", type: "pkcs8" });
export const addressOf = (seed) => encode(Buffer.from(createPublicKey(secret(seed)).export({ format: "der", type: "spki" }).subarray(-32)));
/** The form in which Phantom takes a key: for the owner's own spare copy. */
export const forPhantom = (seed) => encode(Buffer.concat([seed, key32(addressOf(seed))]));
/** Signs a record that waits for this one signature. */
export function signed(bytes, seed) { if (bytes[0] !== 1) throw Error("в записи не одна подпись"); const mark = put(null, bytes.subarray(65), secret(seed)), out = Buffer.from(bytes); mark.copy(out, 1); return { bytes: out, signature: encode(mark) }; }
