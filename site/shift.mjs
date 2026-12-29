/* What the site runs for the robots that work there: node shift.mjs join DIR < candles; node shift.mjs step DIR HISTORY NOW < a game.
   No net and no key: the candles are brought by .github/workflows/shift.yml, the game is play money of one cabinet. */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"; import { join as path } from "node:path"; import { gunzipSync } from "node:zlib"; import { ROOM, join, shift } from "../core/shift.mjs";
const [, , what, dir, history, now] = process.argv, Q = 9e5, DAY = 864e5, ok = (s) => /^[A-Z0-9]{5,20}$/.test(s), read = (f, or) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return or; } }, write = (f, x) => { writeFileSync(f + ".new", JSON.stringify(x)); renameSync(f + ".new", f); };
const open = (l) => (Array.isArray(l) ? l : []).map(([t, o, h, l2, c, v]) => ({ t, o, h, l: l2, c, v })), close = (l) => l.map((k) => [k.t, k.o, k.h, k.l, k.c, k.v]), input = () => JSON.parse(readFileSync(0, "utf8"));
if (what === "join") {
  const body = input(), index = read(path(dir, "index.json"), {});
  for (const [name, step, keep] of [["q", Q, ROOM], ["d", DAY, Infinity]]) for (const [s, l] of Object.entries(body[name] || {}).slice(0, 80)) { if (!ok(s) || !l.length) continue; const f = path(dir, s + "-" + name + ".json"), all = join(open(read(f, [])), open(l.slice(0, 9000)), step, keep); if (!all.length) continue; write(f, close(all)); (index[s] ||= {})[name] = all.at(-1).t; }
  for (const [s, r] of Object.entries(body.rules || {}).slice(0, 80)) if (ok(s) && r?.tick > 0 && r.qtyStep > 0 && r.minWorth > 0) (index[s] ||= {}).rules = { tick: r.tick, qtyStep: r.qtyStep, minWorth: r.minWorth };
  write(path(dir, "index.json"), index); console.log(JSON.stringify({ coins: Object.keys(index).length }));
} else if (what === "step") {
  const index = read(path(dir, "index.json"), {}), market = (s) => { if (!ok(s) || !index[s]?.q) return null; const old = path(history, s + "-old.bin"), info = read(path(history, s + ".json"), null); let years = []; if (existsSync(old)) { const x = JSON.parse(gunzipSync(readFileSync(old)).toString()); years = x.days.map(([o, h, l, c, v], i) => ({ t: x.t0 + i * DAY, o, h, l, c, v })); } const days = open(read(path(dir, s + "-d.json"), [])); return { bars: open(read(path(dir, s + "-q.json"), [])), days: [...years.filter((k) => !days.length || k.t < days[0].t), ...days], rules: info?.rules || index[s].rules || null }; };
  const r = shift(input(), market, Number(now) || Date.now()); process.stdout.write(JSON.stringify({ ...r, saved: JSON.stringify(r.saved), running: r.saved?.config?.running === true }));
} else { console.error("join или step"); process.exit(2); }
