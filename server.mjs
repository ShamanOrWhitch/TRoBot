import { createServer } from "node:http";
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { Bybit } from "./core/bybit.mjs";
import { DEFAULTS, Engine, cleanConfig } from "./core/engine.mjs";
import { PaperBroker } from "./core/paper.mjs";
import { candidates, leaders, rhythm } from "./core/scan.mjs";

const here = new URL("./", import.meta.url), port = Number(process.env.TROBOT_PORT) || 8377, dir = new URL(process.env.TROBOT_DATA ? "file:///" + process.env.TROBOT_DATA.replaceAll("\\", "/") + "/" : "data/", here);
mkdirSync(dir, { recursive: true });
let saved = {};
try { saved = JSON.parse(readFileSync(new URL("state.json", dir), "utf8")); } catch (e) { if (e.code !== "ENOENT") console.error("Сохранение не прочитано, начинаю с чистого:", e.message); }
const log = (e) => { try { appendFileSync(new URL("operations.jsonl", dir), JSON.stringify({ time: Date.now(), symbol: engine?.c.symbol, ...e }) + "\n"); } catch (x) { console.error(x.message); } };
const api = new Bybit();
let engine;
// After a restart the bot does not go on by itself: the owner presses START.
const config = { ...cleanConfig(DEFAULTS, saved.config), running: false };
engine = new Engine(new PaperBroker(config.funds, saved.broker), config, log);
engine.broker.cancel();

const live = { error: null, at: 0, candles: [], rules: null, book: null, symbol: null, coins: [], leaders: [], scanning: false };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function save() { const f = new URL("state.json", dir), t = new URL("state.tmp", dir); writeFileSync(t, JSON.stringify({ config: engine.c, broker: engine.broker.save() })); renameSync(t, f); }

async function market() {
  let slow = 0;
  for (;;) {
    const symbol = engine.c.symbol, started = Date.now();
    try {
      if (live.symbol !== symbol || started - slow > 20000) {
        const [candles, rules] = await Promise.all([api.candles(symbol), live.symbol === symbol && live.rules ? live.rules : api.rules(symbol)]);
        Object.assign(live, { candles, rules, symbol }); slow = started;
      }
      const [book, trades] = await Promise.all([api.book(symbol), api.trades(symbol)]);
      if (symbol === engine.c.symbol) {
        const mid = (book.a[0][0] + book.b[0][0]) / 2, last = live.candles.at(-1);
        if (last) { last.c = mid; last.h = Math.max(last.h, mid); last.l = Math.min(last.l, mid); }
        live.book = book; engine.tick({ book, trades, candles: live.candles, rules: live.rules }, Date.now());
        live.at = Date.now(); live.error = null; save();
      }
    } catch (e) { live.error = e.message; }
    await sleep(Math.max(300, 1500 - (Date.now() - started)));
  }
}
async function scan() {
  if (live.scanning) return;
  live.scanning = true;
  try {
    const all = await api.tickers(), list = candidates(all), out = [];
    live.leaders = leaders(all).map((t) => ({ symbol: t.symbol, change: t.change }));
    const work = async () => { for (let t; (t = list.shift());) { try { const r = rhythm(await api.candles(t.symbol, "15", 672)); if (r) out.push({ symbol: t.symbol, price: t.price, turnover: t.turnover, change: t.change, ...r }); } catch { /* one coin less */ } } };
    await Promise.all([work(), work(), work(), work()]);
    live.coins = out.sort((a, b) => b.score - a.score).slice(0, 12); live.scanned = Date.now();
  } catch (e) { live.error = e.message; } finally { live.scanning = false; }
}

const token = randomBytes(16).toString("hex");
function state() {
  const { broker: b, view: v, c } = engine;
  const near = (l) => { const step = (v ? v.price : 1) * c.width / 24, out = []; for (const [p, s] of l) { const i = Math.floor(Math.abs(p - v.price) / step); if (i < 24) out[i] = (out[i] || 0) + p * s; } return Array.from({ length: 24 }, (_, i) => out[i] || 0); };
  return { config: c, halted: engine.halted || null, error: live.error, age: live.at ? Date.now() - live.at : null, view: live.symbol === c.symbol ? v : null, depth: v && live.book ? { b: near(live.book.b), a: near(live.book.a) } : null,
    candles: live.symbol === c.symbol ? live.candles.slice(-96).map((k) => [k.t, k.o, k.h, k.l, k.c, k.v]) : [],
    account: { funds: b.funds, equity: b.equity(), cash: b.cash, qty: b.qty, avg: b.avg, fees: b.fees, open: b.qty * (b.last - b.avg) }, orders: b.orders, fills: b.fills.slice(-12).reverse(), coins: live.coins, leaders: live.leaders, scanning: live.scanning, scanned: live.scanned };
}
function command({ do: what, patch, side, all }) {
  if (what === "set") engine.configure(patch);
  else if (what === "lever" && (side === "Buy" || side === "Sell")) engine.lever(side, all === true);
  else if (what === "flat") engine.flat("Стоп-кран");
  else if (what === "scan") scan();
  else throw Error("Неизвестная команда");
  save();
}
const files = { "/": ["ui/index.html", "text/html"], "/app.js": ["ui/app.js", "text/javascript"], "/style.css": ["ui/style.css", "text/css"] };
const server = createServer((q, r) => {
  const send = (code, body, type = "application/json") => { r.writeHead(code, { "content-type": type + "; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'self'; frame-ancestors 'none'" }); r.end(body); };
  // Only this computer, and only this page: a foreign site in the same browser can neither read nor press.
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(q.headers.host)) return send(403, "{}");
  if (q.method === "GET" && files[q.url]) return send(200, readFileSync(new URL(files[q.url][0], here), "utf8").replace("%TOKEN%", token), files[q.url][1]);
  if (q.method === "GET" && q.url === "/api/state") return send(200, JSON.stringify(state()));
  if (q.method === "POST" && q.url === "/api/do") {
    if (q.headers["x-trobot"] !== token) return send(403, '{"error":"Обнови страницу"}');
    let text = "";
    q.on("data", (d) => { text += d; if (text.length > 4096) q.destroy(); });
    q.on("end", () => { try { command(JSON.parse(text)); send(200, JSON.stringify(state())); } catch (e) { send(400, JSON.stringify({ error: e.message })); } });
    return;
  }
  send(404, "{}");
});
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? "TroBot уже запущен: http://127.0.0.1:" + port : e.message); process.exit(1); });
server.listen(port, "127.0.0.1", () => { console.log("TroBot: http://127.0.0.1:" + port + "  (учебные деньги, живой рынок Bybit)"); market(); scan(); setInterval(scan, 600000); });
