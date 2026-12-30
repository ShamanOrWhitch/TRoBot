import { createCipheriv, createDecipheriv, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from "node:crypto";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { decode } from "./orca.mjs";
import { knowledge } from "./couple.mjs";
import { pairCandles } from "./pair.mjs";
import { pairAt } from "./pairview.mjs";
import { chart as solChart, SOL } from "./fuel.mjs";
import { Passes, SITES, asked } from "./site.mjs";
import { Room } from "./room.mjs";
import { TOKENS } from "./swap.mjs";
import { OrcaWatch } from "./orca.mjs";
import { writeSafe } from "./disk.mjs";
/* The real Trobot away from the owner's computer (the owner, 30.12.2026: "it is important: we have no light, and everything must work independently").
   It lives in the free service at Render beside the clock. It has a wallet of its OWN: the key of the home one stays at home, so the two can never put
   their hands into the same purse. Its key is counted out of the secret Render has made up itself (TROBOT_SEED) and the address of the owner, so it is
   never typed, sent or stored anywhere, and it comes back after any restart. Money goes to the owner's address only.
   The disk there is wiped at every restart, so what the robot remembers lies at walkingyog.com, locked: the site cannot read it. */
const of = (seed, what) => createHmac("sha256", String(seed)).update(what).digest();
export const walletOf = (seed, home) => of(seed, "trobot-wallet:" + home);
export const lock = (key, bytes) => { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv), b = Buffer.concat([c.update(bytes), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]).toString("base64"); };
export const unlock = (key, text) => { const b = Buffer.from(text, "base64"), d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); };
const FILES = ["solana.json", "cabinet.json", "robot.json", "robot-swaps.json", "swaps.json", "passes.json", "robot-track.json"], LATER = new Set(["robot-track.json", "solana.json"]);
/** The memory: taken once at the start, given back after every change. turn: whose turn it is. When a newer copy of the service has taken it, this one may do nothing more. */
export class Memory {
  constructor({ dir, key, ask, now = Date.now }) { Object.assign(this, { dir, key, ask, now, turn: 0, lost: false, was: "", at: 0, error: null }); mkdirSync(dir, { recursive: true }); }
  read() { const x = {}; for (const f of FILES) try { statSync(join(this.dir, f)); x[f] = readFileSync(join(this.dir, f), "utf8"); } catch { /* not yet */ } return x; }
  async take() { const r = await this.ask({ do: "take" }); if (!(r.turn > 0)) throw Error("память сайта не отвечает"); if (r.blob) for (const [f, text] of Object.entries(JSON.parse(gunzipSync(unlock(this.key, r.blob)).toString("utf8")))) if (FILES.includes(f)) writeSafe(join(this.dir, f), text); this.turn = r.turn; this.was = this.mark(this.read()); }
  mark(x) { return JSON.stringify(FILES.filter((f) => !LATER.has(f)).map((f) => x[f] || "")); }
  /** sure: before money moves. Then the turn is asked for even when nothing has changed, and silence is a no. */
  async keep(sure = false) {
    if (this.lost) throw Error("Тробот уже работает в новой копии"); if (!this.turn) throw Error("Память ещё не прочитана"); const x = this.read(), m = this.mark(x); if (!sure && m === this.was && this.now() - this.at < 1800000) return;
    const r = await this.ask({ do: "put", turn: this.turn, blob: lock(this.key, gzipSync(JSON.stringify(x))) }).catch((e) => { this.error = String(e.message).slice(0, 120); throw e; }); if (r.gone) { this.lost = true; throw Error("Тробот уже работает в новой копии"); } if (!r.kept) throw Error("память сайта не ответила"); this.was = m; this.at = this.now(); this.error = null;
  }
}
/** The door: the owner of a wallet proves it by a signature in Phantom. Nothing is paid and nothing is moved by it. */
export class Door {
  constructor({ seed, now = Date.now }) { this.key = of(seed, "trobot-door"); this.now = now; this.used = new Map(); }
  text(account, t, n) { return `Вход в моего Тробота на сервере\n\nСайт: ${SITES[0]}\nКошелёк: ${account}\nЭто не перевод и ничего не стоит.\nВремя: ${new Date(t).toISOString()}\nНомер: ${n}`; }
  seal(account, t, n) { return createHmac("sha256", this.key).update([account, t, n].join()).digest(); }
  give(account) { if (decode(String(account)).length > 32) throw Error("Это не адрес кошелька"); const t = this.now(), n = randomBytes(9).toString("hex"); return { text: this.text(account, t, n), t, n, mark: this.seal(account, t, n).toString("hex") }; }
  check({ account, t, n, mark, signature }) {
    account = String(account); t = Number(t); n = String(n); const m = Buffer.from(String(mark), "hex"), right = this.seal(account, t, n); if (m.length !== 32 || !timingSafeEqual(m, right)) throw Error("Вход не отсюда"); if (this.now() - t > 300000 || t > this.now() + 5000) throw Error("Вход просрочен, начни заново"); if (this.used.has(n)) throw Error("Этот вход уже использован");
    const a = decode(account), raw = Buffer.concat([Buffer.alloc(Math.max(0, 32 - a.length)), a]), s = Buffer.from(String(signature), "base64"); if (raw.length !== 32 || s.length !== 64) throw Error("Phantom не дал подписи");
    if (!verify(null, Buffer.from(this.text(account, t, n)), createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]), format: "der", type: "spki" }), s)) throw Error("Подпись не от этого кошелька");
    this.used.set(n, t); for (const [k, x] of this.used) if (this.now() - x > 600000) this.used.delete(k); return account;
  }
}
const H4 = 144e5, FIRST = { mode: "auto", shape: "edge", step: 0.03, sense: 0.75, away: 1 };
export class Cloud {
  constructor({ dir, seed, ask, net = globalThis.fetch, now = Date.now, hush = 100000, candles = null }) {
    Object.assign(this, { dir, seed, net, now, hush, C: candles || [], knows: null, rate: { usd: null, sol: null, at: 0 }, solar: null, ready: false, error: null, since: now(), stays: !!candles }); this.memory = new Memory({ dir, key: of(seed, "trobot-memory"), ask, now }); this.door = new Door({ seed, now });
  }
  async open() {
    await this.memory.take(); const key = of(this.seed, "trobot-lock"), common = { candles: () => this.C, rate: () => (this.rate.usd ? this.rate : null), solar: () => this.solar, play: () => FIRST, boot: "cloud" };
    this.orca = new OrcaWatch({ file: join(this.dir, "net.json"), net: this.net }); this.passes = new Passes({ file: join(this.dir, "passes.json"), now: this.now }); this.room = new Room({ dir: this.dir, common, seal: async (b) => lock(key, b), unseal: async (t) => unlock(key, t), born: () => walletOf(this.seed, this.room.orca.address), before: () => this.memory.keep(true) });
    if (this.room.robot.broken) throw Error(this.room.robot.broken); this.ready = true;
  }
  /** A fresh copy waits a minute and a half: whatever the one before has sent is by then in the net or will never be. */
  async run() {
    const again = (f, ms) => { const go = () => Promise.resolve(f()).catch((e) => { this.error = String(e.message).slice(0, 160); }).finally(() => { setTimeout(go, ms).unref?.(); }); return go(); };
    while (!this.ready) try { await this.open(); } catch (e) { this.error = String(e.message).slice(0, 160); this.ready = false; await new Promise((ok) => setTimeout(ok, 30000)); }
    this.error = null; again(() => this.look(), 60000); again(() => this.past(), H4); again(async () => { this.solar = await solChart(this.now(), this.net); }, 36e5);
    setTimeout(() => { if (!this.memory.lost) { this.trades = true; this.room.run(); } }, this.hush).unref?.();
    again(async () => { try { await this.memory.keep(); } catch (e) { if (this.memory.lost) this.quiet(); throw e; } }, 5000);
  }
  quiet() { const r = this.room.robot; r.loop = (r.loop || 0) + 1; clearTimeout(r.clock); clearInterval(this.room.clock); clearInterval(this.room.orca.clock); this.trades = false; }
  async look() { const [p, a, s] = (await Promise.all([TOKENS.POLIS.mint, TOKENS.ATLAS.mint, SOL].map((m) => this.orca.ask("/tokens/" + m)))).map((x) => Number(x?.priceUsdc)); if (p > 0 && a > 0 && s > 0) Object.assign(this.rate, { usd: [p, a], sol: s, at: this.now() }); }
  async past() { if (this.stays) return; const l = await pairCandles(this.C, this.now(), this.net); if (l.length > this.C.length) { this.C = l; this.knows = null; this.hours = null; this.room.cabinet.forget(); } }
  view() { return { ...this.room.view(), who: "сервер", own: null, levels: null, volumes: [], cloud: { since: this.since, trades: !!this.trades, error: this.memory.error } }; }
  page(path) {
    if (path === "/api/pair?hours") { if (!this.hours) this.hours = { points: this.C.map((k) => [k.t, +k.c.toPrecision(7)]) }; return this.hours; }
    if (path.startsWith("/api/pair")) { if (!this.C.length) throw Error("Собираю историю пары, подожди минуту"); this.knows ||= knowledge(this.C); return pairAt(this.C, this.knows, this.rate, Number(path.split("tf=")[1]) || 240, this.now()); } if (path === "/api/solana") return this.view(); throw Error("Биржа на сервере не живёт: её ключи остаются на твоём компьютере");
  }
  /** What the site asks: the same words as at home (site.mjs), and beside them the door. */
  async answer(o, pass, site) {
    if (!this.ready) throw Object.assign(Error("Сервер просыпается, подожди минуту"), { code: 503 });
    if (o?.enter === "ask") return this.door.give(o.account);
    if (o?.enter === "sign") {
      const account = this.door.check(o), { orca, robot } = this.room; if (orca.address && orca.address !== account) throw Error("Этот Тробот уже привязан к другому кошельку"); if (!orca.address) orca.set(account); if (!robot.address) await robot.create(); if (!this.room.cabinet.config) { this.room.cabinet.copy(FIRST); this.room.cabinet.config.first = true; this.room.cabinet.save(); } if (robot.home !== account) throw Error("Этот Тробот уже привязан к другому кошельку");
      const t = this.passes.give(account, site); await this.memory.keep(true); return { pass: t };
    }
    const who = this.passes.who(pass, site); if (!who || who !== this.room.orca.address) throw Object.assign(Error("Войди подписью в Phantom"), { code: 401 });
    const { path, body } = asked(o); if (!body) return this.page(path); if (this.memory.lost || !this.trades && body.do !== "look") throw Error("Сервер только что проснулся, нажми через минуту"); const r = await this.room.command(body); await this.memory.keep(true); return { ...this.view(), ...r };
  }
}
