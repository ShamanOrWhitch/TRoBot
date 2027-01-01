import { createServer } from "node:http";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Bybit } from "./core/bybit.mjs";
import { CellStore } from "./core/cells.mjs";
import { readSafe, writeSafe } from "./core/disk.mjs";
import { BASE, History, gather } from "./core/history.mjs"; import { prepare } from "./core/replay.mjs"; import { Flow } from "./core/flow.mjs";
import { Account, Real, recognise } from "./core/live.mjs";
import { Offline, clamp } from "./core/offline.mjs";
import { Online } from "./core/online.mjs";
import { Passes, SITES, asked } from "./core/site.mjs";
import { SCALE, TRADED, cleanConfig, ladderOf, compass, counted, framed, handOf, levelsOf, partsOf, piece, sided, steps, tripsOf, wayOut } from "./core/engine.mjs"; import { again, atr, greater, marks } from "./core/indicators.mjs";
import { nameOf, read, shown } from "./core/figures.mjs";
import { ODDS } from "./core/odds.mjs";
import { Collector, POOLS } from "./core/collector.mjs";
import { TOKENS } from "./core/swap.mjs"; import { chart as solChart } from "./core/fuel.mjs";
import { People } from "./core/people.mjs";
import { knowledge, runsOf } from "./core/couple.mjs";
import { Room } from "./core/room.mjs"; import { pairAt } from "./core/pairview.mjs";
import { seal, unseal } from "./core/seal.mjs";
import { hoursOf, levels } from "./core/levels.mjs";
import { ENOUGH, SCOUTS, coinOf, handOn } from "./core/hands.mjs"; import { worth } from "./core/learned.mjs";
import { DOWN, MINTS, PAIR, drawn, isDown, isPair, isSymbol } from "./core/pair.mjs";
const { ATLAS, POLIS } = MINTS;
import { OrcaWatch } from "./core/orca.mjs";
import { Recorder } from "./core/recorder.mjs";
import { Feed, STREAMS } from "./core/stream.mjs";
import { Vault } from "./core/vault.mjs";
import { pack, prove } from "./core/move.mjs"; import { giving } from "./core/cloud.mjs";

