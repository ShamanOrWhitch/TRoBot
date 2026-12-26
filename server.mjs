import { createServer } from "node:http";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Bybit } from "./core/bybit.mjs";
import { readSafe, writeSafe } from "./core/disk.mjs";
import { History } from "./core/history.mjs";
import { Offline, clamp } from "./core/offline.mjs";
import { Online } from "./core/online.mjs";
import { Vault } from "./core/vault.mjs";

const here = new URL("./", import.meta.url), port = Number(process.env.TROBOT_PORT) || 8377, dir = process.env.TROBOT_DATA || fileURLToPath(new URL("data", here));
mkdirSync(dir, { recursive: true });
const log = (name) => (e) => { try { appendFileSync(join(dir, name + "-operations.jsonl"), JSON.stringify({ at: Date.now(), ...e }) + "\n"); } catch (x) { console.error(x.message); } };
const keeper = (name) => { let last = 0; return (now) => { if (!now && Date.now() - last < 1500) return; last = Date.now(); try { writeSafe(join(dir, name + ".json"), JSON.stringify(worlds[name].state()), true); } catch (e) { worlds[name].error = "Не могу записать на диск: " + e.message; } }; };
const api = new Bybit(), history = new History(join(dir, "history"), api), save = { online: keeper("online"), offline: keeper("offline") }, worlds = {};
worlds.online = new Online(api, readSafe(join(dir, "online.json")), log("online"), save.online);
worlds.offline = new Offline(history, readSafe(join(dir, "offline.json")), log("offline"), save.offline);
const loading = { text: null };
async function fetchHistory(list) {
  if (loading.text) return;
  try { for (const [i, c] of list.entries()) { loading.text = `Качаю ${c}, ${i + 1} из ${list.length}`; await history.update(c); worlds.offline.forget(c); } loading.text = null; } catch (e) { loading.text = null; worlds.offline.error = "История не скачалась: " + e.message; }
}

// The exchange behind the login. Only the test exchange in this version: the bot has no way to touch real money.
const vault = new Vault(join(dir, "vault.json")), exchange = { rights: null, balance: null, at: 0, error: null };
const forgetExchange = () => Object.assign(exchange, { rights: null, balance: null, at: 0, error: null });
async function readExchange(key = vault.key) {
  const b = new Bybit(key), rights = await b.rights(), balance = await b.balance(); Object.assign(exchange, { rights, balance, at: Date.now(), error: null });
}
async function vaultCommand({ do: what, login, password, key, secret }) {
  if (what === "create") await vault.create(login, password);
  else if (what === "unlock") { await vault.unlock(login, password); if (vault.key) await readExchange().catch((e) => { exchange.error = e.message; }); }
  else if (what === "lock") { vault.lock(); forgetExchange(); }
  else if (what === "key") { if (!vault.open) throw Error("Сначала войди"); const k = Vault.clean({ key, secret }); await readExchange(k); vault.keep(k); }
  else if (what === "drop") { vault.drop(); forgetExchange(); }
  else if (what === "balance") { if (!vault.key) throw Error("Ключа нет"); await readExchange(); }
  else if (what === "forget") { vault.forget(); forgetExchange(); }
  else throw Error("Неизвестная команда");
}
const vaultState = () => ({ ...vault.view(), ...(vault.open ? exchange : {}) });

