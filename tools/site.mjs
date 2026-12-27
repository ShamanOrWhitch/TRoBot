/* Puts the page for the site together: node tools/site.mjs <folder>. The core goes beside the page as .js, because a usual
   web host gives .mjs a wrong type. The history of the pair is packed into pair.bin: quarter of an hour, price, dollars. */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { History } from "../core/history.mjs";
import { PAIR } from "../core/pair.mjs";
const root = new URL("../", import.meta.url), out = process.argv[2]; if (!out) throw Error("Назови папку"); mkdirSync(out + "/core", { recursive: true });
for (const f of ["index.html", "site.css", "site.js"]) copyFileSync(new URL("site/" + f, root), out + "/" + f);
for (const f of ["couple", "figures", "wide", "pair"]) writeFileSync(`${out}/core/${f}.js`, readFileSync(new URL(`core/${f}.mjs`, root), "utf8").replace(/(from "\.\/[a-z]+)\.mjs"/g, '$1.js"'));
const C = new History(process.argv[3] || "data/history").candles(PAIR); writeFileSync(out + "/pair.bin", Buffer.from(Float32Array.from(C.flatMap((k) => [k.t / 9e5, k.c, k.v])).buffer)); console.log("свечей", C.length);
