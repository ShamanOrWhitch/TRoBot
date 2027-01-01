import { createHmac } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Bybit } from "./bybit.mjs";
import { readSafe, writeSafe } from "./disk.mjs";
import { Account, Real, recognise } from "./live.mjs";
import { lock, unlock } from "./move.mjs";
import { DEFAULTS } from "./engine.mjs"; import { DOWN } from "./pair.mjs"; import { deskOf } from "./realdesk.mjs";
import { Feed, STREAMS } from "./stream.mjs";
import { Vault } from "./vault.mjs";
/* 1.44.0. The owner's exchange at the server (the owner, 31.12.2026: "when I have no light, all this must work anyway"; "no Phantom under Bybit: it has its own, and Phantom its
   own; to lose one must not close the other"). So its lock is its own, made from the secret of the service, and it stands beside the wallet of POLIS/ATLAS and not
   inside it. The key comes from the owner's computer locked, it is never shown again, and one that can withdraw is not taken.
   At home a power cut stops the bot; here the copies of the service come and go by themselves, so what the owner has started goes on, and what stopped stays stopped. */
export const KEYS = "bourse.json", STATE = "bourse-state.json";
/* Every setting of the desk works here as it does at home. Until 31.12.2026 there was a list of what is let through, and what was not on it was dropped without a word: the owner pressed and nothing
   came of it. Now there is a list of what the real exchange does not have, and it is said aloud. */
