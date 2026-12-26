import { appendFileSync, readFileSync, statfsSync } from "node:fs";
import { readSafe, writeSafe } from "./disk.mjs";
import { IceEye, score } from "./ice.mjs";
import { PlayerWatch } from "./player.mjs";
import { LiveRefill } from "./refill.mjs";
import { Stream } from "./stream.mjs";
import { Peaks, Tape, sizeOf } from "./tape.mjs";
/* The recording that goes on as long as the bot is on: the order book and the trades of several coins go to the disk, and
   the eye looks for icebergs in them at once. It needs no key and places no order. Whatever happens to it, the bot goes
   on: a full disk or a lost line stops the recording and says so, nothing more. */
export const COINS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT", "SUIUSDT", "LINKUSDT"];
export class Recorder {
  constructor({ file, journal, dir, socket = globalThis.WebSocket, url, free = freeOf, eye = {}, small = {}, player = {}, players = null }) {
    const s = readSafe(file) || {}; Object.assign(this, { file, journal, socket, url, free, eye, small0: small, player, players, on: s.on === true, coins: Array.isArray(s.coins) && s.coins.length ? s.coins : COINS, dir: s.dir || dir, mb: s.mb > 0 ? s.mb : 10000, seconds: s.seconds || 0, error: null, before: 0, list: [] });
    this.tapes = new Map(); this.recall(); this.lose(); if (this.on) this.open();
  }
  save() { const { on, coins, dir, mb, seconds } = this; try { writeSafe(this.file, JSON.stringify({ on, coins, dir, mb, seconds })); } catch (e) { this.error = e.message; } }
  // Two lines for each iceberg: when it was noticed, and when all its minutes are known. The last word counts.
  recall() { const m = new Map(); try { for (const row of readFileSync(this.journal, "utf8").split("\n")) try { const e = JSON.parse(row); m.set(e.id, e); } catch { /* a half of a line */ } } catch { /* the first time */ } this.list = [...m.values()].slice(-5000); }
  // Nobody has looked any more: how such an iceberg ended is not known.
  lose() { for (const e of this.list) if (!e.end) { e.end = Math.max(e.t, this.last || 0); e.cut = true; } }
  note(what, e) { if (what === "new") { this.list.push(e); if (this.list.length > 5000) this.list.shift(); } try { appendFileSync(this.journal, JSON.stringify(e) + "\n"); } catch (x) { this.error = x.message; } }
  // Who hides behind equal pieces: written when noticed and when gone.
  tell(p) { if (this.players) try { appendFileSync(this.players, JSON.stringify(p) + "\n"); } catch (x) { this.error = x.message; } }
  set(on) { if (on === this.on && !!this.stream === on) return; this.on = on; this.save(); if (on) this.open(); else this.close(); }
  open() {
    this.error = null; if (this.stream) return;
    if (!this.socket) { this.error = "Для записи нужен Node.js 22 или новее"; return; }
    try {
      this.before = sizeOf(this.dir); this.tapes = new Map(this.coins.map((s) => [s, new Tape(this.dir, s)])); if (this.full()) return;
      this.eyes = new Map(this.coins.map((s) => [s, new IceEye(s, { ...this.eye, on: (what, e) => this.note(what, e) })])); this.small = new Map(this.coins.map((s) => [s, { live: new LiveRefill(), eye: new IceEye(s, { times: 0.7, hits: 10, part: 0.1, kind: "r", ...this.small0, on: (what, e) => this.note(what, e) }) }])); this.who = new Map(this.coins.map((s) => [s, new PlayerWatch(s, { count: 80, ...this.player, on: (what, p) => this.tell(p) })])); this.heard = new Map(this.coins.map((s) => [s, []])); this.most = new Map(this.coins.map((s) => [s, new Peaks()]));
      this.stream = new Stream(this.coins, { book: (s, b, t, fresh, piece, at) => { this.most.get(s).rise(piece); this.small.get(s).live.piece(at, piece, fresh); }, trades: (s, l) => { this.tapes.get(s).trade(l); this.heard.get(s).push(...l); this.small.get(s).live.trade(l); }, state: () => { for (const t of this.tapes.values()) t.hole(); } }, { socket: this.socket, ...(this.url ? { url: this.url } : {}) });
      this.stream.start(); this.since = Date.now(); this.clock = setInterval(() => this.second(), 1000);
    } catch (e) { this.fail("Запись не началась: " + e.message); }
  }
  second(now = Date.now()) {
    try {
      let any = false;
      for (const [s, b] of this.stream.books) if (b.ready) { any = true; const l = this.heard.get(s).splice(0), peak = this.most.get(s).take(b.sides, l); this.tapes.get(s).second(b, now, peak); const v = b.view(), r = this.small.get(s); this.eyes.get(s).second(now, v, l, peak); r.eye.second(now, v, l, null, r.live.look()); const w = this.who.get(s); w.add([...l].sort((x, y) => x.time - y.time)); w.look(now); }
      if (any) { this.seconds += 1; this.last = now; }
      const bad = [...this.tapes.values()].find((t) => t.failed); if (bad) throw Error(bad.failed);
      if (++this.n % 60 === 0) { this.save(); this.full(); }
    } catch (e) { this.fail("Запись остановилась: " + e.message); }
  }
  n = 0;
  get bytes() { return this.before + [...this.tapes.values()].reduce((n, t) => n + t.bytes, 0); }
  full() {
    const why = this.bytes > this.mb * 1e6 ? `Записи заняли ${Math.round(this.mb / 1000)} ГБ, больше не пишу` : this.free(this.dir) < 2e9 ? "На диске осталось меньше 2 ГБ, запись остановлена" : null;
    if (why) this.fail(why); return !!why;
  }
  fail(why) { this.close(); this.error = why; }
  close() { clearInterval(this.clock); this.stream?.stop(); this.stream = null; this.lose(); return Promise.all([...this.tapes.values()].map((t) => { this.before += t.bytes; const end = t.close(); t.bytes = 0; return end; })); }
  view(symbol) {
    const say = ({ id, after, mid, ...e }) => ({ ...e, m15: after[15] ?? null });
    return { on: this.on, live: !!this.stream && Date.now() - (this.last || this.since) < 15000, coins: this.coins, gb: this.bytes / 1e9, hours: this.seconds / 3600, error: this.error, list: this.list.slice(-14).reverse().map(say), here: this.list.filter((e) => e.symbol === symbol).slice(-60).map(say), score: [5, 15, 60].map((m) => score(this.list, m)), who: this.stream ? [...this.who.values()].flatMap((w) => [...w.now.values()]).sort((x, y) => y.worth - x.worth).slice(0, 5) : [] };
  }
}
function freeOf(dir) { try { const s = statfsSync(dir); return s.bavail * s.bsize; } catch { return Infinity; } }
