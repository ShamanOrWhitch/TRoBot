import { coinOf as oneOf } from "./pair.mjs";
/* Two more hands on the same coin beside the autopilot, each with its own money: one waits for a crash, the other for a strong buyer (purse.mjs).
   It is a file of its own and not a part of pair.mjs: that one is read by the real Trobot at the server, and every change of it wakes it anew. */
export const HANDS = { ":K": "knife", ":B": "buyer", ":V": "spike", ":F": "figure", ":R": "range", ":C": "contra", ":X": "break", ":S": "trap", ":T": "three", ":P": "auto" }, TEAM = Object.entries(HANDS).filter(([, m]) => m !== "spike" && m !== "auto").map(([, m]) => m), suffixOf = (m) => Object.keys(HANDS).find((k) => HANDS[k] === m), handOn = (key) => HANDS[String(key).slice(-2)] || null, coinOf = (key) => handOn(key) ? String(key).slice(0, -2) : oneOf(key);
/* The exchange takes no order under five dollars. With less than this for a coin four purses would be too thin and the two sides would stop trading:
   then all the money stays with them. It is asked of the sum that was given, so a loss does not switch the hands off half way. */
export const ENOUGH = 20;
/* All at once (the owner, 30.12.2026: "why not use all of them, if one is to the place now… a deal up and a deal down may stand together"). The hands take
   nothing from the two sides: all share one purse, never more in work than before, and whoever's hour has come takes from it (docs/LAB.md). */
export const ALL = { whole: true, knives: 0.5, buyers: 0.5, shapes: 0.5 };
/* Figures earn on the coins that everybody looks at, on the others they come out at nothing (docs/LAB.md, 31.12.2026). */
export const FAMOUS = 10;
/* While the big ones wait for their trend, the traps and the buyer keep watch over the whole market (the owner, 31.12.2026: "one can wait for months…
   meanwhile one could look for something too"; "we may take twenty times more coins"). Known coins, taken by name before the measurement and not by result. */
export const SCOUTS = "XRP SOL DOGE ETC ADA BTC ETH LTC CHZ OP LINK AVAX DOT ATOM NEAR FIL UNI AAVE XLM SAND GALA TRX".split(" ").map((x) => x + "USDT");