const here = new URL("./", import.meta.url), port = Number(process.env.TROBOT_PORT) || 8377, dir = process.env.TROBOT_DATA || fileURLToPath(new URL("data", here));
mkdirSync(dir, { recursive: true });
const log = (name) => (e) => { try { appendFileSync(join(dir, name + "-operations.jsonl"), JSON.stringify({ at: Date.now(), ...e }) + "\n"); } catch (x) { console.error(x.message); } };
const keeper = (name) => { let last = 0; return (now) => { if (!now && Date.now() - last < 1500) return; last = Date.now(); try { writeSafe(join(dir, (worlds[name].file || name) + ".json"), JSON.stringify(worlds[name].state()), true); } catch (e) { worlds[name].error = "Не могу записать на диск: " + e.message; } }; };
const api = new Bybit(), history = new History(join(dir, "history"), api), save = { online: keeper("online"), offline: keeper("offline"), real: keeper("real") }, worlds = {};
worlds.online = new Online(api, readSafe(join(dir, "online.json")), log("online"), save.online); worlds.online.feed = new Feed(api, STREAMS.live); worlds.online.years = (s) => history.years(s); worlds.online.flow = new Flow(history, readSafe(join(dir, "online.json"))?.flow, log("online"), save.online); worlds.online.flowOn = readSafe(join(dir, "online.json"))?.flowOn === true;
// After a power cut the play account goes on by itself. The real exchange never does: there START is the owner's alone.
if (readSafe(join(dir, "online.json"))?.config?.running === true) worlds.online.purse.set({ running: true });
worlds.offline = new Offline(history, readSafe(join(dir, "offline.json")), log("offline"), save.offline, { list: readSafe(join(dir, "tries.json"))?.list || [], save() { try { writeSafe(join(dir, "tries.json"), JSON.stringify({ list: this.list })); } catch (e) { console.error(e.message); } } });
const tape = new Recorder({ file: join(dir, "tape.json"), journal: join(dir, "ice.jsonl"), players: join(dir, "players.jsonl"), dir: join(dir, "tape") }), cells = new CellStore(tape);
// The owner's positions on Orca: only looked at, by a public address that stays on this disk.
// The net itself, with nobody's address: prices and pools for all.
const orca = new OrcaWatch({ file: join(dir, "net.json") });
// Our own collector: play money, the real pool. The middle is that of all days since 2021, from the same candles the time machine has.
async function years() { await history.update(PAIR); people.each((r) => r.cabinet.forget()); const days = new Map(); for (const k of history.candles(PAIR)) days.set(Math.floor((k.t + 9e5) / 864e5), [k.c, Math.sqrt(k.c) * k.v]); return [...days].map(([d, x]) => [d, ...x]); }
const collector = new Collector({ file: join(dir, "collector.json"), ask: (path) => orca.ask(path), past: years }), rate = { usd: null, sol: null, at: 0 };
// POLIS and ATLAS counted in SOL, for the good moment to fill up the fees.
let solar = null; async function lookSolar() { try { solar = await solChart(); } catch { /* the last one stays */ } }
async function lookRate() { try { const [p, a, s] = (await Promise.all([TOKENS.POLIS.mint, TOKENS.ATLAS.mint, "So11111111111111111111111111111111111111112"].map((m) => orca.ask("/tokens/" + m)))).map((x) => Number(x?.priceUsdc)); if (p > 0 && a > 0 && s > 0) Object.assign(rate, { usd: [p, a], sol: s, at: Date.now() }); } catch { /* the last one stays, with its age */ } }
// Real money: each person has a room of his own behind his own login.
const common = { candles: () => history.candles(PAIR), rate: () => (rate.usd ? rate : null), solar: () => solar, play: () => worlds.offline.purse.c, get boot() { return boot; } }, people = new People({ dir, room: (d) => new Room({ dir: d, common, seal, unseal }) });
const passes = new Passes({ file: join(dir, "passes.json") });
const solana = (who) => who ? { ...who.room.view(), who: who.name, own: collector.view(), levels: rows.list, volumes: rows.fine || [] } : { place: "solana", boot, door: people.door() };
async function personal(o, header) {
  const what = String(o.do || ""); if (what === "make" || what === "enter") { const t = await people[what](o.name, o.password, o.keep === true); return { ...solana(people.who(t)), session: t }; } if (what === "leave") { people.leave(header); return solana(null); }
  const who = people.who(header); if (!who) return solana(null); if (what === "password") { await people.password(who.id, o.old, o.fresh); passes.drop(who.id); return solana(null); }
  return deed(o, who);
}
async function deed(o, who) {
  const what = String(o.do || "");
  if (what === "start") await collector.start({ pool: o.pool, width: o.width, rule: o.rule, shape: o.shape, step: o.step, cash: o.cash === true, money: o.money }); else if (what === "stop") collector.stop(o.id); else { if (what === "look") collector.look(); const r = await who.room.command({ ...o, do: what }); if (r.only) return { key: r.key }; return { ...solana(who), ...r }; } return solana(who);
}
/* The pair as it goes now, for the cabinet: the history and, at its end, the price of this minute. */
let pairKept = null, hoursKept = null;
/* All the years for the chart that is moved by hand: the moment and the price at its end. The archive has a price in four hours, the pool itself every hour of the last half a year. */
function pairHours() { const C = history.candles(PAIR), fine = rows.kept.trades.filter((x) => x[2] && x[3] > 0).sort((a, b) => a[2] - b[2]); if (hoursKept?.n !== C.length || hoursKept.at !== rows.kept.at) { const out = []; for (const k of C) { if (fine.length && k.t >= fine[0][2]) break; const t = Math.floor(k.t / 36e5) * 36e5; if (out.at(-1)?.[0] === t) out.at(-1)[1] = +k.c.toPrecision(7); else out.push([t, +k.c.toPrecision(7)]); } for (const x of fine) out.push([x[2], +x[3].toPrecision(7)]); const end = fine.at(-1)?.[2] || Infinity; for (const k of C) if (k.t > end) out.push([k.t, +k.c.toPrecision(7)]); hoursKept = { n: C.length, at: rows.kept.at, points: out }; } return hoursKept; }
function pairNow(tf) { const C = history.candles(PAIR); if (!C.length) throw Error("Нет истории пары"); if (pairKept?.n !== C.length) pairKept = { n: C.length, knows: knowledge(C) }; return pairAt(C, pairKept.knows, rate, tf, Date.now()); }
/* Where the volumes are: what stands in the pools now, every half an hour, and what has been changed in the last months, once a day. */
const rows = { list: null, busy: false, kept: readSafe(join(dir, "levels.json")) || { at: 0, trades: [] } };
async function lookLevels() {
  const mid = collector.usual; if (rows.busy || !mid) return; rows.busy = true;
  try { if (Date.now() - rows.kept.at > 864e5 || rows.kept.trades[0]?.length < 4) { const trades = await hoursOf(Object.keys(POOLS)[0]); if (trades.length) { rows.kept = { at: Date.now(), trades }; writeSafe(join(dir, "levels.json"), JSON.stringify(rows.kept)); } }
    const lines = Array.from({ length: 91 }, (_, i) => mid * 1.05 ** (i / 3 - 15)), r = await levels({ rpc: (m, p) => orca.rpc(m, p), ask: (p) => orca.ask(p), pools: Object.keys(POOLS), lines, trades: async () => rows.kept.trades }); rows.fine = lines.slice(0, -1).map((lo, i) => ({ lo, hi: lines[i + 1], stand: Math.round(r.stand[i]), traded: Math.round(r.traded[i]) }));
    // The table keeps its rows of 5%: three thin ones in each.
    rows.list = Array.from({ length: 30 }, (_, i) => rows.fine.slice(i * 3, i * 3 + 3)).map((l) => ({ price: l[0].lo, to: l[2].hi, stand: l.reduce((a, x) => a + x.stand, 0), traded: l.reduce((a, x) => a + x.traded, 0) })).reverse(); } catch { /* in half an hour again */ } finally { rows.busy = false; }
}
const DAY = 864e5, loading = { text: null };
async function another(symbol, day) { if (!isSymbol(symbol)) throw Error("Напиши монету, например SOL"); if (!history.has(symbol)) { if (loading.text) throw Error(loading.text); await fetchHistory([symbol]); if (!history.has(symbol)) throw Error(worlds.offline.error || "Такой монеты на Bybit нет"); } worlds.offline.pick(symbol, day); save.offline(true); }
async function fetchHistory(list) {
  if (loading.text) return;
  try { for (const [i, c] of list.entries()) { loading.text = `Качаю ${c}, ${i + 1} из ${list.length}`; await history.update(c); worlds.offline.forget(c); } loading.text = null; worlds.offline.settle(); } catch (e) { loading.text = null; worlds.offline.error = "История не скачалась: " + e.message; }
}

/* The exchange behind the login: the owner's real account, his demo account with the real prices, or the test exchange.
   The world of the exchange lives from the login to the leaving; START in it is a separate, confirmed press. */
const vault = new Vault(join(dir, "vault.json")), exchange = { rights: null, balance: null, at: 0, error: null };
const forgetExchange = () => Object.assign(exchange, { rights: null, balance: null, at: 0, error: null });
function connect(key, seen) {
  if (worlds.real) return;
  const account = new Account(key), file = `real-${key.net}-${createHash("sha256").update(key.key).digest("hex").slice(0, 8)}`, name = "real";
  const market = key.net === "testnet" ? new Bybit({ net: "testnet" }) : api, w = new Real(market, account, readSafe(join(dir, file + ".json")), log(file), (now) => worlds.real === w && save.real(now));
  Object.assign(w, { file, net: key.net, rights: seen?.rights || null, feed: new Feed(market, key.net === "testnet" ? STREAMS.testnet : STREAMS.live) }); worlds[name] = w; account.clock().catch(() => {}).then(() => w.run());
}
async function disconnect() { const w = worlds.real; if (w) { await w.leave(); worlds.real = null; } }
async function readExchange(key = vault.key) {
  const seen = await recognise(key); Object.assign(exchange, { rights: seen.rights, balance: seen.balance, at: Date.now(), error: null }); return seen;
}
/* The exchange goes to live at the server (the owner, 31.12.2026). Here it is stopped for good first, so that two robots never hold one account; the key is locked for the service
   alone and given with the owner's login of the site. Only when the service says that it has it, the key here is thrown away. */
