/* The chart moved by hand is one for the Safe of Galia Desk and for this cabinet; it is written there (BCM4StarAtlas, src/lib/trobot)
   and taken from there: node tools/chart.mjs [folder]. The page of the bot has no build, so the types are cut off here. */
import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const from = (process.argv[2] || "G:/BCM4StarAtlas/src/lib/trobot").replace(/\/$/, ""), bare = (name) => stripTypeScriptTypes(readFileSync(from + "/" + name, "utf8")).replace(/^import [^;]*;\s*$/gm, "").replace(/^export /gm, "").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
writeFileSync(new URL("../ui/desk.js", import.meta.url), `"use strict";\n/* Made by tools/chart.mjs from src/lib/trobot of BCM4StarAtlas. Not to be changed here. */\nwindow.PairDesk = (() => {\n${bare("chart.ts")}\n${bare("chart-desk.ts")}\nreturn { mountChart };\n})();\n`);
