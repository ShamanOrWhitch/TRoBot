/* The free service at Render: the alarm clock of the play robots and, beside it, the real Trobot that needs nobody's computer. node tools/clock.mjs.
   Nothing to build and nothing to install. Its page shows whether they go and the open half of the key, nothing secret; see watch.mjs and core/cloud.mjs. */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Cloud } from "../core/cloud.mjs";
import { SITES } from "../core/site.mjs";
import { keyOf, passOf, state, watch } from "./watch.mjs";
const seed = process.env.TROBOT_SEED, SITE = process.env.TROBOT_SITE || SITES[0], key = seed && keyOf(seed);
/** The memory lies at the site, locked; only this service may take it and give it back. */
const ask = async (body) => { const r = await fetch(SITE + "/wp-json/trobot/v1/keep?t=" + Date.now(), { method: "POST", signal: AbortSignal.timeout(30000), headers: { "content-type": "application/json", "user-agent": "TroBot-keep", "x-trobot-pass": passOf(key) }, body: JSON.stringify(body) }), x = await r.json().catch(() => null); if (r.status === 409) return { gone: true }; if (!r.ok || !x) throw Error("сайт ответил " + r.status); return x; };
const cloud = seed ? new Cloud({ dir: join(process.env.TROBOT_DATA || tmpdir(), "trobot-cloud"), seed, ask }) : null; if (cloud) cloud.run();
/** Which of the neighbours the robot needs answer from here at all. */
const nets = {}; async function probe() { const go = async (n, u, o) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(15000), ...o }); await r.text(); nets[n] = r.status; } catch (e) { nets[n] = String(e.cause?.code || e.name); } }, rpc = { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"getLatestBlockhash","params":[]}' }; await Promise.all([go("solana", "https://api.mainnet.solana.com", rpc), go("solana2", "https://api.mainnet-beta.solana.com", rpc), go("orca", "https://api.orca.so/v2/solana/tokens/So11111111111111111111111111111111111111112"), go("jupiter", "https://lite-api.jup.ag/swap/v1/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000"), go("llama", "https://coins.llama.fi/prices/current/coingecko:solana"), go("bybit", "https://api.bybit.com/v5/market/time"), go("bybitCoin", "https://api.bybit.com/v5/market/tickers?category=linear&symbol=XRPUSDT"), go("bybitDoor", "https://api.bybit.com/v5/user/query-api")]); }
if (seed) { probe(); setInterval(probe, 36e5).unref(); }
const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version, plain = () => ({ ...state, version: VERSION, nets, box: cloud?.box.open, robot: cloud && { ready: cloud.ready, trades: cloud.trades, history: cloud.C.length, price: cloud.rate.at ? new Date(cloud.rate.at).toISOString() : null, owned: !!cloud.room, works: !!cloud.room?.robot.on, deals: cloud.room ? cloud.room.robot.swaps.list.filter((x) => x.state === "done").length : 0, looked: cloud.room?.robot.looked ? new Date(cloud.room.robot.looked).toISOString() : null, error: cloud.memory.error || cloud.error, moved: cloud.memory.lost, bourse: { made: cloud.bourse.made, at: cloud.bourse.w?.at ? new Date(cloud.bourse.w.at).toISOString() : null, running: !!cloud.bourse.w?.purse.c.running, error: cloud.bourse.w?.error || cloud.bourse.error } }, load: { mb: Math.round(process.memoryUsage().rss / 1048576), cpu: Math.round(process.cpuUsage().user / 1e4 / process.uptime()) } });
let minute = 0, count = 0;
createServer((q, r) => {
  const path = q.url.split("?")[0], from = q.headers.origin, h = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", vary: "Origin" }, say = (code, x) => { r.writeHead(code, h); r.end(x === undefined ? "" : JSON.stringify(x)); };
  if (q.method === "GET" || q.method === "HEAD") h["access-control-allow-origin"] = "*";   // nothing secret is on this page, and the desk of the site asks it where the Trobot lives
  if (q.method === "GET" || q.method === "HEAD") return path === "/trobot-watch" || path === "/" ? say(200, plain()) : say(404, {});
  const take = (most, f) => { let text = ""; q.on("data", (d) => { text += d; if (text.length > most) q.destroy(); }); q.on("end", async () => { try { say(200, await f(JSON.parse(text))); } catch (e) { say([401, 404, 503].includes(e.code) ? e.code : 400, { error: e.message }); } }); };
  // From the owner's computer, not from a page: the Trobot itself comes, or is called home.
  if (q.method === "POST" && !from && cloud && path === "/move") return take(3e6, (o) => cloud.accept(o)); if (q.method === "POST" && !from && cloud && path === "/bourse") return take(4e6, (o) => cloud.bring(o)); if (q.method === "POST" && !from && cloud && path === "/release") return take(4096, (o) => cloud.release(o));
  if (path !== "/site" || !cloud || !SITES.includes(from)) return say(403, {}); Object.assign(h, { "access-control-allow-origin": from, "access-control-allow-headers": "content-type,x-pass", "access-control-allow-methods": "POST", "access-control-max-age": "600" });
  if (q.method === "OPTIONS") return say(204); if (q.method !== "POST") return say(405, {}); const m = Math.floor(Date.now() / 60000); if (m !== minute) { minute = m; count = 0; } if (++count > 600) return say(429, { error: "Слишком часто, подожди минуту" });
  return take(4096, (o) => cloud.answer(o, q.headers["x-pass"], from));
}).listen(Number(process.env.PORT) || 8398, process.env.RENDER ? "0.0.0.0" : "127.0.0.1", () => console.log("будильник и Тробот"));
watch({ seed, self: process.env.RENDER_EXTERNAL_URL });