const CLOUD = process.env.TROBOT_CLOUD || "https://trobot-clock.onrender.com";
async function moveExchange(name, password) {
  const w = worlds.real; if (!vault.key || !w) throw Error("Ключа биржи здесь нет"); if (vault.key.net !== "live") throw Error("Переносится только настоящий счёт"); if (w.purse.c.running) throw Error("Сначала нажми ПАУЗА"); if (w.purse.held) throw Error("Сначала закрой сделку: переносим пустой счёт"); let own = null; people.each((r) => { if (r?.robot?.moved && r.robot.address) own ||= r.robot; }); if (!own && (!name || !password)) throw Error("Введи логин и пароль, с которыми входишь на сайте");
  const speak = async (path, body) => { let r; try { r = await fetch(CLOUD + path, { method: body ? "POST" : "GET", signal: AbortSignal.timeout(60000), headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }); } catch { throw Error("Сервер не отвечает, повтори через минуту"); } const x = await r.json().catch(() => null); if (!r.ok || !x) throw Error(x?.error || "Сервер ответил " + r.status); return x; };
  const hello = await speak("/trobot-watch"); if (!hello.box || !hello.robot?.ready) throw Error("Сервер ещё не готов, повтори через минуту"); if (!hello.robot.bourse) throw Error("Сервер ещё старый, его надо обновить");
  const key = { ...vault.key }; await disconnect(); const state = { ...w.state() };
  try { const t = Date.now(), who = name && password ? { name, password } : { mark: prove(await own.seed(), giving(t, key.key)) }, r = await speak("/bourse", pack(hello.box, { v: 1, t, ...who, key: key.key, secret: key.secret, state })); if (r.took !== true || r.tail !== key.key.slice(-4)) throw Error("Сервер не подтвердил ключ"); }
  catch (e) { connect(key, { rights: exchange.rights }); throw e; }
  vault.keep(null); vault.data.gone = Date.now(); vault.save(); forgetExchange(); settle(vault.data.gone); return true;
}
/* The owner has said it many times (31.12.2026: "он должен уже давно перейти был на сервер"): he opens the lock with his password, and the exchange goes to the server by itself as soon
   as no deal stands. Nothing else is asked of him. */
const going = { say: "", busy: false };
async function goAway() {
  if (going.busy || process.env.TROBOT_STAY) return; going.busy = true;
  try { for (let i = 0; i < 40 && vault.key; i += 1) { const w = worlds.real; if (w?.at && w.balance && !w.error) { if (w.purse.held) { going.say = "Переедет на сервер сам, как только закроется сделка."; await new Promise((ok) => setTimeout(ok, 15000)); i -= 1; continue; } if (w.purse.c.running) w.purse.set({ running: false }); going.say = "Переезжаю на сервер…"; try { await moveExchange(); going.say = ""; return; } catch (e) { going.say = "Переезд не вышел: " + e.message + ". Пробую ещё."; } } await new Promise((ok) => setTimeout(ok, 5000)); } } finally { going.busy = false; }
}
const opened = async () => { if (!vault.key) return; const seen = await readExchange().catch((e) => { exchange.error = e.message; }); connect(vault.key, seen); if (vault.key?.net === "live") goAway(); };
const remember = async (keep) => { if (keep === true) await vault.remember(seal).catch((e) => console.error("вход не запомнен:", e.message)); else vault.strange(); };
/* After a start: who asked to be remembered is let in without the password. And when the exchange lives at the server already, the page must not ask for a login that is of no use. */
/* One place (the owner, 31.12.2026: "у нас программа запущена сразу в двух местах, что противоречит правилу"). When both the Trobot and the exchange live at the server, this computer runs
   nothing at all: no bots, no streams; its page leads to the site. What was here stays on the disk, and /?here opens the old page, for him who puts a key here again. */
const SITE = "https://walkingyog.com/trobot/#real", awayFile = join(dir, "served.json");
const robotsMoved = () => { let n = 0, all = true; people.each((r) => { if (r?.robot?.address) { n += 1; if (!r.robot.moved) all = false; } }); return n > 0 && all; };
const served = () => !!readSafe(awayFile)?.at && robotsMoved() && !vault.key;
const settle = (at) => { going.at = at; if (robotsMoved()) writeSafe(awayFile, JSON.stringify({ at })); };
async function wakeVault() {
  try { if (await vault.recall(unseal)) await opened(); } catch (e) { console.error("запомненный вход не открылся:", e.message); }
  if (vault.data?.gone && !vault.key) settle(vault.data.gone); going.at ||= readSafe(awayFile)?.at || null; const mine = robotsMoved(), look = async () => { if (vault.key || going.at) return; try { const b = (await (await fetch(CLOUD + "/trobot-watch", { signal: AbortSignal.timeout(20000) })).json()).robot?.bourse; if (b?.made) { settle(Date.parse(b.at) || Date.now()); return; } } catch { /* asked again */ } setTimeout(look, 60000).unref(); }; if (mine) await look();
}
async function vaultCommand({ do: what, login, password, key, secret, keep }) {
  if (what === "create") { await vault.create(login, password); await remember(keep); }
  else if (what === "unlock") { await vault.unlock(login, password); await remember(keep); await opened(); }
  else if (what === "lock") { await disconnect(); vault.strange(); vault.lock(); forgetExchange(); }
  else if (what === "key") { if (!vault.open) throw Error("Сначала войди"); const k = Vault.clean({ key, secret }), seen = await readExchange(k); k.net = seen.net; vault.keep(k); delete vault.data.gone; going.at = null; writeSafe(awayFile, "{}"); vault.save(); connect(k, seen); if (k.net === "live") goAway(); }
  else if (what === "drop") { if (worlds.real?.purse.held) throw Error("Сначала закрой позиции: СТОП-КРАН в режиме БИРЖА"); await disconnect(); vault.drop(); forgetExchange(); }
  else if (what === "move") await moveExchange(login, password);
  else if (what === "balance") { if (!vault.key) throw Error("Ключа нет"); await readExchange(); }
  else if (what === "forget") { await disconnect(); vault.forget(); forgetExchange(); }
  else throw Error("Неизвестная команда");
}
const vaultState = () => ({ ...vault.view(), ...(vault.open ? exchange : {}), going: going.say, gone: vault.key ? null : vault.data?.gone || going.at || null, kept: vault.kept });

