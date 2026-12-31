import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { readSafe, writeSafe } from "./disk.mjs";
/* Everybody has a login of his own, and behind it his own wallet, settings and Trobot (the owner, 27.12.2026). The first one to
   come takes what already lies in the folder of the bot; each next one gets a new folder. A password may be empty. It keeps the
   page shut; the Trobots go on working behind shut doors, for that is what they are for. */
const slow = promisify(scrypt), count = (p, salt) => slow(p, Buffer.from(salt, "base64"), 32, { N: 16384, r: 8, p: 1 }), mark = (t) => createHash("sha256").update(String(t)).digest("base64"), DAY = 864e5;
export class People {
  constructor({ dir, room, now = Date.now }) {
    const file = join(dir, "people.json"); if (existsSync(file) && !readSafe(file)) throw Error("people.json не читается"); const s = readSafe(file) || {}; Object.assign(this, { dir, file, now, room, list: s.list || [], sessions: (s.sessions || []).filter((x) => x.until > now()), rooms: new Map(), bad: 0, wait: 0 });
    // What is not anybody's yet works all the same: a Trobot made before the logins must not stop.
    if (!this.list.some((x) => x.home === "")) this.rooms.set("", room(dir)); for (const x of this.list) this.rooms.set(x.id, room(this.folder(x)));
  }
  folder(x) { return x.home === "" ? this.dir : join(this.dir, "people", x.home); }
  save() { writeSafe(this.file, JSON.stringify({ list: this.list, sessions: this.sessions.slice(-40) })); }
  door() { return { first: !this.list.length, wait: Math.max(0, this.wait - this.now()) }; }
  open(x, keep) { const t = randomBytes(24).toString("base64url"); this.sessions.push({ mark: mark(t), id: x.id, until: this.now() + (keep ? 365 : 0.5) * DAY }); this.save(); return t; }
  async make(name, password, keep) {
    name = String(name ?? "").trim(); password = String(password ?? ""); if (!name || name.length > 40) throw Error("Придумай логин, до 40 знаков"); if (password.length > 200) throw Error("Пароль слишком длинный"); const taken = () => { if (this.list.some((x) => x.name.toLowerCase() === name.toLowerCase())) throw Error("Такой логин уже есть"); }; taken(); if (this.list.length >= 20) throw Error("Больше двадцати человек сюда не помещается");
    const salt = randomBytes(16).toString("base64"), hash = (await count(password, salt)).toString("base64"); taken(); const id = randomBytes(6).toString("hex"), first = !this.list.some((x) => x.home === ""), x = { id, name, salt, hash, home: first ? "" : id, t: this.now() };
    if (!first) mkdirSync(this.folder(x), { recursive: true }); this.list.push(x); this.save(); if (first) { this.rooms.set(id, this.rooms.get("")); this.rooms.delete(""); } else { const r = this.room(this.folder(x)); this.rooms.set(id, r); r.run?.(); } return this.open(x, keep);
  }
  async enter(name, password, keep) {
    if (this.now() < this.wait) throw Error(`Подожди ${Math.ceil((this.wait - this.now()) / 1000)} с`); const x = this.list.find((y) => y.name.toLowerCase() === String(name ?? "").trim().toLowerCase()); this.wait = this.now() + 700;
    const h = await count(String(password ?? ""), x?.salt || "AAAA"), ok = !!x && timingSafeEqual(h, Buffer.from(x.hash, "base64")); if (!ok) { this.bad += 1; this.wait = this.now() + Math.min(60000, 1000 * 2 ** Math.min(6, this.bad)); throw Error("Логин или пароль не подходит"); } this.bad = 0; this.wait = 0; return this.open(x, keep);
  }
  by(id) { const x = this.list.find((y) => y.id === id); return x ? { id: x.id, name: x.name, room: this.rooms.get(x.id) } : null; }
  who(token) { if (!token) return null; const m = mark(token), s = this.sessions.find((x) => x.mark === m && x.until > this.now()), x = s && this.list.find((y) => y.id === s.id); return x ? { id: x.id, name: x.name, room: this.rooms.get(x.id) } : null; }
  leave(token) { const m = mark(token); this.sessions = this.sessions.filter((x) => x.mark !== m); this.save(); }
  async password(id, old, fresh) { const x = this.list.find((y) => y.id === id); if (!x || !timingSafeEqual(await count(String(old ?? ""), x.salt), Buffer.from(x.hash, "base64"))) throw Error("Старый пароль не подходит"); x.salt = randomBytes(16).toString("base64"); x.hash = (await count(String(fresh ?? ""), x.salt)).toString("base64"); this.sessions = this.sessions.filter((s) => s.id !== id); this.save(); }
  each(f) { for (const r of this.rooms.values()) f(r); }
}
