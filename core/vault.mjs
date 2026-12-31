import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { existsSync, unlinkSync } from "node:fs";
import { promisify } from "node:util";
import { readSafe, writeSafe } from "./disk.mjs";
/* The owner's login and the exchange key. The key lies on this computer's disk locked with the password (scrypt, AES-256-GCM);
   the password itself is written nowhere, so a lost password means a new key, not a way around. Unlocked, it lives in the
   memory of the running bot only. The page gets the last four signs of the key and never the secret. */
const slow = promisify(scrypt), COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, b64 = (b) => b.toString("base64"), raw = (s) => Buffer.from(s, "base64");
const plain = (s, name, min, max) => { s = String(s ?? "").trim(); if (s.length < min || s.length > max || /\s/.test(s)) throw Error(`${name}: от ${min} до ${max} знаков, без пробелов`); return s; };
export class Vault {
  constructor(file, now = Date.now) { this.file = file; this.now = now; this.box = readSafe(file); this.data = null; this.lock1 = null; this.bad = 0; this.wait = 0; }
  get made() { return !!this.box; }
  get open() { return !!this.data; }
  get key() { return this.data?.key || null; }
  view() { return { made: this.made, open: this.open, login: this.box?.login || "", key: this.key ? { net: this.key.net, tail: this.key.key.slice(-4) } : null }; }
  async create(login, password) {
    if (this.made) throw Error("Вход уже создан");
    login = plain(login, "Логин", 2, 40); this.word(password);
    const salt = randomBytes(16); this.lock1 = await slow(password, salt, 32, COST); this.box = { v: 1, login, salt: b64(salt) }; this.data = { key: null }; this.save();
  }
  word(p) { if (typeof p !== "string" || p.length < 8 || p.length > 200) throw Error("Пароль: не короче 8 знаков"); }
  async unlock(login, password) {
    if (!this.made) throw Error("Сначала создай вход");
    if (this.now() < this.wait) throw Error(`Подожди ${Math.ceil((this.wait - this.now()) / 1000)} с`);
    this.wait = this.now() + 1000;   // one try at a time, also while the slow count goes on
    const k = await slow(String(password ?? ""), raw(this.box.salt), 32, COST);
    try {
      if (String(login ?? "").trim() !== this.box.login) throw 0;
      this.read(k); this.bad = 0; this.wait = 0;
    } catch { this.bad += 1; this.wait = this.now() + Math.min(60000, 1000 * 2 ** this.bad); throw Error("Логин или пароль не подходит"); }
  }
  lock() { this.data = null; this.lock1 = null; }
  /* "Remember me on this computer" (the owner, 31.12.2026). What opens the lock lies beside it, sealed by Windows for this user of this computer (seal.mjs); the password itself is still
     written nowhere, and a copy of the files on another computer opens nothing. */
  get note() { return this.file.replace(/\.json$/, "") + "-open.json"; }
  get kept() { return !!readSafe(this.note)?.sealed; }
  async remember(seal) { if (!this.open) throw Error("Сначала войди"); writeSafe(this.note, JSON.stringify({ v: 1, salt: this.box.salt, sealed: await seal(this.lock1) })); }
  async recall(unseal) {
    const n = readSafe(this.note); if (this.open || !this.made || !n?.sealed || n.salt !== this.box.salt) return false;
    const k = await unseal(n.sealed); if (this.open) return true; this.read(k); return true;
  }
  strange() { for (const f of [this.note, this.note + ".bak", this.note + ".tmp"]) if (existsSync(f)) unlinkSync(f); }
  read(k) {
    const d = createDecipheriv("aes-256-gcm", k, raw(this.box.iv)); d.setAAD(Buffer.from(this.box.login)); d.setAuthTag(raw(this.box.tag));
    this.data = JSON.parse(Buffer.concat([d.update(raw(this.box.data)), d.final()]).toString("utf8")); this.lock1 = k;
  }
  save() {
    const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", this.lock1, iv); c.setAAD(Buffer.from(this.box.login));
    const data = Buffer.concat([c.update(JSON.stringify(this.data), "utf8"), c.final()]);
    this.box = { ...this.box, iv: b64(iv), tag: b64(c.getAuthTag()), data: b64(data) }; writeSafe(this.file, JSON.stringify(this.box));
  }
  static clean({ key, secret, net = "testnet" }) { return { net, key: plain(key, "API Key", 10, 80), secret: plain(secret, "API Secret", 16, 120) }; }
  keep(key) { if (!this.open) throw Error("Сначала войди"); this.data = { ...this.data, key }; this.save(); }
  drop() { this.keep(null); }
  /** The password is lost: the login and the locked key go, the play accounts stay. */
  forget() { this.lock(); this.strange(); for (const f of [this.file, this.file + ".bak", this.file + ".tmp"]) if (existsSync(f)) unlinkSync(f); this.box = null; this.bad = 0; this.wait = 0; }
}
