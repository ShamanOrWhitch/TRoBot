import { createHmac, createPublicKey, randomBytes, scrypt, timingSafeEqual, verify } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzipSync, gzipSync } from "node:zlib";
import { Bourse, KEYS, STATE } from "./bourse.mjs";
import { OrcaWatch, decode } from "./orca.mjs";
import { knowledge } from "./couple.mjs";
import { pairCandles } from "./pair.mjs";
import { pairAt } from "./pairview.mjs";
import { chart as solChart, SOL } from "./fuel.mjs";
import { Passes, SITES, asked } from "./site.mjs";
import { Room } from "./room.mjs";
import { TOKENS } from "./swap.mjs";
import { readSafe, writeSafe } from "./disk.mjs";
import { boxOf, lock, prove, proven, unlock, unpack } from "./move.mjs";
/** What the Trobot at home signs with its own key when it gives the exchange away: this key of the exchange, this minute. */
export const giving = (t, key) => "bourse:" + t + ":" + createHmac("sha256", "trobot-bourse").update(String(key)).digest("hex");
import { addressOf } from "./tx.mjs";
/* The real Trobot away from the owner's computer (the owner, 30.12.2026: "it is important: we have no light, and everything must work independently", and "one place
   of work, one working wallet, with the money that is already there, and my own way in"). It lives in the free service at Render beside the clock. It is the SAME one:
   it came from the owner's computer with its wallet, its settings, its history and the owner's login (move.mjs). No wallet is ever made here. Money goes to the owner's
   address only. The disk there is wiped at every restart, so all it has lies at walkingyog.com, locked by the secret Render has made up itself: the site cannot read it. */
