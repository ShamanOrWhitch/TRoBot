/* The alarm clock as a service of its own: node tools/clock.mjs. Nothing to build and nothing to install. Its page shows whether it goes and the open
   half of its key, nothing secret; see watch.mjs. */
import { createServer } from "node:http";
import { state, watch } from "./watch.mjs";
createServer((q, r) => { const known = q.url.split("?")[0] === "/trobot-watch" || q.url === "/"; r.writeHead(known ? 200 : 404, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); r.end(known ? JSON.stringify(state) : "{}"); }).listen(Number(process.env.PORT) || 8398, process.env.RENDER ? "0.0.0.0" : "127.0.0.1", () => console.log("будильник"));
watch({ seed: process.env.TROBOT_SEED, self: process.env.RENDER_EXTERNAL_URL });
