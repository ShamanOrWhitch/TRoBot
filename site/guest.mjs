/* The desk of TroBot in a guest's own browser (the owner, 28.12.2026: "put the robot into the menu of the site, in that very design, with
   the palms and the clouds"). The same pages and the same core as at home; instead of the server on the owner's computer this file answers
   the desk. ONLINE is play money on the live prices of Bybit, OFFLINE is the time machine. There is no real exchange here, no wallet, no
   key and nothing to steal: what the guest plays with lies in the memory of his own browser. tools/guest.mjs builds the page; the words
   between the marks come out of server.mjs, so that the two do not part. */
import { Bybit } from "../core/bybit.mjs";
import { BASE, gather, unfold } from "../core/history.mjs"; import { prepare } from "../core/replay.mjs"; import { Flow } from "../core/flow.mjs";
import { Offline, clamp } from "../core/offline.mjs";
import { Online } from "../core/online.mjs";
import { SCALE, TRADED, cleanConfig, compass, counted, framed, handOf, ladderOf, sided, levelsOf, partsOf, piece, steps, tripsOf, wayOut } from "../core/engine.mjs";
import { atr, greater, marks } from "../core/indicators.mjs";
import { nameOf, read } from "../core/figures.mjs";
import { ODDS } from "../core/odds.mjs";
import { ENOUGH, SCOUTS, coinOf, handOn } from "../core/hands.mjs";
import { DOWN, PAIR, RULES, drawn, isDown, isPair, isSymbol, pairCandles } from "../core/pair.mjs";
import { Feed, STREAMS } from "../core/stream.mjs";
// A browser gives its fetch only to the window itself.
const outside = window.fetch.bind(window); window.fetch = outside;
const YEARS = 2.5 * 365 * 864e5, base = new URL("./", document.currentScript?.src || location.href), api = new Bybit();
const memory = (k) => { try { return JSON.parse(localStorage.getItem("trobot-guest-" + k)); } catch { return null; } }, remember = (k, x) => { if (window.trobotStill) return; try { localStorage.setItem("trobot-guest-" + k, JSON.stringify(x)); } catch { /* no room: the game goes on, it only is not remembered */ } };
/* The years behind: all the coins of the home desk lie by the page and are opened when they are needed; any other one is asked from the exchange. */
const COINS = ["XRPUSDT", "SOLUSDT", "DOGEUSDT", "ETCUSDT", "ADAUSDT", "BTCUSDT", "ETHUSDT", "LTCUSDT", "OPUSDT", "CHZUSDT"], BASKET = COINS.slice(0, 5);
const PACKED = Object.fromEntries([PAIR, ...COINS].map((s) => [s, 1]));
/* The candles of a coin, four and a half years of them: squeezed, byte beside like byte, every quarter of an hour in turn (tools/guest.mjs). */
async function unpack(b) {
  if (new Uint8Array(b, 0, 2)[0] === 31) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const [t0, n] = new Float64Array(b.slice(0, 16)), a = new Uint8Array(b, 16), z = new Uint8Array(n * 20); for (let k = 0; k < 20; k += 1) for (let i = 0, j = k * n; i < n; i += 1) z[i * 20 + k] = a[j + i]; const x = new Float32Array(z.buffer), out = new Array(n);
  for (let i = 0, j = 0; i < n; i += 1, j += 5) out[i] = { t: t0 + i * BASE, o: x[j], h: x[j + 1], l: x[j + 2], c: x[j + 3], v: x[j + 4] }; return out;
}
class GuestHistory {
  constructor() { this.kept = new Map(); this.facts = new Map(); this.early = new Map(); this.asked = new Map(); }
  // The days before the archive, for the levels and the picture; without them the game goes on as well.
  years(s) { return this.early.get(s) || []; }
  look(s) { if (!this.asked.has(s)) this.asked.set(s, !PACKED[s] || isPair(s) || s === "OPUSDT" ? Promise.resolve([]) : outside(new URL(`history/${s}-old.bin?v=1`, base)).then(async (r) => { if (!r.ok) throw Error(r.status); const l = unfold(JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text())); this.early.set(s, l); return l; }).catch(() => [])); return this.asked.get(s); }
  get coins() { return [...new Set([...Object.keys(PACKED), ...this.kept.keys()])].sort(); }
  has(s) { return this.kept.has(s); }
  candles(s) { return this.kept.get(s) || []; }
  // The averages want some weeks before the first deal.
  start(s) { const a = this.kept.get(s)?.[0]?.t; return a ? a + 45 * 864e5 : 0; }
  info(s) { return this.facts.get(s) || { funding: [], rules: null }; }
  async open(s) {
    if (this.kept.has(s)) return; await this.look(s); const r = await fetch(new URL(`history/${s}.bin?v=2`, base)); if (!r.ok) throw Error("история не открылась"); const got = await r.arrayBuffer(); if (!isPair(s)) { this.facts.set(s, await (await fetch(new URL(`history/${s}.json?v=2`, base))).json()); this.kept.set(s, await unpack(got)); return; } const b = got, [t0, n] = new Float64Array(b.slice(0, 16)), x = new Float32Array(b.slice(16)), pair = isPair(s), out = new Array(n);
    for (let i = 0, j = 0; i < n; i += 1) { const t = t0 + x[j++] * BASE; out[i] = { t, o: x[j], h: x[j + 1], l: x[j + 2], c: x[j + 3], v: x[j + 4] }; j += 5; }
    this.facts.set(s, pair ? { funding: [], rules: RULES } : await (await fetch(new URL(`history/${s}.json?v=2`, base))).json()); this.kept.set(s, out);
  }
  async update(s) {
    if (PACKED[s]) await this.open(s); if (isPair(s)) { const all = await pairCandles(this.candles(s), Date.now()).catch(() => []); if (all.length) this.kept.set(s, all); return; }
    const old = this.candles(s), end = Math.floor(Date.now() / BASE) * BASE, from = old.length ? old.at(-1).t + BASE : end - YEARS, jobs = [], got = []; for (let t = from; t < end; t += 1000 * BASE) jobs.push(t);
    // Without the net the years that came with the page are enough: only a coin that did not come needs the exchange.
    try { await Promise.all([0, 1, 2, 3].map(async () => { for (let t; (t = jobs.shift()) !== undefined;) got.push(...await api.klines(s, "15", t, Math.min(end, t + 1000 * BASE) - 1)); })); } catch (e) { if (!old.length) throw e; return; }
    this.kept.set(s, [...old, ...got].sort((a, b) => a.t - b.t).filter((k, i, l) => k.t < end && (!i || k.t !== l[i - 1].t))); this.facts.set(s, { rules: this.info(s).rules || await api.rules(s), funding: this.info(s).funding });
  }
}
const history = new GuestHistory(), worlds = {}, last = {}, keeper = (n) => (now) => { if (!now && Date.now() - (last[n] || 0) < 4000) return; last[n] = Date.now(); remember(n, worlds[n].state()); }, FIRST = { config: { symbol: "XRPUSDT", funds: 100, whole: true, knives: 0.5, buyers: 0.5, shapes: 0.5, soft: true, rule: true, frame: 1440 }, coins: BASKET }, save = { online: keeper("online"), offline: keeper("offline") }, quiet = () => {};
// A desk of the first days held two coins only; what it has earned stays, the basket grows to the one of the home desk.
for (const n of ["online", "offline"]) { const was = memory(n); if (was?.coins && [...was.coins].sort().join() === "ADAUSDT,XRPUSDT") remember(n, { ...was, coins: BASKET }); }
// The old numbers in reaches of a candle have left the page: whoever had them gets the same thing told by levels.
for (const n of ["online", "offline"]) { const was = memory(n); if (was?.config?.own) remember(n, { ...was, config: { ...was.config, own: false, rule: true } }); }
for (const n of ["online", "offline"]) { const was = memory(n); if (was?.config && was.config.soft === undefined) remember(n, { ...was, config: { ...was.config, soft: true } }); }
// USDC is a token like the others, but it is poured into only when it was asked for: the old mark stood there by itself.
for (const n of ["online", "offline"]) { const was = memory(n); if (was?.config && was.config.flip === undefined) remember(n, { ...was, config: { ...was.config, cash: false, flip: false } }); }
worlds.online = new Online(api, memory("online") || FIRST, quiet, save.online); worlds.online.feed = new Feed(api, STREAMS.live); worlds.online.years = (s) => history.look(s); worlds.online.flow = new Flow(history, memory("online")?.flow, quiet, save.online); worlds.online.flowOn = memory("online")?.flowOn === true;
worlds.offline = new Offline(history, memory("offline") || FIRST, quiet, save.offline, { list: memory("tries") || [], save() { remember("tries", this.list); } });
const vault = { view: () => ({ made: false, open: false }) }, tape = { view: () => null, set() { throw Error("Запись айсбергов ведёт только Тробот на своём компьютере"); } }, cells = null, dir = "", join = (...a) => a.join("/"), mkdirSync = quiet, writeSafe = quiet;
/*=SERVER=*/
// First the coin that is looked at, then the rest of the basket. Whoever chooses another one meanwhile waits a moment and is not refused.
let opened = null, turn = Promise.resolve(); const off = worlds.offline, bring = (list) => turn = turn.then(async () => { const need = [...new Set(list)].filter((s) => !history.has(s)); if (need.length) { off.error = null; await fetchHistory(need); } if (!off.couple) off.now = Math.max(off.now, ...off.seen.map((s) => off.first(s))); off.settle(); });
// One coin at once, beside the queue.
const one = async (s) => { if (history.has(s)) return; await history.update(s).catch(() => {}); if (history.has(s)) { off.forget(s); if (!off.couple && off.seen.includes(s)) off.now = Math.max(off.now, off.first(s)); off.settle(); } };
const past = () => opened ||= bring([off.purse.c.symbol, ...off.purse.active, PAIR]);
// The catcher watches all the coins whose years lie by the page.
let gathered = false;
const answer = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json" } });
window.fetch = async (url, options) => {
  const u = String(url?.url || url); if (!u.startsWith("/api/")) return outside(url, options); const q = u.split(/[/?]/)[2];
  try {
    if (q === "vault") return answer(200, vault.view()); if (q === "solana" || q === "real" || q === "pair" || /^(chart|flow)-real$/.test(q)) { const r = await window.trobotHome.get(u, options); if (r.body.boot) r.body.boot = boot; return answer(r.status, r.body); }
    const look = /^\/api\/(chart|flow)-(online|offline)(?:\?tf=(\d+))?$/.exec(u); if (look) { const tf = TF[look[3]] ? Number(look[3]) : 60; if (look[2] === "online" && worlds.online.flowOn) await one(PAIR); if (look[2] === "offline") { past(); await one(off.purse.c.symbol); } return answer(200, await (look[1] === "chart" ? chart(look[2], tf) : flow(look[2]))); }
    if (q !== "online" && q !== "offline") return answer(404, { error: "Этого в гостевом пульте нет" });
    if (q === "offline") { past(); if ((off.purse.watch || off.purse.c.mode === "figure") && !gathered) { gathered = true; bring(COINS).then(() => { if (off.purse.watch || off.purse.c.mode === "figure") off.purse.sync(); }); } }
    if (options?.method !== "POST") return answer(200, { boot, ...state(q) });
    const o = JSON.parse(options.body); if (q === "offline" && o.do === "coin") { const s = String(o.symbol || "").toUpperCase(); past(); if (isSymbol(s)) await one(s); await another(s, o.day); worlds.offline.settle(); } else { command(q, o); if (q === "online" && worlds.online.watch && o.do !== "draft" && o.do !== "scan") { worlds.online.pressed(o); window.trobotLive.changed?.(o); } } return answer(200, { boot, ...state(q) });
  } catch (e) { return answer(400, { error: e.message }); }
};
// For the cabinet: the robot of the site is shown on this desk, and told what has been pressed (site/cabinet.js).
window.trobotLive = { get: () => JSON.stringify(worlds.online.state()), adopt: (x) => { worlds.online.adopt(x); if (x.flow) worlds.online.flow.adopt(x.flow); else worlds.online.flow.watch = true; if (x.flowOn !== undefined) worlds.online.flowOn = x.flowOn === true; save.online(true); }, press: (o) => { command("online", o); worlds.online.pressed(o); }, get running() { return world("online").purse.c.running; }, get lived() { return worlds.online.flowOn ? worlds.online.flow.now : worlds.online.lived; }, changed: null };
worlds.online.run(); worlds.online.flow.run(); worlds.offline.run(); addEventListener("pagehide", () => { for (const n of ["online", "offline"]) save[n](true); });
