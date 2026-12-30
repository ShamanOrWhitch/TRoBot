import { createCipheriv, createDecipheriv, createHmac, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, sign, verify } from "node:crypto";
import { decode } from "./orca.mjs";
/* The same Trobot, with the same wallet and the same way in, goes to live at the server (the owner, 30.12.2026: "there must be one place of work and one working
   wallet, at the server; and my own way in must stay"). Its key is locked here so that only the service can open it, and nobody on the way. Before it is sent the one
   at home stops for good, so there is never a minute when two of them hold one purse. The home keeps its own locked copy of the key: the spare one. */
export const lock = (key, bytes) => { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv), b = Buffer.concat([c.update(bytes), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]).toString("base64"); };
export const unlock = (key, text) => { const b = Buffer.from(text, "base64"), d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); };
const X = (raw) => createPublicKey({ key: { kty: "OKP", crv: "X25519", x: raw }, format: "jwk" }), shared = (secret, open) => Buffer.from(hkdfSync("sha256", diffieHellman({ privateKey: secret, publicKey: open }), "", "trobot-move", 32));
/** The box of the service: whoever has its open half can put in, only the secret can take out. */
export function boxOf(seed) { const secret = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b656e04220420", "hex"), createHmac("sha256", String(seed)).update("trobot-box").digest()]), format: "der", type: "pkcs8" }); return { secret, open: createPublicKey(secret).export({ format: "jwk" }).x }; }
export function pack(open, x) { const { privateKey, publicKey } = generateKeyPairSync("x25519"); return { from: publicKey.export({ format: "jwk" }).x, data: lock(shared(privateKey, X(open)), Buffer.from(JSON.stringify(x))) }; }
export const unpack = (box, p) => JSON.parse(unlock(shared(box.secret, X(String(p.from))), String(p.data)).toString("utf8"));
const edSecret = (seed) => createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" }), edOpen = (address) => { const a = decode(address); return createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.alloc(32 - a.length), a]), format: "der", type: "spki" }); };
/** Only he who has the key of this wallet can say this. */
export const prove = (seed, words) => sign(null, Buffer.from(words), edSecret(seed)).toString("base64");
export const proven = (address, words, mark) => { try { return verify(null, Buffer.from(words), edOpen(address), Buffer.from(String(mark), "base64")); } catch { return false; } };
/** post(path, body) speaks to the service. Whatever happens on the way, the one at home stays stopped and the same may be done again. */
export async function moveOut({ robot, room, person, passes, post, now = Date.now }) {
  if (!robot.address) throw Error("Переносить нечего: у Тробота нет кошелька"); if (robot.moved) return robot.moved; if (robot.swaps.open || robot.back || robot.busy || room.swaps.open) throw Error("Тробот занят обменом, повтори через минуту");
  const seed = await robot.seed(), hello = await post("/trobot-watch"); if (!hello?.box || !hello.robot?.ready) throw Error("Сервер ещё не готов");
  robot.moving ||= { t: now(), on: robot.on }; robot.on = false; robot.loop = (robot.loop || 0) + 1; clearTimeout(robot.clock); robot.save();
  const t = now(), { sealed: _, moving, moved, ...own } = JSON.parse(JSON.stringify({ ...robotFile(robot) })), r = await post("/move", pack(hello.box, { v: 1, t, seed: seed.toString("base64"), robot: { ...own, on: robot.moving.on, keep: true }, swaps: { limits: robot.swaps.limits, list: robot.swaps.list }, cabinet: { config: room.cabinet.config }, wallet: { address: room.orca.address, past: room.orca.past, noted: room.orca.noted }, track: robot.track, person, passes }));
  if (!proven(robot.address, "moved:" + t, r?.proof)) throw Error(r?.error || "Сервер не доказал, что получил кошелёк"); robot.moved = { t: now() }; robot.moving = null; robot.save(); robot.log("moved"); return robot.moved;
}
const robotFile = (r) => { const { address, home, sealed, on, keep, fails, peak, last, since, note, back, proved, give, gave, auto, hold, returns, moves, known } = r; return { address, home, sealed, on, keep, fails, peak, last, since, note, back, proved, give, gave, auto, hold, returns, moves, known }; };
/** The way back, if the server is ever given up: it must say itself that it has let the wallet go. */
export async function moveBack({ robot, post, now = Date.now }) {
  if (!robot.moved && !robot.moving) throw Error("Тробот и так дома"); const t = now(), r = await post("/release", { address: robot.address, t, mark: prove(await robot.seed(), "release:" + t) }); if (r?.released !== true) throw Error(r?.error || "Сервер не отпустил кошелёк"); robot.on = r.on === true || !!robot.moving?.on; robot.moved = robot.moving = null; robot.known = null; robot.purse = null; robot.save(); robot.log("home"); return true;
}