const token = randomBytes(16).toString("hex"), BINS = 24;
// A page of the server that ran before this one has an old key and an old face: it sees another mark and loads itself anew.
const boot = Date.now().toString(36);
/* In ONLINE the owner chooses: the coins of the exchange, or POLIS poured into ATLAS and back (core/flow.mjs). */
const world = (place) => place === "online" && worlds.online.flowOn && worlds.online.flow || worlds[place];
function state(place) {
  const keyFor = (p, e) => [...p.engines].find(([, x]) => x === e)?.[0] || null;
  if (!worlds[place]) return { place, closed: true, vault: vault.view() };
  const w = world(place), past = place === "offline" || w.pours, p = w.purse, symbol = p.c.symbol, e = p.lead(symbol), b = e?.broker, rest = p.others(symbol, e), other = rest.find((x) => x.broker.qty) || null, v = e?.view || null, pic = w.picture(symbol), price = v?.price || pic.price, from = v?.from, to = v?.to;
  const near = (l, sign) => { const out = new Array(BINS).fill(0), step = (sign > 0 ? to - price : price - from) / BINS; for (const [q, s] of l) { const i = Math.floor((q - price) * sign / step); if (i >= 0 && i < BINS) out[i] += q * s; } return out; };
  return { place, config: p.c, coins: p.coins, error: w.error, loading: loading.text, age: place === "offline" ? null : w.at ? Date.now() - w.at : null, net: w.net || null, wealth: w.balance?.equity ?? null, now: place === "offline" ? w.now : null, speed: w.speed, price,
    view: v && { ...v, s: { ...v.s, levels: undefined } }, levels: v?.s.levels || [], depth: v && pic.book ? { b: near(pic.book.b, -1), a: near(pic.book.a, 1) } : null,
    account: { bot: p.equity() - p.box, taken: p.taken, days: place === "offline" && w.trial ? (w.now - w.trial.from) / 864e5 : null, begun: place === "offline" && w.trial ? w.trial.start : null, power: p.c.lever * p.ease, funds: p.c.funds, equity: p.equity(), fees: [...p.engines.values()].reduce((x, y) => x + y.broker.fees, 0), paid: [...p.engines.values()].reduce((x, y) => x + (y.broker.paid || 0), 0), box: p.box, worth: [...p.engines.values()].reduce((x, y) => x + Math.abs(y.broker.qty * y.broker.price), 0) }, odds: ODDS, tape: place === "offline" || w.net === "testnet" ? null : tape.view(symbol),
    hand: place === "online" && e?.rules ? e.purse : null, position: b?.qty ? { key: keyFor(p, e), qty: b.qty, avg: b.avg, easing: !!e.easing, ...(place === "real" ? { guard: b.stop || null } : {}) } : null, orders: [...b?.orders || [], ...rest.flatMap((x) => x === other && place === "real" ? x.broker.orders.map((o) => ({ ...o, beside: true })) : x.broker.orders)], twin: p.twins, handsWant: p.thin ? p.c.iso ? 0 : (p.c.whole ? 5.3 : ENOUGH) * p.active.length / p.c.lever : null, second: other ? { key: keyFor(p, other), orders: other.broker.orders.filter((o) => o.price).map((o) => ({ role: o.role, side: o.side, price: o.price, qty: o.qty, reduce: !!o.reduce })), easing: !!other.easing, guard: place === "real" ? other.broker.stop || null : null, qty: other.broker.qty, avg: other.broker.avg, stop: other.broker.aim?.trail ?? other.broker.aim?.stop ?? null, goal: other.broker.aim?.goal ?? null, near: other.broker.aim?.near ?? null } : null,
    basket: [...p.engines].map(([s, x]) => ({ key: s, easing: !!x.easing, after: x.view?.s?.after || null, symbol: coinOf(s), side: handOn(s) ? 0 : p.twins ? isDown(s) ? -1 : 1 : 0, hand: handOn(s), price: x.view?.price || x.broker.price, qty: x.broker.qty, avg: x.broker.avg, open: x.broker.qty * (x.broker.price - x.broker.avg), stop: x.broker.qty ? x.broker.aim?.trail ?? x.broker.aim?.stop ?? null : null, goal: x.broker.qty ? x.broker.aim?.goal ?? null : null, auto: x.auto, mode: x.view?.mode, poor: x.view?.poor || null, halted: x.halted || null, leaving: x.leaving || null })),
    fills: past && w.couple ? w.couple.deals.filter((d) => d.kind !== "put" && d.kind !== "pay").slice(-60).map((d) => ({ symbol, time: d.t, side: d.kind === "buy" || d.kind === "in" ? "Buy" : "Sell", price: d.price, qty: d.coins[0], profit: null, role: d.kind })) : [...p.engines].flatMap(([s, x]) => x.broker.fills.slice(-12).map((o) => ({ symbol: coinOf(s), ...o }))).sort((x, y) => y.time - x.time).slice(0, 14),
    market: past || !w.tickers ? null : [...new Set([...p.coins, symbol, ...SCOUTS])].map((s) => w.tickers.get(s)).filter(Boolean).map((t) => [t.symbol, t.price, t.change]), named: p.named, spare: p.spare, bids: [...p.engines].filter(([, x]) => x.push?.price).map(([k, x]) => ({ key: k, symbol: coinOf(k), up: x.push.up, kind: x.push.kind, price: x.push.price, worth: x.broker.orders.filter((o) => o.role === "AN").reduce((a, o) => a + o.qty * o.price, 0) })),
    learned: isPair(symbol) ? null : ["up", "down", "range", "break", "contra", "figure", "knife", "buyer"].map((k) => { const x = worth(coinOf(symbol).replace(/USDT$/, ""), k, p.own); return [k, x.n, x.won, x.mean, x.score]; }),
    trips: past && w.couple ? [] : [...p.engines].flatMap(([s, x]) => tripsOf(x.broker.fills).slice(-12).map((d) => ({ symbol: coinOf(s), ...d }))).sort((x, y) => y.end - x.end).slice(0, 12),
    flowing: place === "online" && worlds.online.flow ? !!worlds.online.flowOn : null, ...(past ? { couple: w.couple ? { ...w.couple.view(), share: w.couple.share, next: w.next, extra: w.couple.own?.extra?.e || null, put: w.couple.begun ? null : w.put, quote: w.couple.begun ? { t: w.couple.from.t, P: w.couple.from.P, A: w.couple.from.A, today: w.quote?.today } : w.quote } : null, table: w.couple && w.table || null, tries: w.tries.list, stock: [...new Set([PAIR, ...history.coins])], first: w.first() } : {}),
    wide: b?.born && v ? { a: b.qty, b: b.equity(price) - b.qty * price, more: b.equity(price) / (b.born.all * (0.5 + 0.5 * price / b.born.price)) - 1, usual: v.s.usual || null } : null,
    scan: { coins: (place === "real" ? worlds.online : w).coins, leaders: (place === "real" ? worlds.online : w).leaders, busy: !!w.scanning, history: place === "offline" ? p.active.filter((s) => !history.has(s)) : [] } };
}
function command(place, { do: what, patch, side, all, day, speed, sure, funds, price, share, id, part, key, now, kind }) {
  if (!worlds[place]) throw Error("Сначала войди и введи ключ биржи");
  if (what === "flowing" && place === "online" && worlds.online.flow) { worlds.online.flowOn = all === true; save.online(true); return; }
  const w = world(place), p = w.purse, slept = w.pours && !p.c.running;
  if (what === "set") { if (patch) delete patch.most; if (place === "real" && patch?.running === true && !p.c.running) { if (sure !== true) throw Error("Нужно подтверждение"); w.start(); } if (place === "real") w.chosen(patch); p.set(w.pours ? { ...patch, symbol: PAIR } : patch || {}); if (slept && p.c.running) w.awake(); }
  // What is being turned on the page and not yet applied: it is only drawn, the bot knows nothing of it.
  else if (what === "draft") w.draft = patch && typeof patch === "object" ? patch : null;
  else if (what === "lever" && (side === "Buy" || side === "Sell")) for (const x of [p.engines.get(p.c.symbol), p.engines.get(p.c.symbol + DOWN)]) x?.lever(side, all === true);
  // By hand only with play money, until the real exchange has been tried on Demo.
  else if ((what === "hand" || what === "unhand") && place === "online") { const e = what === "unhand" ? [p.engines.get(p.c.symbol), p.engines.get(p.c.symbol + DOWN)].find((x) => x?.broker.orders.some((o) => o.id === id && o.hand)) || p.lead(p.c.symbol) : p.lead(p.c.symbol); if (!e) throw Error("Этой монеты нет у бота: добавь её в корзину"); if (what === "hand") e.hand(side, Number(price), Number(share)); else e.unhand(id); }
  else if (what === "flip") { if (place === "real") throw Error("На бирже переворачивайся сам: робот там этого ещё не делал"); if (w.couple) p.set({ sight: p.c.sight === "polis" ? "atlas" : p.c.sight === "atlas" ? "polis" : w.couple.share > 0.5 ? "atlas" : "polis", ...(p.c.extra ? {} : { extra: 0.3 }) }); else { const e = p.lead(p.c.symbol); if (!e) throw Error("Этой монеты нет у бота"); e.flip(); } }
  else if (what === "enter" && (side === 1 || side === -1)) { if (place === "real") { if (sure !== true) throw Error("Нужно подтверждение"); w.start(); } if (place === "offline" && !p.c.running) p.set({ running: true, kick: false }); p.enter(p.c.symbol, side, part, place === "offline" ? w.now : Date.now(), undefined, { kind, price }); } else if (what === "unenter") p.unbid(String(key));
  else if (what === "flat") p.flat("Стоп-кран"); else if (what === "out" && key) { const e = p.shut(String(key), now === true); if (place === "offline") w.through(e); } else if (what === "out") p.softly(side === 1 || side === -1 ? side : 0);
  else if (what === "scan" && place === "online") w.scan();
  else if (what === "tape" && place !== "offline") { tape.set(all === true); return; }
  else if (what === "history") fetchHistory([...new Set([...p.active, p.c.symbol])]);
  else if (what === "restart" && place !== "real") {
    // What has been earned and lost is not thrown away: it goes to the archive.
    mkdirSync(join(dir, "archive"), { recursive: true }); writeSafe(join(dir, "archive", place + "-" + new Date().toISOString().slice(0, 19).replace(/:/g, "-") + ".json"), JSON.stringify(w.state()));
    if (place === "offline" || w.pours) w.restart(day); else w.restart(Number.isFinite(funds) && funds >= 5 && funds <= 1e6 ? funds : 0);
  }
  else if (what === "pay" && place === "offline") w.payNow();
  else if (what === "contest" && place === "offline") { w.contest(day); return; }
  else if (what === "speed" && place === "offline") w.speed = clamp(speed, w.speed);
  else throw Error("Неизвестная команда");
  save[place](true);
}
/* What the picture asks for, whatever candles the bot itself decides by. */
const TF = { 1: "1", 5: "5", 15: "15", 60: "60", 240: "240", 720: "720", 1440: "D", 10080: "W", 43200: "M", 525600: "M" }, kept = new Map();
async function keep(key, ms, ask) { const k = kept.get(key); if (k && Date.now() - k.at < ms) return k.value; const value = ask(); kept.set(key, { at: Date.now(), value }); if (kept.size > 60) kept.delete(kept.keys().next().value); try { return await value; } catch (e) { kept.delete(key); throw e; } }
// The eyes look only at finished candles; the last one still grows.
function seen(list, tf, whole) { const done = whole ? list : list.filter((k) => k.t + tf * 60000 <= Date.now()), r = shown(done), first = done[0]?.t || 0; return { figures: r.figures.filter((f) => f.kind !== "doji").map((f) => ({ t: f.t, kind: f.kind, side: f.side, name: nameOf(f), stop: f.stop, goal: f.goal, alive: f.alive, quiet: f.quiet === true, traded: !f.quiet && Object.values(TRADED).some(([k, s]) => k === f.kind && s === f.side), marks: f.marks })), ways: [{ t: first, way: 0 }, ...r.ways.map((w) => ({ t: w.t, way: w.way }))] }; }
/* The levels the bot counts by, at this moment, and where its goal and stops lie or would lie: they are drawn even before START. */
function signs(w, symbol, list, days) {
  // With real money an open deal is shown as it stands at the exchange, never as somebody is turning it on some page.
  let c = w.draft && !(w.account && w.purse.lead(symbol)?.broker.qty) ? cleanConfig(w.purse.c, w.draft) : w.purse.c; const l = isPair(symbol) ? [] : list.slice(-300), a4 = l.length && atr(l); if (!a4) return { marks: [], out: null };
  const e = w.purse.lead(symbol), b = e?.broker.qty ? e.broker : null, price = l.at(-1).c, sky = compass(days.slice(-201), c.sense), falls = sky.mode === "down" || sky.mode === "wait" && sky.avg !== null && price < sky.avg, up = b ? Math.sign(b.qty) : c.mode === "down" || c.mode === "auto" && !c.longs ? -1 : c.mode === "up" || c.mode === "auto" && !c.shorts ? 1 : falls ? -1 : 1; c = sided(c, up);
  const f = framed({ atr: a4, marks: marks(l), lows: l.slice(-30).map((k) => k.l), highs: l.slice(-30).map((k) => k.h), two: {} }, days, c.rule ? c.frame : 240) || { atr: a4, marks: [], lows: [], highs: [] }, from = b ? b.avg : price, a = b && c.frame === 240 && b.atr || f.atr;
  // The lines of a deal that is over are spent: the robot will not take them again, so the page must not show them as living (31.12.2026: the stop of the lost deal still stood on the chart).
  // A deal that stands keeps the goal and the stop it was taken with; only what is being turned on the page is counted anew.
  const lines = handOf(c, symbol, up, b?.aim?.from ?? from, price, b || e?.broker), own = b && !w.draft && (b.aim?.flip || (b.aim?.rule?.endsWith(JSON.stringify(lines)) ? b.aim : null)) || null, low = up > 0 ? f.lows : f.highs, n = Math.round(c.pull), way = own ? { goal: own.goal, level: own.level, stop: own.stop, ratio: own.ratio, far: own.far, hand: own.hand, outs: own.hand ? own.outs : null, up } : wayOut({ ...c, hand: lines }, f, b?.aim?.from ?? from, up, a, b?.aim?.base ?? null), start = b?.aim?.from ?? from, parts = Math.round(c.outof), done = b?.aim?.size ? Math.round((1 - Math.abs(b.qty) / b.aim.size) / (1 - (c.pull ? c.ride : 0)) * parts) : 0;
  const both = b ? null : [1, -1].map((u) => { const x = wayOut(sided(c, u), f, price, u, f.atr); return [u, x.stop, x.goal]; });
  return { both, marks: [...counted(levelsOf(c, f), from, up, a, SCALE[c.rule ? c.frame : 240].room), ...(c.rule && f.tails || []).map((x) => ({ price: x.price, t: x.t, n: 0, tail: true }))], done: e?.deals || [], out: !c.rule ? null : { ...way, trail: own && c.pull ? own.trail ?? null : null, near: own?.near ?? null, shed: c.shed, held: !!b, since: b ? b.since : null, waits: !b && c.running && !w.draft, pulls: own?.wave ? own.wave.pulls : null, trend: falls ? -1 : 1, frame: c.frame, age: days.length, avg: b ? b.avg : from, draft: !!w.draft, since0: b?.since || null, outs: way.goal === null ? [] : way.hand && way.outs ? way.outs : c.wave ? [way.goal] : own ? b.orders.filter((q) => /^TP/.test(q.role)).map((q) => q.price).sort((p, q) => (p - q) * up) : partsOf(start, way, parts).slice(done), least: (() => { const r = e?.rules || history.info(symbol)?.rules; return r ? piece(r, price) * price : null; })(), adds: c.mode !== "auto" || b?.aim?.sold ? [] : b?.aim?.adds ? b.orders.filter((q) => /^A\d/.test(q.role)).map((q) => q.price) : ladderOf(c, symbol, up, price, e?.broker) ? ladderOf(c, symbol, up, price, e?.broker) : c.into < 2 ? [] : way.stop === null ? Array.from({ length: Math.round(c.into) - 1 }, (_, k) => (b?.aim?.first ?? from) * (1 - up * c.dip * (k + 1))) : steps(start, way.stop, Math.round(c.into)).slice(0, -1) } };
}
// Candles of any scale; weeks begin on Monday, months on the first day.
const scaled = (list, tf) => tf > 1440 ? greater(gather(list, DAY, true), tf) : gather(list, tf * 60000, true);
// The days of the whole archive up to this moment; they change once a day.
function daysOf(w, symbol, all, lo) { const n = Math.floor(lo / 96), k = symbol + n + ":" + all.length; if (w.daysKey !== k) { w.daysKey = k; w.daysAll = prepare(all.slice(0, lo), 1440, history.years?.(symbol)).days; } return w.daysAll; }
/* The live chart goes back further than one answer of the exchange: hours of three thousand candles more, asked once in six hours, beside. */
const olds = new Map();
function further(w, symbol, tf, list) {
  if (![60, 240, 720].includes(tf) || !list.length) return list; const key = [w.net, symbol, tf].join(), k = olds.get(key), first = list[0].t, ms = tf * 60000;
  if (!k || Date.now() - k.at > 216e5) { const x = { at: Date.now(), list: k?.list || [] }; olds.set(key, x); if (olds.size > 30) olds.delete(olds.keys().next().value); (async () => { const got = await Promise.all([3, 2, 1].map((n) => w.api.klines(symbol, TF[tf], first - n * 1000 * ms, first - (n - 1) * 1000 * ms - 1))); x.list = got.flat(); })().catch(() => { x.at = Date.now() - 215e5; }); }
  const have = olds.get(key).list; return have.length ? [...have.filter((q) => q.t < first), ...list] : list;
}
async function chart(place, tf) {
  /* On days, weeks and months the picture goes back to the first day of the coin; the figures are read on the last seven hundred candles only. */
  const w = world(place), symbol = w.purse.c.symbol, back = (days, list) => { if (tf < 1440 || !days.length) return list; const old = tf > 1440 ? greater(days, tf) : days, first = list[0]?.t ?? Infinity; return [...old.filter((k) => k.t < first), ...list]; }, out = (list, whole) => ({ symbol, tf, ...seen(list.slice(-700), tf, whole), candles: list.map((k) => [k.t, k.o, k.h, k.l, k.c, k.v]) });
  if (place !== "offline" && !w.pours) return { ...signs(w, symbol, w.picture(symbol).candles || [], w.data.get(symbol)?.days || []), ...out(back(w.data.get(symbol)?.days || [], further(w, symbol, tf, await keep([w.net, symbol, tf].join(), tf < 15 ? 1500 : 4000, async () => { const l = await w.api.candles(symbol, TF[tf], 700); return tf === 525600 ? greater(l, tf) : l; })))) };
  if (tf < 15) throw Error("В истории свечи от 15 минут");
  const all = w.data.get(symbol + w.purse.c.tf)?.candles || []; let lo = 0, hi = all.length; while (lo < hi) { const m = lo + hi >> 1; if (all[m].t + BASE <= w.now) lo = m + 1; else hi = m; }
  const reach = tf >= 240 && !isPair(symbol) ? 3000 : 700, part = all.slice(Math.max(0, lo - reach * tf / 15), lo), long = tf >= 1440 && !isPair(symbol), days = long ? daysOf(w, symbol, all, lo) : [], today = long ? (days.at(-1)?.t ?? -DAY) + DAY : 0; return { ...out(long ? scaled([...days, ...gather(all.slice(Math.max(0, lo - 200), lo).filter((k) => k.t >= today), DAY, true)], tf) : scaled(isPair(symbol) ? drawn(part) : part, tf).slice(-reach), true), ...signs(w, symbol, isPair(symbol) ? [] : gather(all.slice(Math.max(0, lo - 300 * w.purse.c.tf / 15), lo), w.purse.c.tf * 60000), isPair(symbol) ? [] : daysOf(w, symbol, all, lo)), ...(isPair(symbol) ? { track: trackOf(), ...w.runs, dollars: [(k) => k.c * k.v, (k) => k.v].map((price) => scaled(drawn(part.map((k) => { const c = price(k); return { t: k.t, o: c, h: c, l: c, c }; })), tf).slice(-700).map((k) => [k.t, k.o, k.h, k.l, k.c])) } : {}) };
}
async function flow(place) {
  const w = worlds[place], symbol = w.purse.c.symbol; if (place === "offline") throw Error("В истории стакана нет");
  const key = ["flow", place, w.net, symbol].join(), fast = kept.get(key)?.wire;
  const [{ book, trades, wire }, d] = await keep(key, fast ? 100 : 400, () => Promise.all([w.look(symbol), w.data.get(symbol)])); if (kept.has(key)) kept.get(key).wire = wire;
  return { symbol, wire, tick: d?.rules?.tick || null, b: book.b.slice(0, 500), a: book.a.slice(0, 500), trades: trades.slice(0, 600).map((t) => [t.time, t.price, t.size, t.side === "Buy" ? 1 : 0]) };
}
// The clusters of the candles, from our own recording: only for the real market.
function clusters(place, q) {
  const w = worlds[place], n = (k) => Number(q.get(k)), tf = n("tf"), step = n("step"), to = n("to"), from = Math.max(n("from"), Date.now() - 72 * 36e5);
  if (w.net === "testnet") throw Error("На тестовой бирже записи нет"); if (!TF[tf] || !(step > 0) || !(to > 0)) throw Error("Неверный запрос");
  return cells.look(w.purse.c.symbol, { tf, from: Math.floor(from / (tf * 60000)) * tf * 60000, to, step });
}
/* For the picture under the chart: what the dollars were worth and what simply holding would have been. */
const trackOf = () => { const l = worlds.offline.couple?.track || [], n = Math.ceil(l.length / 700); return l.filter((_, i) => i % n === 0 || i === l.length - 1); };
const files = { "/pult": ["ui/pult.html", "text/html"], "/pult.js": ["ui/pult.js", "text/javascript"], "/trobot.js": ["ui/trobot.js", "text/javascript"], "/ticket.js": ["ui/ticket.js", "text/javascript"], "/desk.js": ["ui/desk.js", "text/javascript"], "/swap.js": ["ui/swap.js", "text/javascript"], "/ledger.js": ["ui/ledger.js", "text/javascript"], "/track.js": ["ui/track.js", "text/javascript"], "/solana.js": ["ui/solana.js", "text/javascript"], "/chart.js": ["ui/chart.js", "text/javascript"], "/": ["ui/index.html", "text/html"], "/app.js": ["ui/app.js", "text/javascript"], "/style.css": ["ui/style.css", "text/css"] };
// The page is taken once, at the start: a newer page on the disk must not meet the server that is still the old one.
for (const x of Object.values(files)) x.push(readFileSync(new URL(x[0], here), "utf8").replace("%TOKEN%", token));
/* The page of the site, without any window between: see core/site.mjs. */
function site(q, r) {
  const from = q.headers.origin, h = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", vary: "Origin" }, say = (code, x) => { r.writeHead(code, h); r.end(x === undefined ? "" : JSON.stringify(x)); };
  if (!SITES.includes(from)) return say(403, {}); Object.assign(h, { "access-control-allow-origin": from, "access-control-allow-headers": "content-type,x-pass", "access-control-allow-methods": "POST", "access-control-max-age": "600", "access-control-allow-private-network": "true", "access-control-allow-local-network": "true" });
  if (q.method === "OPTIONS") return say(204); if (q.method !== "POST") return say(405, {}); const id = passes.who(q.headers["x-pass"], from), who = id && people.by(id); if (!who) return say(401, { error: "Пропуск не подходит" });
  let text = ""; q.on("data", (d) => { text += d; if (text.length > 4096) q.destroy(); });
  q.on("end", async () => { try { const { path, body } = asked(JSON.parse(text)), tf = Number(path.split("tf=")[1]) || 60; say(200, path === "/api/solana" ? body ? await deed(body, who) : solana(who) : path === "/api/real" ? { boot, ...state("real") } : path === "/api/pair?hours" ? pairHours() : path.startsWith("/api/pair") ? pairNow(tf) : !worlds.real ? (() => { throw Error("Нет входа"); })() : path.startsWith("/api/chart") ? await chart("real", TF[tf] ? tf : 60) : await flow("real")); } catch (e) { say(400, { error: e.message }); } });
}
const server = createServer((q, r) => {
  const send = (code, body, type = "application/json") => { r.writeHead(code, { "content-type": type + "; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'self'; frame-ancestors 'none'" }); r.end(body); };
  // Only this computer, and only this page: a foreign site in the same browser can neither read nor press.
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(q.headers.host)) return send(403, "{}");
  if (q.url === "/site") return site(q, r);
  if (q.method === "GET" && q.url === "/" && served()) { r.writeHead(302, { location: SITE, "cache-control": "no-store" }); return r.end(); } if (q.url === "/?here") q.url = "/";
  if (q.method === "GET" && files[q.url]) return send(200, files[q.url][2], files[q.url][1]);
  const place = q.url.split(/[/?]/)[2], look = /^\/api\/(chart|flow)-(online|offline|real)(?:\?tf=(\d+))?$/.exec(q.url);
  if (q.method === "GET" && look) { const tf = TF[look[3]] ? Number(look[3]) : 60; (worlds[look[2]] ? look[1] === "chart" ? chart(look[2], tf) : flow(look[2]) : Promise.reject(Error("Нет входа"))).then((x) => send(200, JSON.stringify(x)), (e) => send(400, JSON.stringify({ error: e.message }))); return; }
  if (q.method === "GET" && q.url === "/api/pair?hours") { try { return send(200, JSON.stringify(pairHours())); } catch (e) { return send(400, JSON.stringify({ error: e.message })); } }
  if (q.method === "GET" && /^\/api\/pair\?tf=(240|1440)$/.test(q.url)) { try { return send(200, JSON.stringify(pairNow(Number(q.url.split("=")[1])))); } catch (e) { return send(400, JSON.stringify({ error: e.message })); } }
  const cell = /^\/api\/cells-(online|real)\?/.exec(q.url);
  if (q.method === "GET" && cell) { try { if (!worlds[cell[1]]) throw Error("Нет входа"); return send(200, JSON.stringify(clusters(cell[1], new URL(q.url, "http://x").searchParams))); } catch (e) { return send(400, JSON.stringify({ error: e.message })); } }
  if (q.method === "GET" && q.url === "/api/solana") return send(200, JSON.stringify(solana(people.who(q.headers["x-who"]))));
  if (q.method === "GET" && q.url === "/api/vault") return send(200, JSON.stringify(vaultState()));
  if (q.method === "GET" && /^\/api\/(online|offline|real)$/.test(q.url)) return send(200, JSON.stringify({ boot, ...state(place) }));
  if (q.method === "POST" && /^\/api\/(online|offline|real|vault|solana|pass)$/.test(q.url)) {
    if (q.headers["x-trobot"] !== token) return send(403, '{"error":"Обнови страницу"}');
    let text = "";
    q.on("data", (d) => { text += d; if (text.length > 4096) q.destroy(); });
    q.on("end", async () => { try { if (place === "vault") { await vaultCommand(JSON.parse(text)); return send(200, JSON.stringify(vaultState())); } const o = JSON.parse(text); if (place === "pass") { const w = people.who(q.headers["x-who"]); if (!w) throw Error("Сначала войди"); return send(200, JSON.stringify({ pass: passes.give(w.id, String(o.site)) })); } if (place === "offline" && o.do === "coin") { await another(String(o.symbol || "").toUpperCase(), o.day); return send(200, JSON.stringify({ boot, ...state(place) })); } if (place === "solana") return send(200, JSON.stringify(await personal(o, q.headers["x-who"]))); command(place, JSON.parse(text)); send(200, JSON.stringify({ boot, ...state(place) })); } catch (e) { send(400, JSON.stringify({ error: e.message })); } });
    return;
  }
  send(404, "{}");
});
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? "TroBot уже запущен: http://127.0.0.1:" + port : e.message); process.exit(1); });
server.listen(port, "127.0.0.1", () => { console.log("TroBot: http://127.0.0.1:" + port + "  (ОНЛАЙН и ОФЛАЙН на учебные деньги, БИРЖА после входа)"); wakeVault().catch(() => {}).then(() => { if (served()) { console.log("Всё живёт на сервере: " + SITE + ". Здесь ничего не запущено."); return; } worlds.online.run(); worlds.online.flow.run(); worlds.offline.run(); lookRate().then(() => people.each((r) => r.run())); setInterval(lookRate, 60000); lookSolar(); setInterval(lookSolar, 36e5); setInterval(() => history.update(PAIR).then(() => people.each((r) => r.cabinet.forget())).catch(() => {}), 4 * 36e5); collector.remember().catch(() => {}).then(() => collector.look()).then(lookLevels); setInterval(() => collector.look(), 120000); setInterval(lookLevels, 1800000); worlds.online.scan(); setInterval(() => worlds.online.scan(), 600000); }); });
