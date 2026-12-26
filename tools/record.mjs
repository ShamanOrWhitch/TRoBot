// node tools/record.mjs XRPUSDT ADAUSDT [--minutes 60] [--mb 500]
// Records the live order book and the trades to data/tape. No key, no orders; the desk is not touched. Ctrl+C ends it.
import { fileURLToPath } from "node:url";
import { Stream } from "../core/stream.mjs";
import { Tape, sizeOf } from "../core/tape.mjs";
const args = process.argv.slice(2), value = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : Number(args.splice(i, 2)[1]) || or; };
const minutes = value("--minutes", Infinity), mb = value("--mb", 500), symbols = args.length ? args : ["XRPUSDT"];
const dir = process.env.TROBOT_TAPE || fileURLToPath(new URL("../data/tape", import.meta.url)), before = sizeOf(dir), began = Date.now();
const tapes = new Map(symbols.map((s) => [s, new Tape(dir, s)])), written = () => [...tapes.values()].reduce((n, t) => n + t.bytes, 0);
const stream = new Stream(symbols, { trades: (s, l) => tapes.get(s).trade(l), state: (text) => { console.log(new Date().toLocaleTimeString(), text); for (const t of tapes.values()) t.hole(); } });
stream.start(); console.log("Пишу", symbols.join(", "), "в", dir);
let n = 0;
const clock = setInterval(() => {
  for (const [s, b] of stream.books) if (b.ready) tapes.get(s).second(b, Date.now());
  if (++n % 60 === 0) console.log(new Date().toLocaleTimeString(), symbols.map((s) => `${s} ${tapes.get(s).lines} с`).join(", "), (written() / 1e6).toFixed(1) + " МБ, обрывов", stream.breaks);
  if (before + written() > mb * 1e6) end(`Записи занимают ${mb} МБ, останавливаюсь. Больше: --mb`);
  else if (Date.now() - began >= minutes * 60000) end("Время вышло");
}, 1000);
async function end(why) { clearInterval(clock); stream.stop(); await Promise.all([...tapes.values()].map((t) => t.close())); console.log(why + ":", [...tapes].map(([s, t]) => `${s} ${t.lines} с`).join(", "), (written() / 1e6).toFixed(2) + " МБ"); }
process.on("SIGINT", () => end("Остановлено"));