const token = randomBytes(16).toString("hex"), BINS = 24;
function state(place) {
  const w = worlds[place], p = w.purse, symbol = p.c.symbol, e = p.engines.get(symbol), b = e?.broker, v = e?.view || null, pic = w.picture(symbol), price = v?.price || pic.price, from = v?.from, to = v?.to;
  const near = (l, sign) => { const out = new Array(BINS).fill(0), step = (sign > 0 ? to - price : price - from) / BINS; for (const [q, s] of l) { const i = Math.floor((q - price) * sign / step); if (i >= 0 && i < BINS) out[i] += q * s; } return out; };
  return { place, config: p.c, coins: p.coins, error: w.error, loading: loading.text, age: place === "online" ? w.at ? Date.now() - w.at : null : null, now: place === "offline" ? w.now : null, speed: w.speed, price,
    view: v && { ...v, s: { ...v.s, levels: undefined } }, levels: v?.s.levels || [], depth: v && pic.book ? { b: near(pic.book.b, -1), a: near(pic.book.a, 1) } : null, candles: pic.candles.slice(-96).map((k) => [k.t, k.o, k.h, k.l, k.c, k.v]),
    account: { funds: p.c.funds, equity: p.equity(), fees: [...p.engines.values()].reduce((x, y) => x + y.broker.fees, 0) },
    position: b?.qty ? { qty: b.qty, avg: b.avg } : null, orders: b?.orders || [],
    basket: [...p.engines].map(([s, x]) => ({ symbol: s, price: x.view?.price || x.broker.price, qty: x.broker.qty, avg: x.broker.avg, open: x.broker.qty * (x.broker.price - x.broker.avg), auto: x.auto, mode: x.view?.mode, poor: x.view?.poor || null, halted: x.halted || null, leaving: x.leaving || null })),
    fills: [...p.engines].flatMap(([s, x]) => x.broker.fills.slice(-12).map((o) => ({ symbol: s, ...o }))).sort((x, y) => y.time - x.time).slice(0, 14),
    scan: { coins: w.coins, leaders: w.leaders, busy: !!w.scanning, history: place === "offline" ? p.active.filter((s) => !history.has(s)) : [] } };
}
function command(place, { do: what, patch, side, all, day, speed }) {
  const w = worlds[place], p = w.purse;
  if (what === "set") p.set(patch || {});
  else if (what === "lever" && (side === "Buy" || side === "Sell")) p.engines.get(p.c.symbol)?.lever(side, all === true);
  else if (what === "flat") p.flat("Стоп-кран");
  else if (what === "scan" && place === "online") w.scan();
  else if (what === "history") fetchHistory([...new Set([...p.active, p.c.symbol])]);
  else if (what === "restart" && place === "offline") w.restart(day);
  else if (what === "speed" && place === "offline") w.speed = clamp(speed, w.speed);
  else throw Error("Неизвестная команда");
  save[place](true);
}
const files = { "/": ["ui/index.html", "text/html"], "/app.js": ["ui/app.js", "text/javascript"], "/style.css": ["ui/style.css", "text/css"] };
const server = createServer((q, r) => {
  const send = (code, body, type = "application/json") => { r.writeHead(code, { "content-type": type + "; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'self'; frame-ancestors 'none'" }); r.end(body); };
  // Only this computer, and only this page: a foreign site in the same browser can neither read nor press.
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(q.headers.host)) return send(403, "{}");
  if (q.method === "GET" && files[q.url]) return send(200, readFileSync(new URL(files[q.url][0], here), "utf8").replace("%TOKEN%", token), files[q.url][1]);
  const place = q.url.split("/")[2];
  if (q.method === "GET" && q.url === "/api/vault") return send(200, JSON.stringify(vaultState()));
  if (q.method === "GET" && /^\/api\/(online|offline)$/.test(q.url)) return send(200, JSON.stringify(state(place)));
  if (q.method === "POST" && /^\/api\/(online|offline|vault)$/.test(q.url)) {
    if (q.headers["x-trobot"] !== token) return send(403, '{"error":"Обнови страницу"}');
    let text = "";
    q.on("data", (d) => { text += d; if (text.length > 4096) q.destroy(); });
    q.on("end", async () => { try { if (place === "vault") { await vaultCommand(JSON.parse(text)); return send(200, JSON.stringify(vaultState())); } command(place, JSON.parse(text)); send(200, JSON.stringify(state(place))); } catch (e) { send(400, JSON.stringify({ error: e.message })); } });
    return;
  }
  send(404, "{}");
});
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? "TroBot уже запущен: http://127.0.0.1:" + port : e.message); process.exit(1); });
server.listen(port, "127.0.0.1", () => { console.log("TroBot: http://127.0.0.1:" + port + "  (учебные деньги, живой рынок Bybit)"); worlds.online.run(); worlds.offline.run(); worlds.online.scan(); setInterval(() => worlds.online.scan(), 600000); });
