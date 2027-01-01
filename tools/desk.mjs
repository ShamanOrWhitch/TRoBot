/* The desk of the exchange for the server: what the page asks (the state, the chart, the book) is answered there by the very words of server.mjs, so that the two do not
   part. node tools/desk.mjs writes core/realdesk.mjs; test/bourse.test.mjs says when it has grown old. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = new URL("../", import.meta.url), text = (f) => readFileSync(new URL(f, here), "utf8").replace(/\r\n/g, "\n");
export function deskText() {
  const s = text("server.mjs"), cut = (a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw Error("server.mjs: нет места «" + a + "»"); return s.slice(i, j); };
  return `// Made by tools/desk.mjs out of server.mjs. Do not write here: change server.mjs and run node tools/desk.mjs.
import { gather, BASE } from "./history.mjs"; import { prepare } from "./replay.mjs";
import { SCALE, TRADED, cleanConfig, ladderOf, compass, counted, framed, handOf, levelsOf, partsOf, piece, sided, steps, tripsOf, wayOut } from "./engine.mjs"; import { atr, greater, marks } from "./indicators.mjs";
import { nameOf, read, shown } from "./figures.mjs"; import { ENOUGH, SCOUTS, coinOf, handOn } from "./hands.mjs"; import { PAIR, drawn, isDown, isPair } from "./pair.mjs"; import { worth } from "./learned.mjs";
export function deskOf(real) {
const DAY = 864e5, BINS = 24, ODDS = null, loading = { text: null }, history = { info: () => null, has: () => true, coins: [], years: () => [] }, tape = { view: () => null }, vault = { view: () => ({ made: true, open: true }) }, trackOf = () => [];
const worlds = { get real() { return real(); }, online: { coins: [], leaders: [] } }, world = (place) => worlds[place];
${cut("function state(place)", "function command(")}${cut("/* What the picture asks for", "// The clusters of the candles")}return { state, chart, flow, TF };
}
`;
}
if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) { writeFileSync(new URL("core/realdesk.mjs", here), deskText()); console.log("core/realdesk.mjs"); }