export const NOT = { iso: "изолированной ставки без стопа", nostop: "галочки «без стопов»: выбери «Где стоп робота» → без стопа", knives: "ножей рядом с автопилотом: включи режим ЛОВИТЬ НОЖИ", buyers: "кита рядом с автопилотом: включи режим ЗА КИТОМ", shapes: "фигур рядом с автопилотом: включи режим ФИГУРЫ", spikes: "этой руки", scouts: "дозорных монет", whole: "всех стратегий сразу" };
const ONLY_PAIR = new Set(["atlas", "polis", "even", "cash", "thin", "away", "mark", "take", "give", "spit", "jump", "line", "low", "high", "swap", "when", "fee", "sight", "extra", "bold", "fade", "leap", "double", "most"]);
export function allowed(patch, now = {}) {
  const x = {}; for (const [k, v] of Object.entries(patch || {})) { if (k !== "coins" && !(k in DEFAULTS) || ONLY_PAIR.has(k)) continue; if (NOT[k] !== undefined) { if (v && v !== now[k]) throw Error("На настоящей бирже нет " + NOT[k]); continue; } x[k] = v; } return x;
}
export class Bourse {
  /** keep(): the whole memory is given back to the site now; it throws when the site is silent or another copy has the turn. */
  constructor({ dir, seed, keep, net = globalThis.fetch, now = Date.now, log = () => {}, feed = null }) { Object.assign(this, { dir, keep, net, now, feed, w: null, box: null, key: createHmac("sha256", String(seed)).update("trobot-exchange").digest(), error: null, late: null, said: null, over: false, wrote: 0, desk: deskOf(() => this.w) }); this.log = (x) => { log(x); if (x.event === "fill" || x.event === "flat") this.soon(); }; }
  path(f) { return join(this.dir, f); }
  get made() { return !!this.box; }
  get held() { return !!this.w?.purse.held; }
  /** What the memory holds is made alive; it only looks until go(). */
  furnish() {
    this.box = readSafe(this.path(KEYS)); this.w = null; if (!this.box) return; let k; try { k = JSON.parse(unlock(this.key, this.box.locked).toString("utf8")); } catch { this.error = "Ключ биржи не открывается, вставь его заново"; return; }
    const saved = readSafe(this.path(STATE)), o = { fetch: this.net }, w = new Real(new Bybit({ net: "live", ...o }), new Account({ net: k.net, key: k.key, secret: k.secret }, o), saved, this.log, (sure) => this.write(sure)); w.net = k.net; w.rights = this.box.rights || null; w.feed = this.feed ? this.feed(w) : null; this.w = w; this.said = saved?.config?.running === true; this.goes = this.said;
  }
  /** The state goes to the disk at times and at once when it matters; then the site has it too before anything is sent to the exchange. */
  write(sure) {
    const w = this.w; if (!w || this.over) { if (sure && this.over) throw Error("Тробот уже работает в новой копии"); return; } const on = w.purse.c.running, turned = on !== this.said; if (!sure && !turned && this.now() - this.wrote < 10000) return;
    writeSafe(this.path(STATE), JSON.stringify(w.state())); this.wrote = this.now(); this.said = on; if (sure) { const p = Promise.resolve(this.keep()); p.catch((e) => { this.error = e.message; }); return p; } if (turned) this.soon();   // who does not wait for the answer must not bring the whole service down by it
  }
  soon() { if (this.late || this.over) return; this.late = setTimeout(() => { this.late = null; if (this.w && !this.over) { try { writeSafe(this.path(STATE), JSON.stringify(this.w.state())); } catch (e) { this.error = e.message; return; } Promise.resolve(this.keep()).catch((e) => { this.error = e.message; this.soon(); }); } }, 3000); this.late.unref?.(); }
  async go() { const w = this.w; if (!w || w.going || this.over) return; w.going = true; await w.account.clock().catch(() => {}); if (this.goes) { this.goes = false; w.purse.set({ running: true }); } w.run(); }
  /** Another copy of the service has the turn: this one sends nothing any more and leaves all as it stands. */
  quiet() { this.over = true; clearTimeout(this.late); if (this.w) { this.w.over = true; this.w.turn = (this.w.turn || 0) + 1; this.w.feed?.stop?.(); } }
  /** The key comes. It is asked at the exchange first, then locked and given to the memory, and only then it is said that it is here. */
  async take({ key, secret, state = null }) {
    if (this.w?.purse.c.running || this.held) throw Error("Сначала останови бота и закрой сделку"); const k = Vault.clean({ key, secret }), seen = await recognise(k, { fetch: this.net }); k.net = seen.net; if (!seen.rights.trade) throw Error("Ключ только для чтения: у него нет права на ордера");
    this.w && (this.w.over = true); const was = this.box?.mark, mark = createHmac("sha256", this.key).update(k.key).digest("hex").slice(0, 16); if (state) writeSafe(this.path(STATE), JSON.stringify({ ...state, config: { ...state.config, running: false } })); else if (was && was !== mark) rmSync(this.path(STATE), { force: true });
    writeSafe(this.path(KEYS), JSON.stringify({ v: 1, locked: lock(this.key, Buffer.from(JSON.stringify(k))), tail: k.key.slice(-4), net: k.net, rights: seen.rights, mark, t: this.now() })); this.error = null; this.furnish(); if (this.w) this.w.balance = seen.balance; await this.keep(); return this.view();
  }
  static feed() { return new Feed(new Bybit({ net: "live" }), STREAMS.live); }
  async drop() { if (this.w?.purse.c.running || this.held) throw Error("Сначала останови бота и закрой сделку"); if (this.w) this.w.over = true; for (const f of [KEYS, STATE]) for (const e of ["", ".bak"]) if (existsSync(this.path(f + e))) rmSync(this.path(f + e)); this.box = this.w = null; await this.keep(); }
  /** The same answers as the Trobot at home gives to its own page. */
  async page(path) {
    if (path === "/api/real") return this.w ? { boot: "cloud", ...this.desk.state("real"), vault: { made: true, open: true, login: "", key: { net: this.w.net, tail: this.box.tail }, rights: this.box.rights, balance: this.w.balance } } : { place: "real", closed: true, vault: { made: this.made, open: false, login: "", key: null, error: this.error } };
    if (!this.w) throw Error(this.error || "Ключа биржи на сервере ещё нет"); const tf = Number(path.split("tf=")[1]) || 60; return path.startsWith("/api/chart") ? this.desk.chart("real", this.desk.TF[tf] ? tf : 60) : this.desk.flow("real");
  }
  async command({ do: what, patch, sure, side, all, part, key, now, kind, price }) {
    const w = this.w; if (!w) throw Error("Ключа биржи здесь нет"); const p = w.purse;
    if (what === "set") { const x = allowed(patch, p.c); if (x.running === true && !p.c.running) { if (sure !== true) throw Error("Нужно подтверждение"); w.start(); } w.chosen(x); p.set(x); }
    else if (what === "flat") p.flat("Стоп-кран"); else if (what === "out" && key) p.shut(String(key), now === true); else if (what === "out") p.softly(side === 1 || side === -1 ? side : 0); else if (what === "lever" && (side === "Buy" || side === "Sell")) { for (const e of [p.engines.get(p.c.symbol), p.engines.get(p.c.symbol + DOWN)]) e?.lever(side, all === true); } else if (what === "enter" && (side === 1 || side === -1)) { if (sure !== true) throw Error("Нужно подтверждение"); w.start(); p.enter(p.c.symbol, side, part, undefined, undefined, { kind, price }); } else if (what === "unenter") p.unbid(String(key)); else if (what === "drop") { await this.drop(); return { made: false }; } else if (what === "draft") w.draft = patch && typeof patch === "object" ? patch : null; else if (what !== "look") throw Error("Неизвестная команда");
    if (what !== "look" && what !== "draft") { writeSafe(this.path(STATE), JSON.stringify(w.state())); this.said = p.c.running; await this.keep(); } return this.view();
  }
  view() {
    const w = this.w; if (!w) return { made: this.made, error: this.error }; const p = w.purse, c = p.c;
    return { made: true, net: w.net, tail: this.box.tail, until: this.box.rights?.until || null, money: w.balance?.equity ?? null, at: w.at || null, error: w.error || this.error, running: c.running, bot: p.equity(), funds: c.funds, coins: p.coins, config: { mode: c.mode, longs: c.longs, shorts: c.shorts, lever: c.lever, maxLoss: c.maxLoss, tf: c.tf, rule: c.rule, lines: c.lines, symbol: c.symbol },
      held: [...p.engines].map(([symbol, e]) => ({ symbol, price: e.broker.price || null, qty: e.broker.qty, avg: e.broker.avg, open: e.broker.qty * (e.broker.price - e.broker.avg), goal: e.broker.aim?.goal ?? null, stop: e.broker.aim?.trail ?? e.broker.aim?.stop ?? null, guard: e.broker.stop || null, orders: e.broker.orders.map((o) => ({ role: o.role, side: o.side, price: o.price ?? null, qty: o.qty, sent: !!o.sent })), halted: e.halted || null })),
      fills: [...p.engines].flatMap(([symbol, e]) => e.broker.fills.slice(-20).map((f) => ({ symbol, time: f.time, side: f.side, price: f.price, qty: f.qty, fee: f.fee, profit: f.profit, role: f.role }))).sort((x, y) => y.time - x.time).slice(0, 20) };
  }
}