const of = (seed, what) => createHmac("sha256", String(seed)).update(what).digest(), slow = promisify(scrypt), hashOf = (p, salt) => slow(String(p ?? ""), Buffer.from(salt, "base64"), 32, { N: 16384, r: 8, p: 1 });
const FILES = ["solana.json", "cabinet.json", "robot.json", "robot-swaps.json", "swaps.json", "passes.json", "owner.json", "robot-track.json"], ALL = [...FILES, KEYS, STATE], LATER = new Set(["robot-track.json", "solana.json", STATE]);
/** The memory: taken once at the start, given back after every change. turn: whose turn it is. When a newer copy of the service has taken it, this one may do nothing more. */
export class Memory {
  constructor({ dir, key, ask, now = Date.now }) { Object.assign(this, { dir, key, ask, now, turn: 0, lost: false, was: "", at: 0, error: null }); mkdirSync(dir, { recursive: true }); }
  read() { const x = {}; for (const f of ALL) try { statSync(join(this.dir, f)); x[f] = readFileSync(join(this.dir, f), "utf8"); } catch { /* not yet */ } return x; }
  async take() { const r = await this.ask({ do: "take" }); if (!(r.turn > 0)) throw Error("память сайта не отвечает"); if (r.blob) for (const [f, text] of Object.entries(JSON.parse(gunzipSync(unlock(this.key, r.blob)).toString("utf8")))) if (ALL.includes(f)) writeSafe(join(this.dir, f), text); this.turn = r.turn; this.was = this.mark(this.read()); }
  mark(x) { return JSON.stringify(ALL.filter((f) => !LATER.has(f)).map((f) => x[f] || "")); }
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
const H4 = 144e5;
export class Cloud {
  constructor({ dir, seed, ask, net = globalThis.fetch, now = Date.now, hush = 100000, candles = null }) {
    Object.assign(this, { dir, seed, net, now, hush, C: candles || [], knows: null, rate: { usd: null, sol: null, at: 0 }, solar: null, ready: false, awake: false, error: null, since: now(), stays: !!candles, room: null, owner: null, bad: 0, wait: 0 });
    this.memory = new Memory({ dir, key: of(seed, "trobot-memory"), ask, now }); this.door = new Door({ seed, now }); this.box = boxOf(seed); this.bourse = new Bourse({ dir, seed, net, now, keep: () => this.memory.keep(true), feed: globalThis.WebSocket && net === globalThis.fetch ? Bourse.feed : null }); this.orca = new OrcaWatch({ file: join(dir, "net.json"), net });
  }
  path(f) { return join(this.dir, f); }
  async open() { await this.memory.take(); this.furnish(); this.bourse.furnish(); this.ready = true; }
  /** What the memory holds is made alive. Without an owner there is nothing here: no wallet, no way in. */
  furnish() {
    this.owner = readSafe(this.path("owner.json")); this.passes = new Passes({ file: this.path("passes.json"), now: this.now }); if (!this.owner) { this.room = null; return; } const key = of(this.seed, "trobot-lock"), common = { candles: () => this.C, rate: () => (this.rate.usd ? this.rate : null), solar: () => this.solar, play: () => { throw Error("Выбери стратегию"); }, boot: "cloud" };
    this.room = new Room({ dir: this.dir, common, seal: async (b) => lock(key, b), unseal: async (t) => unlock(key, t), before: () => this.memory.keep(true) }); if (this.room.robot.broken) throw Error(this.room.robot.broken);
  }
  get trades() { return this.awake && !!this.room && !this.memory.lost; }
  /** A fresh copy waits a minute and a half: whatever the one before has sent is by then in the net or will never be. */
  async run() {
    const again = (f, ms) => { const go = () => Promise.resolve(f()).catch((e) => { this.error = String(e.message).slice(0, 160); }).finally(() => { setTimeout(go, ms).unref?.(); }); return go(); };
    while (!this.ready) try { await this.open(); } catch (e) { this.error = String(e.message).slice(0, 160); await new Promise((ok) => setTimeout(ok, 30000)); }
    this.error = null; this.see(); again(() => this.look(), 60000); again(() => this.past(), H4); again(async () => { this.solar = await solChart(this.now(), this.net); }, 36e5);
    setTimeout(() => { this.awake = true; if (this.trades) this.room.run(); if (!this.memory.lost) this.bourse.go(); }, this.hush).unref?.();
    again(async () => { try { await this.memory.keep(); } catch (e) { if (this.memory.lost) { this.quiet(); this.bourse.quiet(); } throw e; } }, 5000);
  }
  /** The money is shown from the first second, while it still waits with trading. */
  see() { if (this.room) { this.room.robot.read().catch(() => {}); this.room.orca.look(); } }
  quiet() { if (!this.room) return; const r = this.room.robot; r.loop = (r.loop || 0) + 1; clearTimeout(r.clock); clearInterval(this.room.clock); clearInterval(this.room.orca.clock); }
  async look() { const [p, a, s] = (await Promise.all([TOKENS.POLIS.mint, TOKENS.ATLAS.mint, SOL].map((m) => this.orca.ask("/tokens/" + m)))).map((x) => Number(x?.priceUsdc)); if (p > 0 && a > 0 && s > 0) Object.assign(this.rate, { usd: [p, a], sol: s, at: this.now() }); }
  async past() { if (this.stays) return; const l = await pairCandles(this.C, this.now(), this.net); if (l.length > this.C.length) { this.C = l; this.knows = null; this.hours = null; this.room?.cabinet.forget(); } }
  /** The Trobot comes from the owner's computer. What came is written into the memory first, and only then it is said that it is here. */
  async accept(p) {
    if (!this.ready) throw Object.assign(Error("Сервер просыпается, подожди минуту"), { code: 503 }); let x; try { x = unpack(this.box, p); } catch { throw Error("Посылка не читается"); } const seed = Buffer.from(String(x.seed), "base64"), a = x.robot?.address;
    if (x.v !== 1 || Math.abs(this.now() - x.t) > 600000) throw Error("Посылка просрочена"); if (seed.length !== 32 || addressOf(seed) !== a) throw Error("Ключ не от этого кошелька"); if (!x.robot.home || x.wallet?.address !== x.robot.home || !x.person?.id || !x.person.salt || !x.person.hash) throw Error("В посылке не хватает хозяина"); if (this.room && this.room.robot.address !== a) throw Error("Здесь уже живёт другой Тробот");
    if (!this.room) {
      const put = (f, v) => writeSafe(this.path(f), JSON.stringify(v)), blank = timingSafeEqual(await hashOf("", x.person.salt), Buffer.from(x.person.hash, "base64"));
      put("robot.json", { ...x.robot, sealed: lock(of(this.seed, "trobot-lock"), seed), back: null }); put("robot-swaps.json", { ...x.swaps, order: null }); put("cabinet.json", x.cabinet); put("solana.json", x.wallet); put("robot-track.json", { track: x.track || [] }); put("passes.json", { list: x.passes || [] }); put("owner.json", { id: x.person.id, name: x.person.name, salt: x.person.salt, hash: x.person.hash, blank }); this.furnish(); await this.room.robot.seed();
    }
    await this.memory.keep(true); if (this.trades && !this.room.going) this.room.run(); else if (!this.awake) this.see(); return { proof: prove(seed, "moved:" + x.t) };
  }
  /** Home again: asked for by him who has the key of the wallet. */
  async release({ address, t, mark }) {
    if (!this.ready) throw Object.assign(Error("Сервер просыпается, подожди минуту"), { code: 503 }); if (!proven(String(address), "release:" + t, mark) || Math.abs(this.now() - t) > 300000) throw Error("Это может только хозяин ключа"); if (!this.room || this.room.robot.address !== address) return { released: true, on: false };
    const r = this.room.robot; if (r.swaps.open || r.back || r.busy) throw Error("Тробот занят обменом, повтори через минуту"); const on = r.on; r.on = false; this.quiet(); for (const f of FILES) rmSync(this.path(f), { force: true }); for (const f of FILES) rmSync(this.path(f + ".bak"), { force: true }); this.furnish(); await this.memory.keep(true); return { released: true, on };
  }
  /** The key of the exchange comes from the owner's computer, in the box only this service can open, and with the owner's login of here. */
  async bring(p) {
    if (!this.ready || !this.awake) throw Object.assign(Error("Сервер просыпается, подожди две минуты"), { code: 503 }); if (this.memory.lost) throw Error("Здесь уже новая копия, повтори"); if (!this.owner) throw Error("Сначала перенеси на сервер самого Тробота: там твой логин"); let x; try { x = unpack(this.box, p); } catch { throw Error("Посылка не читается"); }
    if (x.v !== 1 || Math.abs(this.now() - x.t) > 600000) throw Error("Посылка просрочена"); // The Trobot itself says so by its own key, the one that lives here already (nothing of Phantom in it); or the owner by his login.
    if (x.mark) { const a = this.room?.robot?.address; if (!a || !proven(a, giving(x.t, x.key), x.mark)) throw Error("Это не тот Тробот"); } else await this.known(x.name, x.password); const v = await this.bourse.take({ key: x.key, secret: x.secret, state: x.state || null }); this.bourse.go(); return { took: true, tail: v.tail, money: v.money };
  }
  /** Is this the owner? One try at a time, and each miss makes the next one later. */
  async known(name, password) {
    const w = this.owner; if (this.now() < this.wait) throw Error(`Подожди ${Math.ceil((this.wait - this.now()) / 1000)} с`); this.wait = this.now() + 700; if (w.blank) throw Error("У твоего входа пустой пароль, в интернете так нельзя. Войди подписью в Phantom и придумай пароль");
    const ok = timingSafeEqual(await hashOf(String(password ?? "").slice(0, 200), w.salt), Buffer.from(w.hash, "base64")) && String(name ?? "").trim().toLowerCase() === w.name.toLowerCase(); if (!ok) { this.bad += 1; this.wait = this.now() + Math.min(300000, 1000 * 2 ** Math.min(9, this.bad)); throw Error("Логин или пароль не подходит"); } this.bad = 0; this.wait = 0;
  }
  view() { return { ...this.room.view(), who: this.owner.name, own: null, levels: null, volumes: [], cloud: { since: this.since, trades: this.trades, blank: !!this.owner.blank, error: this.memory.error } }; }
  page(path) {
    if (path === "/api/pair?hours") { if (!this.hours) this.hours = { points: this.C.map((k) => [k.t, +k.c.toPrecision(7)]) }; return this.hours; }
    if (path.startsWith("/api/pair")) { if (!this.C.length) throw Error("Собираю историю пары, подожди минуту"); this.knows ||= knowledge(this.C); return pairAt(this.C, this.knows, this.rate, Number(path.split("tf=")[1]) || 240, this.now()); } if (path === "/api/solana") return this.view(); throw Error("Биржа на сервере не живёт: её ключи остаются на твоём компьютере");
  }
  async letIn(site) { const t = this.passes.give(this.owner.id, site); await this.memory.keep(true); return { pass: t }; }
  /** What the site asks: the same words as at home (site.mjs), and beside them the ways in: the owner's login, or a signature of the owner's wallet. */
  async answer(o, pass, site) {
    if (!this.ready) throw Object.assign(Error("Сервер просыпается, подожди минуту"), { code: 503 }); if (!this.room) throw Object.assign(Error("Тробот ещё живёт на компьютере хозяина"), { code: 404 }); const w = this.owner;
    if (o?.enter === "login") {
      await this.known(o.name, o.password); return this.letIn(site);
    }
    if (o?.enter === "ask") return this.door.give(o.account);
    if (o?.enter === "sign") { if (this.door.check(o) !== this.room.robot.home) throw Error("Это другой кошелёк. Войти может только хозяин Тробота"); return this.letIn(site); }
    if (this.passes.who(pass, site) !== w.id) throw Object.assign(Error("Войди"), { code: 401 });
    if (o?.enter === "password") { const p = String(o.fresh ?? ""); if (p.length < 6 || p.length > 200) throw Error("Пароль: от 6 знаков"); if (!w.blank && !timingSafeEqual(await hashOf(o.old, w.salt), Buffer.from(w.hash, "base64"))) throw Error("Старый пароль не подходит"); const salt = randomBytes(16).toString("base64"); this.owner = { ...w, salt, hash: (await hashOf(p, salt)).toString("base64"), blank: false }; writeSafe(this.path("owner.json"), JSON.stringify(this.owner)); await this.memory.keep(true); return { done: true }; }
    const { path, body } = asked(o, true); if (path === "/api/real" || /^\/api\/(chart|flow)-real/.test(path)) { if (!body) return this.bourse.page(path); if (this.memory.lost || !this.awake) throw Error("Сервер только что проснулся, нажми через минуту"); await this.bourse.command(body); return this.bourse.page("/api/real"); } if (!body) return this.page(path); if (this.memory.lost || !this.trades && body.do !== "look") throw Error("Сервер только что проснулся, нажми через минуту"); const r = await this.room.command(body); await this.memory.keep(true); return { ...this.view(), ...r };
  }
}
