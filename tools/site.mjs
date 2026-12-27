/* Gives the counting core to the Galia Desk of BCM4StarAtlas: node tools/site.mjs G:/BCM4StarAtlas/src/lib/trobot
   Its Market teaches on this very core, its Safe draws with it. .js, because the desk is built by Vite; the history of the
   pair is packed into pair.bin: quarter of an hour, price, dollars for one ATLAS. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { History } from "../core/history.mjs";
import { PAIR } from "../core/pair.mjs";
const root = new URL("../", import.meta.url), out = process.argv[2]; if (!out) throw Error("Назови папку"); mkdirSync(out + "/core", { recursive: true });
for (const f of ["couple", "figures", "wide", "pair"]) writeFileSync(`${out}/core/${f}.js`, `// @ts-nocheck\n// Made by tools/site.mjs of ShamanOrWhitch/TRoBot out of core/${f}.mjs: do not edit here.\n/* eslint-disable */\n` + readFileSync(new URL(`core/${f}.mjs`, root), "utf8").replace(/(from "\.\/[a-z]+)\.mjs"/g, '$1.js"'));
const C = new History(process.argv[3] || "data/history").candles(PAIR); writeFileSync(out + "/pair.bin", Buffer.from(Float32Array.from(C.flatMap((k) => [k.t / 9e5, k.c, k.v])).buffer)); console.log("свечей", C.length);
