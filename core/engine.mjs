import { again, atr, cmo, deeper, greater, marks, regime, rsi, second, sma, swings, touches, broken, fours, strong, tails } from "./indicators.mjs";
import { read } from "./figures.mjs"; import { THREE, threeAt } from "./three.mjs"; import { AFTER, afterAt } from "./after.mjs";
import { isPair, isSymbol } from "./pair.mjs";
import { WIDE, levelAt, shareAt, usualOf } from "./wide.mjs";
import { IcebergWatch, WallWatch, ladder, roundTo, stands, walls } from "./density.mjs";

export const MODES = ["up", "down", "range", "contra", "break", "figure", "auto", "hold", "knife", "buyer", "wide", "limit", "swing", "spike", "trap", "three"];
// These trade all the coins of the basket at once.
export const MANY = ["auto", "figure", "knife", "buyer", "trap", "three"];
/* The catcher of squeezes (the owner, 31.12.2026: "the points appear and nothing is caught… one waits for months"). One order for a coin, five per cent under the price
   of an hour ago, over the whole market; out half of the way back or after a day. In plus on 2022-24, 2024-25 and 2025-26, and so were its neighbours (docs/LAB.md). */
export const TRAP = { depth: [[0.05]], back: 0.5, stop: 0.25, hours: 24, share: 15,
  // Let go by parts (the owner, 31.12.2026: "a little may be thrown off already, one need not carry all of it all the time"): as much money, softer falls. By how many orders the deal can be cut.
  outs: { 1: [0.5], 2: [0.5, 1], 3: [0.3, 0.5, 1] } };
/* The strong buyer (the owner, 26.12.2026: "it was beaten down for long, then a strong buyer comes, look at the volumes, buy
   with him; and a next one, a little more"). fall: from the highest of three days; big: his quarter of an hour against the
   mean one of the day. The stop is far: a near one was swept away before he won. */
//   outs: let go by halves on the way (the owner, 31.12.2026: "he buys, but throws nothing off"); the whole of it when it cannot be cut.
export const BUYER = { fall: 0.15, big: 6, back: 0.5, outs: { 1: [0.5], 2: [0.25, 0.5] }, stop: 0.2, hours: 72 };
/** Did he come in this quarter of an hour? C: finished candles of 15 minutes, i: the last one. */
export function buyerAt(C, i) {
  const k = C[i]; if (!k || i < 288 || !(k.c > k.o) || k.c - k.l <= (k.h - k.l) * 0.6) return null;
  let v = 0; for (let j = i - 96; j < i; j += 1) v += C[j].v; const big = k.v / (v / 96 || Infinity); if (big < BUYER.big) return null;
  let top = 0; for (let j = i - 287; j <= i; j += 1) top = Math.max(top, C[j].h); return 1 - k.l / top >= BUYER.fall ? { t: k.t, big, top } : null;
}
/** The orders that let a long go by parts: what is sold already is not sold again. to: where all the way back ends. */
function partsBack(pos, close, to, outs, m) {
  const gone = (pos.fills || []).filter((f) => f.time >= pos.since && /^TP/.test(f.role)), whole = close.qty + gone.reduce((x, f) => x + f.qty, 0), at = outs[Math.max(1, Math.min(Object.keys(outs).length, Math.floor(whole * pos.avg / (m.minWorth * 1.05))))], out = []; let left = close.qty;
  at.forEach((back, i) => { if (i < Math.min(gone.length, at.length - 1) || !(left > 0)) return; const last = i === at.length - 1, qty = last ? left : Math.min(left, roundTo(whole / at.length, m.qtyStep, Math.floor)); left = Number((left - qty).toFixed(9)); out.push({ ...close, qty, role: i ? "TP" + (i + 1) : "TP", type: "limit", price: roundTo(pos.avg + (to - pos.avg) * back, m.tick, Math.ceil) }); });
  return out;
}
/* Falling knives (the owner, 26.12.2026): orders stand far under the price of an hour ago and wait for a crash; half of the
   way back is the goal. depth: how far, for one, two or three orders; stop: from the price before the crash. */
export const KNIVES = { depth: [[0.05], [0.05, 0.09], [0.05, 0.08, 0.12]], back: 0.5, stop: 0.25, hours: 72 };
export const KNIFE = KNIVES;
/* Numbers of each way of trading, in ATR (the usual reach of one candle): goal - where the profit is taken, 0 - never;
   stop - where the loss is cut, 0 - it is sat out until the loss limit; trail - how far the stop follows behind the best
   price. Chosen by tools/lab.mjs on 2023 - June 2025, 4-hour candles, ten coins; see docs/LAB.md. */
export const PRESETS = {
  // up: a third at once, the rest on the way down, nothing is sold for a small rise; the stop follows far behind (26.12.2026:
  // with the goal of 3 the whole way of XRP from 0.50 to 3.40 was gone through with five dollars).
  up: { goal: 0, stop: 30, trail: 30, calm: true, core: 0.35 }, down: { goal: 1.5, stop: 6, trail: 0 }, range: { goal: 3, stop: 10, trail: 0 },
  contra: { goal: 6, stop: 12, trail: 0 }, break: { goal: 6, stop: 2, trail: 0 }, auto: { goal: 0, stop: 12, trail: 0 },
  // Bought at once with everything and held through any loss, until the owner says so or his loss limit is reached.
  hold: { goal: 0, stop: 0, trail: 0 },
  knife: { goal: 0, stop: 0, trail: 0 }, spike: { goal: 0, stop: 0, trail: 0 }, trap: { goal: 0, stop: 0, trail: 0 }, three: { goal: 0, stop: 0, trail: 0 }, buyer: { goal: 0, stop: 0, trail: 0 }, wide: { goal: 0, stop: 0, trail: 0 }, limit: { goal: 0, stop: 0, trail: 0 }, swing: { goal: 0, stop: 0, trail: 0 }
};
export const DEFAULTS = { symbol: "XRPUSDT", funds: 80, running: false, order: "limit", mode: "auto", turn: "even", sense: 0.8, longs: true, shorts: true, twin: true, tf: 240, levels: "both",
  // twin: a long and a short of one coin at the same time, each with its own money, goal and stop (the owner, 29.12.2026: "nothing hinders
  // working up and down at once"; 30.12: only on the futures of the exchange, for POLIS and ATLAS are spot). It lives in purse.mjs.
  // sense: how fast the autopilot is, see compass(); longs, shorts: may it buy in a rising market, may it sell in a falling one.
  // min, max: the prices the bot works between; empty: `reach` ATR to each side of the price.
  min: null, max: null, reach: 5, factor: 15, before: 2, kind: "owner", maxLoss: 0.5,
  // lever: how many times more than the money may be in work; grow: what is earned works too; save: the part of a new
  // profit that is put aside and never traded again.
  // smart: the leverage regulates itself: see ease() in purse.mjs.
  lever: 1, smart: true, grow: true, save: 0,
  // risk: the part of the money that a figure may cost when it was wrong. How much is bought follows from its stop.
  risk: 0.05,
  // own: the owner's own goal, stop and trail instead of the presets.
  // The grid of the wide way. shape: the further the bigger, or all steps the same; step: how far apart its lines are.
  shape: "edge", step: 0.05,
  // atlas, polis, even, cash: for the pair, see couple.mjs: how much of each is put in, whether they are made equal at once,
  // and whether it steps aside while both fall. What it is in dollars follows from the price of that day.
  // thin: the exchange is made worse by the small pools of today and by the fee of the net. Off, as the owner asked: it is
  // not known how deep the pools were in the years before.
  atlas: 10000, polis: 0, even: true, cash: false, thin: false,
  // away: the part of the tokens that goes into USDC while both fall; the rest is never sold and works on between the two.
  away: 1,
  // The savings box: what goes there never comes back into the work. mark: the control sum in dollars, 0 - none. take:
  // "sum" - all that works has reached the mark, `give` dollars go; "farm" - what was farmed has reached it, the part `spit`
  // of it goes and the rest is added to the work. jump: it waits until both have jumped so far above their mean, 0 - at once.
  mark: 0, take: "farm", give: 50, spit: 0.5, jump: 0,
  // take "coins": the harvest is laid aside in the two tokens, as Orca gives it, and thrown into the trading when the price is
  // out of its usual way. line: so many times from the middle, 0 - the owner's own lines low and high; swap: the dear token
  // of the store is exchanged for the cheap one, else only the cheap one goes in; when: "line" - beyond the line; "wait" - beyond it and only
  // on a peak of activity, a move of a fifth in three days; "both" - beyond it, and on each peak inside the way too.
  line: 1.3, low: 67.4, high: 94, swap: true, when: "line",
  // fee: what one exchange between the two takes. On 27.12.2026 it was 0.1-0.3% for $3-25 and 1-2% for $250.
  fee: 0.01,
  // iso: a deal is given `stake` dollars and nothing more. There is no stop: its liquidation is the stop (the owner's way).
  iso: false, stake: 1,
  // How the autopilot lets go (the owner, 29.12.2026: "very short stops, and they cannot be switched off"; they were no stops, but
  // the average of the days crossed by one percent). band: how far beyond the average the day must close; patient: it does not sell
  // at a loss, it waits for the price it bought at; nostop: the far stop of every way is off. The loss limit of the owner stays.
  band: 0.01, patient: false, nostop: false,
  // rule: the owner's own way out, told by levels and candles and not by numbers nobody sees. goals: the goal is the level of this
  // number on the way, 0 - none; under: the first stop lies behind the level of this number, 0 - none; pull: when the lowest of so many
  // last candles stands above the entry, the stop is drawn after it, 0 - it is not. mine: the owner's own levels, coin by coin.
  // frame: the candles all this is read by, in minutes. by: "ratio" - the goal is `goals` times as far as the first stop ("1 к 3"),
  // "level" - the goal is the level of that number. enter: "average" - as the autopilot does, "bottom" - at the second bottom at once.
  // fall: the candles the autopilot's deals downwards are read by, 0 - by the same as upwards. A fall is quick and comes back quickly: behind a
  // level of days the stop of a short stood a quarter of the price away, and one jump back ate what three falls had brought (docs/LAB.md).
  // burst: while the price goes step by step the deal is held; an order for this part of it waits far ahead for the sudden throw, and what was let
  // go there is taken again on the way back (the owner, 29.12.2026: "throw off 80% there and gather anew when we are higher").
  // Only of a deal downwards: there it costs nothing, upwards it cuts the best deals, +52% becomes +41% (docs/LAB.md).
  // skim: this part of the deal is let go at every key place on the way: a strong level, an average, a throw (the owner, 29.12.2026: "when we are
  // in profit and come to something key, let at least 5-10% go there, for we may never come back").
  // near, shed: a second stop is drawn closer to the price, under so many candles of four hours, and lets only this part of the deal go; the far one
  // keeps the rest (the owner, 29.12.2026: "this floating stop may throw off a part of the deal, it would be nearer"). Upwards and downwards have their own.
  gap: 0.035,
  fix: 0,   // the robot's own stop as the owner sets it: 0 by the chart, 0.3 is thirty per cent from the entry, 1 none at all (31.12.2026: "сколько поставишь, столько и будет он"). The goals stay where the chart puts them
  enough: 0,   // so many times the own money of the deal has been earned: the rest is let go, 40 is 4000% (the owner, 01.01.2027: "больше чем 4000% носить не имеет смысла, всё равно тренд поменяется"); 0 - never
  /* lead: what is left after the goal is led by a stop that is carried after the trend. Only the candles of a day that go our way are counted (green for a long, red for a short); the stop stands behind
     the so-manyeth of them from the end, moves on with each new one and never back, so a turn of the trend closes us high up, where it has been carried to (the owner: "мы двигаем стоп за 5-ю свечу или за
     4-ю… смотрим по тем свечам, которые были в нашем тренде"). 0 - by the stop of the deal as before.
     refill: while only that rest is carried and the days still go our way, the same deal is filled up again on a way back, near that stop (the owner, 01.01.2027: "считать от 5 дневных свечей… если
     вылетаем за них, не имеет смысла", "добирай позицию, которая уже есть… докупай, усредняй"). */
  /* team: the ways of play that work beside the trend, or without it, all at once (the owner, 01.01.2027: "зелёными кнопочками включать, какие стратегии работают… а у нас либо всё, либо одна"). Up and down
     are longs and shorts; with a team both may be off. Each way has a deal of its own, the money is one (purse.mjs). */
  // learn: the autopilot itself chooses for every coin the ways that have earned on it, and goes on learning by its own deals (learned.mjs).
  /* part: how much of all the money goes in at once, by the keys GO IN NOW; kick: the same when START is pressed (the owner, 01.01.2027: "какую-то часть логично было бы сразу запустить, если человек зашёл и
     хочет торговать… просто не на все"). The rest comes by the levels as before. */
  team: [], learn: false, part: 0.25, kick: false,
  /* split: what part of the money each way of play may have in work, together never more than all; null: one purse for all, whoever's hour has come first takes from it. hit: how hard a blow must be for the range after it. */
  split: null, hit: 0.06, grid: false,
  lead: 4, refill: true,
  most: 10,   // the greatest leverage: ten with play money, at the exchange what Bybit itself allows for these coins (live.mjs)
  rule: false, near: 0, nearDown: 0, shed: 0.3, goals: 3, under: 1, pull: 4, mine: {}, frame: 1440, fall: 240, skim: 0.1, burst: 0, by: "ratio", enter: "average", along: true,
  // gather, share out: in how many parts it goes in and out (the owner: "можно набираться по чуть-чуть и по чуть-чуть сливать"). The first
  // part is bought at once, the others wait on the way down to the stop; the parts of the way out stand evenly on the way to the goal.
  // ride: the share that is not sold at the goal and goes on at the stop drawn after it. dip: without a first stop the parts are bought at
  // every such step down, and it is also the "1" of the goal, counted from the average price ("докупай, усредняй").
  into: 4, outof: 3, ride: 0, dip: 0.1,   // by steps in and by steps out is the standard (the owner, 31.12.2026: "набор лесенкой должен быть вообще стандартом")
  // wave: the parts go out by the colour of the four-hour candles, as the owner does it: the first one against us means nothing, after
  // the next way to a new extreme the first one against us sells a part. squeeze: one part always waits far ahead for a sudden throw.
  wave: true, squeeze: true,
  // soft: the way in is a limit order a tenth of a candle better than the price; it stands three candles, then the market is taken.
  soft: false,
  // lines: the stop and the goals set by the hand on the picture, coin by coin: { up, stop, goals, t, since }; see handOf().
  lines: {}, lines2: {},
  // flip: the stop was hit, so the bot was wrong; it turns over once with the same size, takes back what was lost and goes out at nothing.
  flip: false,
  // bold: for POLIS and ATLAS, see couple.mjs: what the owner has pressed is done at once and whole.
  bold: false,
  // knives, buyers: beside the autopilot a part of its money waits for a crash, a part for a strong buyer; see purse.mjs. Coins of the exchange only.
  // spikes: the mirror of the knives. whole: the hands take nothing from the two sides; all share one purse, and whoever's hour has come takes from it.
  knives: 0, buyers: 0, spikes: 0, shapes: 0, whole: false,
  // scouts: the hands watch the whole market and not the coins of the basket alone; see hands.mjs.
  scouts: false,
  // extra: the part of POLIS and ATLAS that plays by what happens now, the rest stands on the grid; sight: what the owner sees; see couple.mjs.
  extra: 0.3, sight: "none", leap: true, double: false, fade: false,
  own: false, goal: 3, stop: 6, trail: 0 };
const LIMITS = { knives: [0, 1], buyers: [0, 1], spikes: [0, 1], shapes: [0, 1], near: [0, 30], nearDown: [0, 30], shed: [0.1, 0.8], skim: [0, 0.25], burst: [0, 0.9], extra: [0, 0.5], ride: [0, 0.9], dip: [0.02, 0.4], into: [1, 6], outof: [1, 6], goals: [0, 10], under: [0, 10], pull: [0, 30], band: [0.01, 0.25], funds: [5, 1e6], reach: [1, 40], factor: [2, 100000], before: [-10, 10], maxLoss: [0.01, 0.9], sense: [0, 1], lever: [1, 150], most: [1, 150], gap: [0, 0.2], fix: [0, 1], enough: [0, 1000], lead: [0, 30], part: [0.01, 1], hit: [0.03, 0.3], stake: [0.1, 10000], atlas: [0, 36e9], polis: [0, 36e7], away: [0.05, 1], mark: [0, 1e9], spit: [0.05, 1], give: [1, 1e9], jump: [0, 1], line: [0, 3], low: [1, 1000], high: [1, 1000], fee: [0, 0.05], step: [0.01, 0.3], save: [0, 1], risk: [0.005, 0.3], goal: [0, 50], stop: [0, 50], trail: [0, 50] };
const WORDS = { sight: ["none", "polis", "atlas"], order: ["limit", "market", "conditional"], kind: ["owner", "double"], mode: MODES, turn: ["keep", "even", "close"], levels: ["book", "chart", "both"], shape: ["edge", "even"], by: ["ratio", "level"], enter: ["average", "bottom"], take: ["sum", "farm", "coins"], when: ["line", "wait", "both"] };

export const SPLIT = ["trend", "knife", "buyer", "figure", "range", "contra", "break", "trap", "three"];
export function cleanConfig(old, patch) {
  const c = { ...DEFAULTS, ...old };
  for (const k of Object.keys(c)) if (!(k in DEFAULTS)) delete c[k];
  for (const [k, v] of Object.entries(patch || {})) {
    if (k === "running" || k === "own" || k === "shorts" || k === "longs" || k === "twin" || k === "scouts" || k === "whole" || k === "grow" || k === "smart" || k === "iso" || k === "cash" || k === "even" || k === "thin" || k === "swap" || k === "patient" || k === "refill" || k === "learn" || k === "kick" || k === "grid" || k === "nostop" || k === "rule" || k === "along" || k === "wave" || k === "squeeze" || k === "soft" || k === "flip" || k === "bold" || k === "fade" || k === "leap" || k === "double") c[k] = v === true;
    else if (k === "team") { if (Array.isArray(v)) c.team = [...new Set(v)].filter((m) => ["knife", "buyer", "figure", "range", "contra", "break", "trap", "three"].includes(m)); }
    else if (k === "split") { if (v === null) c.split = null; else if (v && typeof v === "object") { const l = Object.entries(v).filter(([m, x]) => SPLIT.includes(m) && Number(x) >= 0 && Number(x) <= 1).map(([m, x]) => [m, Number(x)]), sum = l.reduce((a, [, x]) => a + x, 0); c.split = l.length ? Object.fromEntries(l.map(([m, x]) => [m, +(sum > 1 ? x / sum : x).toFixed(4)])) : null; } }
    else if (k === "frame") { if ([240, 1440, 10080].includes(Number(v))) c.frame = Number(v); }
    else if (k === "fall") { if ([0, 240, 1440, 10080].includes(Number(v))) c.fall = Number(v); }
    else if (k === "lines" || k === "lines2") { const num = (x) => Number(x) > 0 && Number.isFinite(Number(x)) ? Number(x) : null; if (v && typeof v === "object") c[k] = Object.fromEntries(Object.entries(v).filter(([s, l]) => isSymbol(s) && l && (l.up === 1 || l.up === -1)).slice(0, 40).map(([s, l]) => [s, { up: l.up, stop: num(l.stop), goals: (Array.isArray(l.goals) ? l.goals : []).map(num).filter(Boolean).slice(0, 6), ...(Array.isArray(l.adds) && l.adds.map(num).some(Boolean) ? { adds: [...new Set(l.adds.map(num).filter(Boolean))].slice(0, 5) } : {}), ...(l.once === true ? { once: true } : {}), ...(l.none === true && !num(l.stop) ? { none: true } : {}), t: Number(l.t) || 0, since: num(l.since) }]).filter(([, l]) => l.stop || l.goals.length || l.adds || l.none)); }
    else if (k === "mine") { if (v && typeof v === "object") c.mine = Object.fromEntries(Object.entries(v).filter(([s, l]) => isSymbol(s) && Array.isArray(l)).map(([s, l]) => [s, [...new Set(l.map(Number).filter((x) => x > 0 && Number.isFinite(x)))].sort((x, y) => x - y).slice(0, 20)]).filter(([, l]) => l.length).slice(0, 40)); }
    else if (WORDS[k]) { if (WORDS[k].includes(v)) c[k] = v; }
    else if (k === "tf") { if ([15, 60, 240].includes(Number(v))) c.tf = Number(v); }
    else if (k === "symbol") { if (isSymbol(v)) c.symbol = v; }
    else if ((k === "min" || k === "max") && (v === null || Number(v) > 0 && Number.isFinite(Number(v)))) c[k] = v === null ? null : Number(v);
    else if (LIMITS[k] && v !== null && v !== "" && Number.isFinite(Number(v))) c[k] = Math.max(LIMITS[k][0], Math.min(LIMITS[k][1], Number(v)));
  }
  if (!(c.atlas + c.polis > 0)) throw Error("Введи, сколько ATLAS или POLIS");
  if ((c.mode === "limit" || c.mode === "swing") && !isPair(c.symbol)) c.mode = "auto";   // only the pair always comes back to its middle
  if (!(c.low < c.high)) throw Error("Нижняя линия должна быть меньше верхней");
  if (!c.longs && !c.shorts && !(c.mode === "auto" && c.team.length)) c.longs = true;
  c.lever = Math.min(c.iso ? 120 : c.most, c.lever);
  if (c.min && c.max && c.min >= c.max) throw Error("Нижняя граница должна быть меньше верхней");
  return c;
}

export function signals(candles) {
  const closes = candles.map((k) => k.c);
  return { ma: sma(closes, 50), cmo: cmo(closes), rsi: rsi(closes), atr: atr(candles), regime: regime(candles), bottom: second(candles, 1), top: second(candles, -1), ceiling: touches(candles, true), floor: touches(candles, false), levels: chartLevels(candles), marks: marks(candles), lows: candles.slice(-30).map((k) => k.l), highs: candles.slice(-30).map((k) => k.h), two: { up: again(candles, 1), down: again(candles, -1) }, bars: fours(candles) };
}
/* The same signs on the days or the weeks: the exits may be told by greater candles than the ones the bot trades on. room: how near a stop
   may stand, pad: how far behind its level, both in the reaches of such a candle. */
export const SCALE = { 240: { room: 1.5, pad: 0.5 }, 1440: { room: 0.7, pad: 0.3 }, 10080: { room: 0.45, pad: 0.2 } };
export const sided = (c, up) => c.mode === "auto" && up < 0 && c.rule && c.fall && c.fall !== c.frame ? { ...c, frame: c.fall } : c;
export function framed(s, days, frame) {
  if (frame !== 1440 && frame !== 10080) return { atr: s.atr, marks: deeper(s.marks, days, days.at(-1)?.c), lows: s.lows, highs: s.highs, two: s.two, ...SCALE[240] };
  const last = days.slice(-400), l = frame === 1440 ? last : greater(last, frame).slice(0, -1), a = l.length > 15 && atr(l); if (!a) return null; const day = atr(last) / last.at(-1).c, z = frame === 1440 ? Math.max(0.12, Math.min(0.4, day * 4)) : Math.max(0.2, Math.min(0.7, day * 7)); return { atr: a, marks: strong(days, z), tails: tails(days), lows: l.slice(-30).map((k) => k.l), highs: l.slice(-30).map((k) => k.h), two: { up: again(l, 1), down: again(l, -1) }, ...SCALE[frame] };
}
// Prices where the market has turned before, near ones put together. They stand in for walls where there is no book.
export function chartLevels(candles) {
  const a = atr(candles); if (!a) return [];
  const out = [];
  for (const p of swings(candles, a * 1.5).map((s) => s.price).sort((x, y) => x - y)) { const l = out.at(-1); if (l && p - l.price < a * 0.35) { l.price = (l.price * l.times + p) / (l.times + 1); l.times += 1; } else out.push({ price: p, times: 1, chart: true }); }
  return out;
}

/* The autopilot. Nobody knows where the market goes; this only says where it has been going: above its average of N days
   the way is up, below it down. sense 0 looks at 200 days, 0.6 at 50, 0.8 at 32, 1 at 20. A band of 1% keeps it from jumping to and
   fro at the line. share: a coin that jumps more gets less money. rsi and cross are shown to the owner, they decide
   nothing: on the history they only made it worse. */
export function compass(days, sense, old, band = 0.01) {
  const c = days.map((k) => k.c), n = Math.round(200 * 0.1 ** sense), avg = sma(c, n), last = c.at(-1);
  if (avg === null || c.length < 31) return { mode: "wait", n, avg: null, share: 0 };
  let v = 0; for (let i = c.length - 30; i < c.length; i += 1) v += Math.log(c[i] / c[i - 1]) ** 2;
  const share = Math.min(1, 0.4 / Math.sqrt(v / 30 * 365 || 1e-9)), up = last > avg * (old === "up" ? 1 - band : 1.01), down = !up && last < avg * (old === "down" ? 1 + band : 0.99), y = sma(c, 200);
  return { mode: up ? "up" : down ? "down" : "wait", n, avg, big: y, share, rsi: rsi(c.slice(-60)), cross: y === null ? null : Math.sign(sma(c, 50) - y) };
}

/* The figures that go with the days: a second bottom in a rising market, head and shoulders in a falling one. The others,
   and the same ones against the days, have not earned on the history (docs/LAB.md); they are only drawn. */
export const TRADED = { up: ["double", 1], down: ["head", -1] };
export function fresh(candles, way, seen) {
  const [kind, side] = TRADED[way] || [], last = candles?.at(-1); if (!kind || !seen && !(candles?.length >= 60)) return null;
  return (seen || read(candles).figures.filter((f) => f.t === last.t)).find((f) => f.kind === kind && f.side === side) || null;
}

// May orders that open a position stand on this side (1 - buying)?
export function may(mode, s, price, side) {
  if (s.ma === null || s.cmo === null || !s.atr) return false;
  if (mode === "up" || mode === "down") return side === (mode === "up" ? 1 : -1);
  if (mode === "range") return true;
  if (mode !== "contra") return false;
  /* The owner's own way: below the average he gathers longs, in an overheated market shorts, and sits it out. A straight
     trend is where that breaks: there the bot waits for the second bottom. */
  const pushed = (price - s.ma) * side < 0, tired = s.cmo * side <= -50 || (s.rsi - 50) * side <= -20, again = side > 0 ? s.bottom : s.top;
  return pushed && (s.regime.kind === (side > 0 ? "down" : "up") ? again : tired || again);
}

/* The way out by levels. avg: the price of the entry, up: 1 long, -1 short, a: the reach of a candle. A level nearer than half a candle is
   the entry itself, and no stop lies nearer than two. No level on the way up any more: there is no goal, the stop that is drawn after the price ends the deal. */
const RULED = ["auto", "up", "down", "range", "contra", "break", "hand"];
export const levelsOf = (c, s) => c.mine?.[c.symbol]?.length ? c.mine[c.symbol].map((price) => ({ price, mine: true })) : s.marks || [];
// The levels with their numbers, as the picture shows them: 1, 2, 3 on the way of the deal, -1, -2, -3 behind it, 0 - too near to count.
export function counted(list, avg, up, a, room = 1.5) { const on = list.filter((x) => (x.price - avg) * up > a * 0.5).sort((x, y) => (x.price - y.price) * up), back = list.filter((x) => (avg - x.price) * up > a * room).sort((x, y) => (y.price - x.price) * up); return list.map((x) => ({ ...x, n: on.indexOf(x) + 1 || -(back.indexOf(x) + 1) || 0 })); }
/* The lines drawn by the owner's hand (29.12.2026: "take the stop and move it on the picture, or the goal, or several goals, and let the strategy
   stick to them"). They belong to one deal: the one that stands, or the next one; when it is over they are gone, for the prices are other. */
/* The steps of the entry, set by the owner's own hand (31.12.2026: "сразу взять, потом потихоньку ступеньками, лимиточками"): the first part is taken at once, each of the
   others waits at its price with a limit order. Only for a deal that has not begun, only between the entry and the stop; the nearest first. */
/* A deal the owner has named himself (once): it is entered at once whatever the days say, and when it is over no other is opened in its place.
   null - there is no such deal; 0 - it is over or its stop is on the wrong side; 1 or -1 - go in. */
export function saidOf(c, symbol, price, b) {
  const all = c.rule ? [c.lines?.[symbol], c.lines2?.[symbol]].filter((l) => l?.once) : []; if (!all.length) return null; const l = all.find((x) => x.up > 0 ? c.longs : c.shorts);
  if (!l || b?.qty || l.since || (b?.fills?.findLast?.((f) => f.profit !== null)?.time || 0) > l.t || !l.none && (!l.stop || (price - l.stop) * l.up <= 0)) return 0; return l.up;
}
/* The lines of one side. lines2: the deal that stands beside the first one, the other way round (the owner: "нормально, когда ты стоишь в две стороны сразу"). none: he wants no stop. */
const sideOf = (c, symbol, up) => [c.lines?.[symbol], c.lines2?.[symbol]].find((l) => l?.up === up) || null;
export function ladderOf(c, symbol, up, price, b) {
  const l = sideOf(c, symbol, up); if (!l?.adds?.length || l.up !== up || l.since || b?.qty || (b?.fills?.findLast?.((f) => f.profit !== null)?.time || 0) > l.t) return null;
  const a = l.adds.filter((p) => (price - p) * up > 0 && (!l.stop || (p - l.stop) * up > 0)).sort((x, y) => (y - x) * up); return a.length ? a : null;
}
export function handOf(c, symbol, up, from, price, b) {
  const l = sideOf(c, symbol, up); if (!l || l.up !== up) return null; const held = !!b?.qty, over = b?.fills?.findLast?.((f) => f.profit !== null)?.time || 0; if (held ? l.since ? l.since !== b.since : b.since < l.t && !b.aim?.hand : l.since || over > l.t) return null;
  const at = held ? price : from, stop = l.stop && (at - l.stop) * up > 0 ? l.stop : null, goals = l.goals.filter((g) => held && l.since ? true : (g - (held ? b.aim?.from ?? b.avg : at)) * up > 0).sort((x, y) => (x - y) * up); return stop || goals.length || l.none ? { stop, goals, ...(l.none ? { none: true } : {}) } : null;
}
/* How much may be taken, so that the stop of the chart costs no more than the loss the owner allows. Leverage then only says how much money lies under the deal; before this a deal
   at x10 was thrown out by one per cent of the price, long before its own stop (the owner, 31.12.2026: "1% нам достаточно, чтобы выскочить из сделки... так нельзя работать").
   steps: the prices it is gathered at; the whole ladder is counted, not its first part. */
export function bearable(c, stop, steps) {
  if (!stop || !steps.length) return Infinity; const avg = steps.reduce((x, p) => x + p, 0) / steps.length, one = Math.abs(stop / avg - 1) + 0.0015, money = c.funds / Math.max(1, c.lever || 1); return money * Math.min(0.9, c.maxLoss) * 0.97 / one;
}
// base: the two bottoms the deal was taken at; its first stop lies behind them.
export function wayOut(c, s, avg, up, a, base = null) {
  const { room, pad } = SCALE[c.frame] || SCALE[240], l = counted(levelsOf(c, s), avg, up, a, room), at = (n) => l.find((x) => x.n === n)?.price ?? null, last = Math.min(0, ...l.map((x) => x.n)), level = !c.under ? null : base !== null && c.under === 1 ? base : last ? at(Math.max(last, -Math.round(c.under))) : null;
  let stop = !c.under ? null : level === null ? Math.max(avg * 0.02, avg - up * a * (room + pad) * 2) : level - up * a * pad, risk = stop === null ? avg * c.dip : Math.abs(avg - stop); if (c.hand?.none) stop = null;
  /* A stop of the robot's own never stands nearer than this (the owner, 31.12.2026: "минимум 3,5% до стопа должно быть"); one named by the owner stays where he put it. */
  if (stop !== null && !c.hand?.stop && c.gap > 0 && Math.abs(stop / avg - 1) < c.gap) { stop = avg * (1 - up * c.gap); risk = avg * c.gap; } if (c.hand?.stop) { stop = c.hand.stop; risk = Math.abs(avg - stop) || avg * 0.001; } let goal = !c.goals ? null : at(Math.round(c.goals));
  /* One to three is three such ways one after another: each takes the same share of the price that is left, so downwards there is no end and
     no goal below nothing (the owner: "both ways it goes to infinity, the noughts only grow after the comma"). Near that place a real level is
     looked for, and the way out stands a little before it. */
  if (c.goals && c.by !== "level") { const one = Math.abs(Math.log((stop ?? avg * (1 - up * c.dip)) / avg)), far = avg * Math.exp(up * one * c.goals), near = [...l, ...(c.mine?.[c.symbol]?.length ? [] : s.tails || []).filter((x) => x.up === up)].filter((x) => { const n = Math.log(x.price / avg) * up / one; return n > c.goals - 0.5 && n < c.goals + 0.75; }).sort((x, y) => Math.abs(Math.log(x.price / far)) - Math.abs(Math.log(y.price / far)))[0]; goal = near && (near.price - avg) * up > a * 0.3 ? near.price - up * a * 0.1 : far; }
  if (goal !== null && c.by === "level") goal -= up * a * 0.1; let outs = null, far = null;
  /* Down there is an end. A goal below nothing is no goal, and a deal without one is not to be read on the picture (the owner, 29.12.2026: "where
     are our goals? there are levels down there"). Then each part goes out at a real level, a little before it: as many of them as there are parts,
     two at least. Where the price has never been so low, the goal is half of the price. */
  if (up < 0 && c.goals && goal === null) {
    outs = l.filter((x) => x.n > 0).sort((x, y) => x.n - y.n).map((x) => x.price + a * 0.1).filter((p) => p < avg && p > avg * 0.05).slice(0, c.by === "level" ? Math.round(c.goals) : Math.max(2, Math.round(c.outof)));
    far = outs.length ? "levels" : "half"; if (!outs.length) outs = null; goal = outs ? outs.at(-1) : avg / 2;
  }
  if (c.hand?.goals.length) { outs = c.hand.goals; goal = outs.at(-1); far = null; }
  if (c.fix > 0 && !c.hand?.stop && !c.hand?.none) { stop = c.fix >= 1 ? null : avg * (1 - up * c.fix); if (stop !== null) risk = avg * c.fix; }
  return { ...(c.hand ? { hand: true } : {}), goal, level, stop, ratio: goal === null || !risk ? null : Math.abs(Math.log(goal / avg)) / Math.abs(Math.log((stop ?? avg * (1 - up * c.dip)) / avg)), up, outs, far };
}
/** A short whose stop would cost more than a tenth of the money is taken smaller: ten coins, 2023 - June 2025, from -5% to +7%, counted without the early years (docs/LAB.md). */
export function careful(c, s, price) { const stop = wayOut(c, s, price, -1, s.reach || s.atr).stop; return stop > price ? Math.min(1, 0.1 / (stop / price - 1) / (c.share || 1)) : 1; }
export const BURST = { reach: 3, back: 1.5, days: 3 };
/** The next key place on the way of a deal that earns, no nearer than a candle from the last one where something was let go. */
export function keyOf(s, m, up, from, a, goal) { return [...(s.marks || []), ...(s.tails || [])].map((x) => x.price).concat(s.ma, m.slow, m.big).filter((p) => p > 0 && (p - from) * up > Math.max(a, from * 0.004) && (goal === null || (goal - p) * up > 0)).sort((x, y) => (x - y) * up)[0] ?? null; }
// Where each of n parts goes out: at the levels when the goal is told by them, else at even steps to it.
export function partsOf(from, way, n) { const l = way.outs, m = l?.length; if (!m) return steps(from, way.goal, n); if (n <= m) return Array.from({ length: n }, (_, k) => l[Math.ceil((k + 1) * m / n) - 1]); const all = [from, ...l]; return Array.from({ length: n }, (_, k) => { const x = (k + 1) * m / n, i = Math.min(m - 1, Math.floor(x + 1e-9)); return all[i] + (all[i + 1] - all[i]) * (x - i); }); }
// So many prices on the way from one to the other, the last one is the end itself; and how many parts so much money can be cut into.
export const steps = (from, to, n) => Array.from({ length: n }, (_, k) => from + (to - from) * (k + 1) / n);
// A piece is never smaller than the exchange takes, in dollars and in coins: of ETH it is 0.01, some thirty dollars.
export const piece = (m, price) => Math.max(m.qtyStep, Math.ceil(m.minWorth * 1.05 / price / m.qtyStep - 1e-9) * m.qtyStep);
/* How a deal is led by the candles of four hours. The first candle against us: nothing. The price goes our way again, further than before,
   and then the first one against us: a part is sold, if the deal has earned at least `least` of its first risk. And so each time. */
export const WAVE = { least: 1, skip: 1 }, SQUEEZE = { reach: 5, wall: 1.5 };
export function waves(w, bars, up, since, from, one) {
  const x = w || { t: since - 144e5, run: 0, pulls: 0, best: null, fresh: false, sell: 0 };
  for (const k of bars) { if (k.t <= x.t) continue; x.t = k.t; const way = (k.c - k.o) * up; if (way > 0) { x.run += 1; if (x.best === null || (k.c - x.best) * up > 0) { x.best = k.c; x.fresh = true; } } else if (way < 0) { if (x.run >= 2 && x.fresh) { x.pulls += 1; if (x.pulls > WAVE.skip && Math.log(k.c / from) * up >= one * WAVE.least) x.sell += 1; x.fresh = false; } x.run = 0; } }
  return x;
}
/** Where a deal that is turned over ends: the price at which the loss and the fees are back, and a stop no nearer than two candles. */
export function flipped(price, up, qty, loss, a) { const way = loss > 0 ? (loss + qty * price * 0.0013) / qty : a * 3,   // nothing to take back: simply the other way, three candles far
     far = Math.max(way, a * 2); return { goal: price + up * way, stop: Math.max(price * 0.02, price - up * far), ratio: way / far, up, level: null, trail: null, far: null, loss }; }
const cut = (n, qty, m, price) => Math.max(1, Math.min(Math.round(n), Math.floor(qty / piece(m, price) + 1e-6)));
/* The orders that should stand now. pos: { qty, avg, tag, atr, best }; m: { price, tick, qtyStep, minWorth, bids, asks }.
   mode: what the switch, or the autopilot, says. */
export function plan(c, mode, s, pos, m) {
  const out = [], from = c.min ?? m.price - c.reach * s.atr, to = c.max ?? m.price + c.reach * s.atr;
  if (!s.atr) return out;
  // What the owner has bought with his own hand he also sells himself; only his own goal and stop are put to it.
  const hand = pos.tag === "hand"; if (pos.qty && hand && !c.own && !c.rule) return out;
  const used = Math.abs(pos.qty) * pos.avg, held = Math.sign(pos.qty), against = held && !hand && !c.owned && ((mode === "up" || mode === "hold") && held < 0 || mode === "down" && held > 0), was = pos.tag === "auto" && c.mode !== "auto" ? c.mode : pos.tag || mode;
  const qtyFor = (worth, price) => roundTo(worth / price, m.qtyStep, Math.floor);
  if (c.owned && !held) return out;   // what the owner has bid to take now: it is taken by his word alone, and when it is over nothing follows
  // The autopilot goes in and out with one order, its money measured by the coin.
  if (c.mode === "auto" && !held) {
    // The second bottom is taken at once, wherever the average is; the same one is never taken twice.
    const early = c.rule && c.enter === "bottom", two = early && c.longs ? [s.two?.up, 1] : [null, 0], other = early && c.shorts ? [s.two?.down, -1] : [null, 0], sign = [two, other].find(([x, k]) => x && x.t !== pos.took && (!c.along || mode === (k > 0 ? "up" : "down"))), said = saidOf(c, c.symbol, m.price, pos), side = said !== null ? said : early ? sign?.[1] || 0 : mode === "up" ? (c.longs ? 1 : 0) : mode === "down" && c.shorts ? -1 : 0; let qty = side && qtyFor(Math.min(said ? c.funds : c.funds * c.share * (side < 0 && c.rule ? careful(c, s, m.price) : 1), m.room ?? Infinity), m.price);
    // What the ladder will be, and what its stop may cost.
    if (side && c.rule && (said || c.bear && c.lever > 1)) { const own = handOf(c, c.symbol, side, m.price, m.price, pos), st = wayOut({ ...c, hand: own }, s, m.price, side, s.reach || s.atr).stop, rungs = ladderOf(c, c.symbol, side, m.price, pos), n = Math.round(c.into), all = [m.price, ...(rungs || (st && n > 1 ? steps(m.price, st, n).slice(0, -1) : []))]; qty = Math.min(qty, qtyFor(bearable(c, st, all), m.price)); }
    // After losses the careful part falls under what the exchange takes. Then it is the smallest order, not a silent wait.
    if (side && qty * m.price < m.minWorth) { qty = roundTo(m.minWorth / m.price, m.qtyStep, Math.ceil); if (qty * m.price > Math.min(c.funds, m.room ?? Infinity)) qty = 0; }
    const stair = side && c.rule ? ladderOf(c, c.symbol, side, m.price, pos) : null, parts = side && c.rule ? cut(stair ? stair.length + 1 : c.into, qty, m, m.price) : 1, plan = qty; if (parts > 1) qty = qtyFor(qty * m.price / parts, m.price);
    const wait = c.soft && !early && !said && m.entry > 0 && (m.waited || 0) < 3; return side && qty * m.price >= m.minWorth ? [{ role: side > 0 ? "A+" : "A-", side: side > 0 ? "Buy" : "Sell", type: wait ? "limit" : "market", price: wait ? roundTo(m.entry - side * s.atr * 0.1, m.tick, side > 0 ? Math.floor : Math.ceil) : m.price, qty, tag: "auto", ...(early || parts > 1 ? { aim: { ...(early ? { t: sign[0].t, base: sign[0].base } : {}), ...(parts > 1 ? { plan, parts, ...(stair ? { adds: stair.slice(0, parts - 1) } : {}) } : {}) } } : {}) }] : [];
  }
  if (mode === "hold" && !held) { const qty = qtyFor(c.funds * 0.99, m.price); return qty * m.price >= m.minWorth ? [{ role: "H+", side: "Buy", type: "market", price: m.price, qty, tag: "hold" }] : []; }
  // The grid: without leverage and without a stop, it only changes one for the other. The owner of a level is the broker.
  if (mode === "wide") {
    if (held < 0) return [{ role: "TURN", side: "Buy", type: "market", qty: Math.abs(pos.qty), reduce: true }]; if (!s.usual) return out;
    const first = pos.level === undefined || pos.level === null || pos.tag !== "wide" && !held, level = levelAt(m.price, s.usual, first ? 0 : pos.level, c.step); if (!first && level === pos.level) return out;
    const all = pos.equity(m.price), have = pos.qty * m.price, shift = shareAt(level, c.step, c.shape) - have / all, worth = shift > 0 ? Math.min(shift * all, (all - have) * 0.985) : Math.min(-shift * all, have), qty = shift < 0 && worth >= have * 0.999 ? pos.qty : qtyFor(worth, m.price); if (qty * m.price < m.minWorth) return out;
    return [{ role: shift > 0 ? "W+" : "W-", side: shift > 0 ? "Buy" : "Sell", type: "market", price: m.price, qty, tag: "wide", level, ...(shift < 0 ? { reduce: true } : {}) }];
  }
  /* The traps. knife: orders stand far under the price of an hour ago and wait for a crash; spike: the same looked at in a mirror, far over it, sold on a
     sudden throw upwards and bought back on the way down (the owner, 31.12.2026: "use all of them at once, if one is to the place now"). */
  /* The range after a blow. The grid that used to be here had the exits of the trend: on a year and a quarter of XRP it went out by its stop 136 times and reached its goal 8 times (docs/LAB.md). The trap passes to it too,
     when it has nothing in work. */
  const box = held ? pos.aim?.box : (mode === "range" || mode === "trap" && !c.team?.includes("range")) && !c.grid && !isPair(c.symbol) ? s.after : null;
  if (box) {
    const up = box.way, close = { side: up > 0 ? "Sell" : "Buy", qty: Math.abs(pos.qty), reduce: true };
    if (held) return m.now >= box.till ? [{ ...close, role: "TURN", type: "market" }] : [{ ...close, role: "TP", type: "limit", price: roundTo(box.goal, m.tick, up > 0 ? Math.floor : Math.ceil) }, { ...close, role: "SL", type: "conditional", above: up < 0, price: roundTo(box.stop, m.tick) }];
    const l = (pos.fills || []).filter((f) => f.time > box.t), done = l.some((f) => f.role === "SL") || l.filter((f) => f.role === "TP").length >= AFTER.waves || m.now >= box.till - 36e5 || (m.price - box.stop) * up <= 0;
    if (!done) { const at = (m.price - box.in) * up <= 0, price = at ? m.price : roundTo(box.in, m.tick, up > 0 ? Math.floor : Math.ceil), worth = Math.min(c.funds, m.room ?? Infinity, c.funds / (c.lever || 1) * c.maxLoss * 0.9 / (Math.abs(box.stop / price - 1) + 0.002)); let qty = qtyFor(worth, price); if (qty * price < m.minWorth && m.minWorth * 1.02 <= Math.min(c.funds, m.room ?? Infinity)) qty = roundTo(m.minWorth * 1.02 / price, m.qtyStep, Math.ceil);
      if (qty * price >= m.minWorth) return [{ role: up > 0 ? "R+" : "R-", side: up > 0 ? "Buy" : "Sell", type: at ? "market" : "limit", price, qty, tag: mode, aim: { box } }]; }
  }
  if (mode === "range" && !held && !c.grid && !isPair(c.symbol)) return out;   // grid: the old one, for the laboratory
  const trap = held ? pos.aim && (was === "knife" || was === "spike" || was === "trap") && was : (mode === "knife" || mode === "spike" || mode === "trap") && mode;
  if (trap) {
    const up = trap === "spike" ? -1 : 1, KNIFE = trap === "trap" ? TRAP : KNIVES, purse = held ? c.funds : Math.min(c.funds, m.room ?? Infinity), ref = held ? pos.aim.ref : m.ref, n = Math.min(KNIFE.depth.length, Math.floor(purse / (m.minWorth * 1.02))), each = purse / (n || 1), close = { side: up > 0 ? "Sell" : "Buy", qty: Math.abs(pos.qty), reduce: true };
    if (!ref || !held && !n) return [];
    if (held && m.now - pos.since > KNIFE.hours * 36e5) return [{ ...close, role: "TURN", type: "market" }];
    // What is filled already is not put again; the deeper ones go on standing where they stood.
    const have = held ? Math.max(1, Math.round(used / each)) : 0;
    if (mode === trap && n) KNIFE.depth[n - 1].forEach((d, i) => { if (i < have) return; const price = roundTo(ref * (1 - up * d), m.tick, up > 0 ? Math.floor : Math.ceil); let qty = qtyFor(each, price); if (qty * price < m.minWorth) qty = roundTo(m.minWorth / price, m.qtyStep, Math.ceil); if (qty * price <= each * 1.15) out.push({ role: (up > 0 ? "K" : "V") + (i + 1), side: up > 0 ? "Buy" : "Sell", type: "limit", price, qty, tag: trap, aim: { ref } }); });
    if (held && KNIFE.outs) return [...out, ...partsBack(pos, close, ref, KNIFE.outs, m), { ...close, role: "SL", type: "conditional", above: false, price: roundTo(ref * (1 - KNIFE.stop), m.tick) }];
    if (held) out.push({ ...close, role: "TP", type: "limit", price: roundTo(pos.avg + (ref - pos.avg) * KNIFE.back, m.tick, up > 0 ? Math.ceil : Math.floor) }, { ...close, role: "SL", type: "conditional", above: up < 0, price: roundTo(ref * (1 - up * KNIFE.stop), m.tick) });
    return out;
  }
  // Three charts: the limit of the last chance that is still alive; one deal for one chance.
  if (held ? was === "three" && pos.aim : mode === "three") {
    if (held) { const up = held > 0 ? 1 : -1, off = { side: up > 0 ? "Sell" : "Buy", qty: Math.abs(pos.qty), reduce: true }; if (m.now - pos.since > THREE.hours * 36e5) return [{ ...off, role: "TURN", type: "market" }]; return [{ ...off, role: "TP", type: "limit", price: roundTo(pos.aim.goal, m.tick, up > 0 ? Math.ceil : Math.floor) }, { ...off, role: "SL", type: "conditional", above: up < 0, price: roundTo(pos.aim.stop, m.tick) }]; }
    const x = s.three; if (!x || pos.took === x.t || !(x.side > 0 ? c.longs : c.shorts)) return out; const price = roundTo(x.price, m.tick, x.side > 0 ? Math.floor : Math.ceil), worth = Math.min(c.funds, m.room ?? Infinity), qty = qtyFor(worth, price);
    if (qty * price >= m.minWorth && (m.price - price) * x.side > 0) out.push({ role: x.side > 0 ? "T+" : "T-", side: x.side > 0 ? "Buy" : "Sell", type: "limit", price, qty, tag: "three", aim: { t: x.t, stop: x.stop, goal: x.goal, level: x.level, times: x.times } });
    return out;
  }
  if (held ? was === "buyer" && pos.aim : mode === "buyer") {
    const sell = { side: "Sell", qty: Math.abs(pos.qty), reduce: true }; if (held && m.now - pos.since > BUYER.hours * 36e5) return [{ ...sell, role: "TURN", type: "market" }];
    if (held) out.push(...partsBack(pos, sell, pos.aim.top, BUYER.outs, m), { ...sell, role: "SL", type: "conditional", above: false, price: roundTo(pos.avg * (1 - BUYER.stop), m.tick) });
    // The stronger he is, the more is bought with him: from a third to all. A next one is followed only when it is cheaper.
    const b = s.buyer, done = b && (pos.fills || []).some((f) => f.role === "P+" && f.time > b.t); if (mode !== "buyer" || !b || done || held && m.price >= pos.avg * 0.97) return out;
    const left = Math.min(c.funds - used, m.room ?? Infinity), worth = Math.min(left, Math.max(m.minWorth * 1.02, c.funds * Math.min(1, Math.max(1 / 3, b.big / 18)))), qty = qtyFor(worth, m.price); if (qty * m.price >= m.minWorth) out.push({ role: "P+", side: "Buy", type: "market", price: m.price, qty, tag: "buyer", aim: { top: b.top } });
    return out;
  }
  // Turned over: all of it goes out where the loss is taken back, or at a stop as far on the other side.
  if (held && pos.aim?.flip) { const f = pos.aim.flip, close = { side: held > 0 ? "Sell" : "Buy", qty: Math.abs(pos.qty), reduce: true }; return [{ ...close, role: "TP", type: "limit", price: roundTo(f.goal, m.tick, held > 0 ? Math.ceil : Math.floor) }, { ...close, role: "SL", type: "conditional", above: held < 0, price: roundTo(f.stop, m.tick) }]; }
  if (c.mode === "figure" && !held) {
    const f = s.figure; if (!f || pos.took === f.t) return [];
    // The price has run on since the figure was complete: what is left to win must still be worth the stop.
    const lose = (m.price - f.stop) * f.side, win = (f.goal - m.price) * f.side; if (lose < m.price * 0.003 || win < lose * 0.5) return [];
    const qty = qtyFor(Math.min(c.funds, m.room ?? Infinity, c.funds / c.lever * c.risk / (lose / m.price + 0.002)), m.price);
    return qty * m.price >= m.minWorth ? [{ role: f.side > 0 ? "F+" : "F-", side: f.side > 0 ? "Buy" : "Sell", type: "market", price: m.price, qty, tag: "figure", aim: { t: f.t, kind: f.kind, stop: roundTo(f.stop, m.tick), goal: roundTo(f.goal, m.tick), until: f.t + 49 * c.tf * 60000 } }] : [];
  }
  if (held && was === "figure" && pos.aim) {
    const close = { side: held > 0 ? "Sell" : "Buy", qty: Math.abs(pos.qty), reduce: true };
    if (m.now > pos.aim.until) return [{ ...close, role: "TURN", type: "market" }];
    return [{ ...close, role: "TP", type: "limit", price: pos.aim.goal }, { ...close, role: "SL", type: "conditional", above: held < 0, price: pos.aim.stop }];
  }
  // Patient: against the market it stays with what it has and stands with its order at the price of the entry.
  const ruled = c.rule && RULED.includes(was), least0 = pos.avg * (1 + held * 0.0015); if (!ruled && was === "auto" && c.mode === "auto" && c.patient && held && mode !== (held > 0 ? "up" : "down") && (m.price - least0) * held < 0) { const close = { side: held > 0 ? "Sell" : "Buy", qty: Math.abs(pos.qty), reduce: true }, a = pos.atr || s.atr, n = PRESETS.auto; return [{ ...close, role: "TP", type: "limit", price: roundTo(least0, m.tick, held > 0 ? Math.ceil : Math.floor) }, ...(c.nostop ? [] : [{ ...close, role: "SL", type: "conditional", above: held < 0, price: roundTo(pos.avg - held * n.stop * a, m.tick) }])]; }
  if (!ruled && was === "auto" && c.mode === "auto" && mode !== (held > 0 ? "up" : "down") || against && c.turn === "close") return [{ role: "TURN", side: held > 0 ? "Sell" : "Buy", type: "market", qty: Math.abs(pos.qty), reduce: true }];
  for (const side of [1, -1]) {
    if (against || was === "break" || was === "auto" || was === "figure" || was === "hold" || was === "knife" || was === "spike" || was === "trap" || was === "three" || was === "buyer" || was === "wide" || held * side < 0 || held && was !== mode || !may(mode, s, m.price, side)) continue;
    // A range leans before it breaks: less money goes to the side that would be run over.
    const share = mode === "range" ? Math.max(0.35, Math.min(1, 1 + s.regime.lean * side)) : 1;
    const rungs = ladder(c.funds * share, { min: m.minWorth, kind: c.kind });
    let sum = 0, skip = 0;
    // What is bought already took the first rungs: the next level broken gets the next, bigger one.
    while (skip < rungs.length && sum + rungs[skip] <= used * 1.02 + 1e-9) sum += rungs[skip++];
    if (skip < rungs.length && used > sum * 1.02 + rungs[skip] * 0.5) skip += 1;
    if (skip >= rungs.length) continue;
    // `core`: in a market that goes our way this part comes in at once and is not sold for a small rise.
    const core = !held && !c.own && PRESETS[mode]?.core; if (core && (m.price - s.ma) * side > 0) { const qty = qtyFor(c.funds * core, m.price); if (qty * m.price >= m.minWorth) out.push({ role: side > 0 ? "L0" : "S0", side: side > 0 ? "Buy" : "Sell", type: "market", price: m.price, qty, tag: mode }); continue; }
    const gap = Math.max(0.0015, s.atr * 0.4 / m.price), last = pos.last || pos.avg;
    const spots = stands((side > 0 ? m.bids : m.asks).filter((w) => w.price >= from && w.price <= to && (m.price - w.price) * side > 0 && (!held || (last - w.price) * side > last * gap)), side, { tick: m.tick, before: c.before, gap, count: rungs.length - skip });
    spots.forEach((p, i) => {
      if ((m.price - p.price) * side <= 0) return;
      // Rounded down, the smallest rung falls under what the exchange takes: then it is rounded up.
      let qty = qtyFor(rungs[skip + i], p.price); if (qty * p.price < m.minWorth) qty = roundTo(m.minWorth / p.price, m.qtyStep, Math.ceil);
      if (qty * p.price <= Math.max(rungs[skip + i], m.minWorth) * 1.15) out.push({ role: (side > 0 ? "L" : "S") + (skip + i + 1), side: side > 0 ? "Buy" : "Sell", price: p.price, qty, type: c.order === "limit" ? "limit" : "conditional", above: side < 0, wall: p.wall.price, tag: mode });
    });
  }
  if (held && ruled) {
    const aim = pos.aim?.rule ? pos.aim : wayOut(c, s, pos.avg, held, pos.atr || s.atr, pos.aim?.base ?? null), close = { side: held > 0 ? "Sell" : "Buy", qty: Math.abs(pos.qty), reduce: true }, led = m.lead && pos.aim?.led, stop = led ? m.lead : aim.trail ?? aim.stop;
    if (c.enough && (m.price / pos.avg - 1) * held * (c.lever || 1) >= c.enough) return [{ ...close, role: "TPE", type: "market" }];
    const given = c.skim ? (pos.fills || []).filter((f) => f.role === "TPK" && f.time >= pos.since) : [], skimmed = (pos.fills || []).filter((f) => (f.role === "TPK" || f.role === "TPB" || f.role === "SLN") && f.time >= pos.since).reduce((x, f) => x + f.qty, 0), left = Math.abs(pos.qty), size = Math.max(left, pos.aim?.size || 0), sale = aim.goal === null || size * c.ride * m.price < m.minWorth ? 1 : 1 - (c.pull ? c.ride : 0),   /* a crumb smaller than the exchange takes is not left: with it the robot counted itself in a deal and took no new one */ n = aim.goal === null ? 1 : cut(aim.hand && aim.outs ? aim.outs.length : c.outof, size * sale, m, pos.avg), done = Math.min(sale < 1 ? n : n - 1, Math.round((1 - Math.min(size, left + skimmed) / size) / sale * n)), start = aim.from ?? pos.avg; let rest = left;
    const key = c.skim && held < 0 && !(aim.hand && aim.outs) ? keyOf(s, m, held, given.at(-1)?.price ?? pos.avg, pos.atr || s.atr, aim.goal) : null; if (key) { const qty = Math.max(piece(m, pos.avg), roundTo(size * c.skim, m.qtyStep, Math.floor)); if (rest > qty * 2) { out.push({ ...close, qty, role: "TPK", type: "limit", price: roundTo(key, m.tick, held > 0 ? Math.floor : Math.ceil) }); rest = Number((rest - qty).toFixed(9)); } }
    if (c.burst && held < 0 && !(aim.hand && aim.outs)) {
      const last = (pos.fills || []).findLast((f) => f.role === "TPB" && f.time >= pos.since), again = last && (pos.fills || []).some((f) => f.role === "AB" && f.time > last.time), fresh = last && !again && m.now - last.time < BURST.days * 864e5, base = s.bars?.at(-1)?.c ?? m.price, p = base * Math.exp(held * BURST.reach * s.atr / base), qty = Math.max(piece(m, pos.avg), roundTo(left * c.burst, m.qtyStep, Math.floor));
      if (fresh) { const back = roundTo(last.price - held * BURST.back * s.atr, m.tick); if ((m.price - back) * held > 0 && (stop === null || (back - stop) * held > 0)) out.push({ role: "AB", side: held > 0 ? "Buy" : "Sell", type: "limit", price: back, qty: last.qty, tag: was }); }
      else if ((p - pos.avg) * held > 0 && rest > qty && (aim.goal === null || (aim.goal - p) * held > 0)) { out.push({ ...close, qty, role: "TPB", type: "limit", price: roundTo(p, m.tick) }); rest = Number((rest - qty).toFixed(9)); }
    }
    if (c.wave && aim.wave && !(aim.hand && aim.outs)) {
      const one = Math.max(piece(m, pos.avg), roundTo(size * sale / n, m.qtyStep, Math.floor)), keep = roundTo(size * (1 - sale), m.qtyStep, Math.floor), tight = held > 0 ? Math.floor : Math.ceil; rest = Math.max(0, rest - keep);
      if (n > 1 && done < n - 1 && rest > one) {
        if (aim.wave.sell > (aim.wave.sold || 0)) return [{ ...close, qty: one, role: "TPW", type: "market" }];
        /* A throw: nobody is quick enough to run after it, so a part stands far ahead beforehand. When the price already flies and a big order
           stands in its way, the part goes in front of that order: there it will stop. */
        if (c.squeeze && !(c.burst && held < 0)) { const quick = m.ref && Math.abs(m.price - m.ref) > s.atr * SQUEEZE.wall && (m.price - m.ref) * held > 0, wall = quick && (held > 0 ? m.asks : m.bids).filter((w) => !w.chart && (w.price - m.price) * held > 0).sort((x, y) => (x.price - y.price) * held)[0], base = aim.wave.last ?? m.price, p = wall ? wall.price - held * m.tick : base * Math.exp(held * SQUEEZE.reach * s.atr / base); if ((p - pos.avg) * held > 0 && (aim.goal === null || (aim.goal - p) * held > 0)) { out.push({ ...close, qty: one, role: "TPS", type: "limit", price: roundTo(p, m.tick, tight) }); rest -= one; } }
      }
      if (aim.goal !== null && rest > 0) out.push({ ...close, qty: Number(rest.toFixed(9)), role: "TP", type: "limit", price: roundTo(aim.goal, m.tick, tight) });
    } else if (aim.goal !== null) partsOf(start, aim, n).forEach((p, k) => { if (k < done || !(rest > 0)) return; const qty = k === n - 1 && sale === 1 ? rest : Math.min(rest, Math.max(piece(m, pos.avg), roundTo(size * sale / n, m.qtyStep, Math.floor))); rest = Number((rest - qty).toFixed(9)); if (qty > 0) out.push({ ...close, qty, role: n > 1 ? "TP" + (k + 1) : "TP", type: "limit", price: roundTo(p, m.tick, held > 0 ? Math.floor : Math.ceil) }); });
    // One part is taken: the rest must not end in a loss any more.
    const even = pos.avg * (1 + held * 0.0015), safe = done && (stop === null || (even - stop) * held > 0) && (m.price - even) * held > 0 ? even : stop;
    if (aim.near != null && !(aim.hand && aim.outs)) { const qty = Math.max(piece(m, pos.avg), roundTo(size * c.shed, m.qtyStep, Math.floor)); if (left - qty >= piece(m, pos.avg)) out.push({ ...close, qty, role: "SLN", type: "conditional", above: held < 0, price: roundTo(aim.near, m.tick) }); }
    if (safe !== null && safe > 0) out.push({ ...close, role: "SL", type: "conditional", above: held < 0, price: roundTo(safe, m.tick) });
    if (c.refill && led && pos.aim.led === "rest" && was === "auto" && c.mode === "auto" && mode === (held > 0 ? "up" : "down") && m.best) {
      const back = (m.price - m.lead) * held, way = (m.best - m.lead) * held, qty = Number((roundTo(Math.min(c.funds * (c.share ?? 1), m.room ?? Infinity) / m.price, m.qtyStep, Math.floor) - left).toFixed(9)); if (back > m.price * 0.005 && back <= way * 0.5 && qty * m.price >= m.minWorth) out.push({ role: "AR", side: held > 0 ? "Buy" : "Sell", type: "market", price: m.price, qty, tag: "auto" });
    }
    // The parts not bought yet wait between the entry and the stop, while nothing is sold and the stop has not moved.
    if (was === "auto" && c.mode === "auto" && pos.aim?.plan && !pos.aim.sold && aim.trail === null) { const parts = pos.aim.parts, one = roundTo(pos.aim.plan / parts, m.qtyStep, Math.floor), have = Math.round(left / one); (pos.aim.adds?.length === parts - 1 ? pos.aim.adds : aim.stop === null ? Array.from({ length: parts - 1 }, (_, k) => (aim.first ?? start) * (1 - held * c.dip * (k + 1))) : steps(start, aim.stop, parts).slice(0, -1)).forEach((p, k) => { if (k + 1 >= have && one * p >= m.minWorth && (m.price - p) * held > 0) out.push({ role: "A" + (k + 2), side: held > 0 ? "Buy" : "Sell", type: "limit", price: roundTo(p, m.tick, held > 0 ? Math.floor : Math.ceil), qty: one, tag: "auto" }); }); }
  } else if (held) {
    const a = pos.atr || s.atr, n = c.own ? c : PRESETS[was] || PRESETS.range, close = { side: held > 0 ? "Sell" : "Buy", qty: Math.abs(pos.qty), reduce: true };
    const least = pos.avg * (1 + held * 0.0015), aim = against && c.turn === "even" ? least : n.goal ? pos.avg + held * Math.max(n.goal * a, pos.avg * 0.0015) : null;
    if (aim !== null) {
      // A wall a little before or behind the goal: the way out is in front of it.
      const wall = against ? null : stands((held > 0 ? m.asks : m.bids).filter((w) => Math.abs(w.price - aim) < a * 0.7 && (w.price - least) * held > 0), -held, { tick: m.tick, before: Math.max(1, c.before), count: 1 })[0];
      out.push({ ...close, role: "TP", type: "limit", price: roundTo(wall && (wall.price - least) * held > 0 ? wall.price : aim, m.tick, held > 0 ? Math.ceil : Math.floor) });
    }
    const cut = n.stop ? pos.avg - held * n.stop * a : null, follow = n.trail && pos.best ? pos.best - held * n.trail * (n.calm && pos.calm || a) : null, stop = cut === null ? follow : follow === null ? cut : held > 0 ? Math.max(cut, follow) : Math.min(cut, follow);
    if (stop !== null && stop > 0) out.push({ ...close, role: "SL", type: "conditional", above: held < 0, price: roundTo(stop, m.tick) });
  } else if (mode === "break") {
    const worth = Math.max(m.minWorth * 1.05, c.funds * 0.35);
    for (const [level, side] of [[s.ceiling, 1], [s.floor, -1]]) {
      if (!level || level.touches < 3 || Math.abs(level.price - m.price) > s.atr * 3) continue;
      const price = roundTo(level.price + side * s.atr * 0.15, m.tick);
      if ((price - m.price) * side > 0 && worth <= c.funds) out.push({ role: side > 0 ? "B+" : "B-", side: side > 0 ? "Buy" : "Sell", type: "conditional", above: side > 0, price, qty: qtyFor(worth, price), tag: "break" });
    }
  }
  return out;
}

// What stands becomes what should stand. Only what has really moved is moved: every new place in the queue costs time.
export function settle(broker, want, tick, now, rest = 5000) {
  for (const o of [...broker.orders]) {
    if (o.hand) continue;   // the owner's own order: only he moves it
    const w = want.find((x) => x.role === o.role), moved = !w || w.type !== o.type || w.side !== o.side || Math.abs(w.qty - o.qty) > o.qty * 0.02;
    const far = w && Math.abs(w.price - o.price) > tick * 1.5 && now - o.at >= rest;
    if (moved || far) broker.cancel((x) => x === o);
  }
  for (const w of want) if (!broker.orders.some((o) => o.role === w.role)) broker.place({ ...w, at: now });
}

export class Engine {
  constructor(broker, config, log = () => {}) { this.broker = broker; this.c = cleanConfig(DEFAULTS, config); this.log = log; this.reset(); }
  deals = []; open = null;
  reset() { this.deals = []; this.open = null; this.wallWatch = new WallWatch(); this.ice = new IcebergWatch(); this.view = null; this.seen = 0; this.quiet = new Map(); this.trace = []; this.auto = null; this.sky = null; this.rest = undefined; this.lastFill = this.broker.fills.at(-1); }
  configure(patch) {
    const old = this.c, c = cleanConfig(old, patch); if (c.running && !old.running) { this.easing = false; this.hasty = true; }
    if (c.symbol !== old.symbol && this.broker.qty) throw Error("Сначала закрой позицию по " + old.symbol);
    if (c.funds !== old.funds && this.broker.qty) throw Error("Сумму можно менять, когда позиции нет");
    this.c = c;
    if (c.funds !== old.funds) this.broker.funds = c.funds;
    // The owner's rule of 2023: another kind of orders takes the old ones off.
    if (c.symbol !== old.symbol || c.order !== old.order || c.mode !== old.mode || c.tf !== old.tf) this.pull("смена режима", (o) => !o.hand);
    // On pause nothing new is opened, but the stop of an open position stays.
    if (!c.running && old.running) this.pull("пауза", (o) => !o.reduce);
    if (c.symbol !== old.symbol) this.reset();
    if (c.running && !old.running) { this.halted = null; this.lost = undefined; }
  }
  pull(why, filter) { const n = this.broker.cancel(filter); if (n) this.log({ event: "cancel", n, why }); return n; }
  // The owner's four levers: the nearest order or all of them, on the buying or on the selling side.
  // What was taken off by hand stays off for a minute.
  lever(side, all) {
    const mine = this.broker.orders.filter((o) => o.side === side && !(this.strict?.() && o.role === "SL"))   // with real money no lever takes the stop off
      .sort((a, b) => side === "Buy" ? b.price - a.price : a.price - b.price);
    const gone = all ? mine : mine.slice(0, 1);
    for (const o of gone) this.quiet.set(o.role, (this.now || 0) + 60000);
    return this.pull("рычаг", (o) => gone.includes(o));
  }
  /* An order by the owner's hand, from a click in the book. share: the part of this coin's money. Against an open position
     it only closes, so a click never turns it over. */
  get purse() { const b = this.broker, total = Math.min(b.funds, b.funds + b.cash) * this.c.lever, used = Math.abs(b.qty) * (this.view?.price || b.price) + b.orders.reduce((x, o) => x + (o.hand && !o.reduce ? o.qty * o.price : 0), 0); return { total, free: Math.max(0, total - used), min: this.rules?.minWorth || 5 }; }
  hand(side, price, share) {
    const b = this.broker, now = this.view?.price, up = side === "Buy" ? 1 : -1, r = this.rules;
    if (!now || !r) throw Error("Жду рынок");
    if (this.leaving || b.orders.some((o) => o.role === "FLAT")) throw Error("Позиция закрывается, подожди");
    if (!["Buy", "Sell"].includes(side) || !(share > 0 && share <= 1) || !(price > 0) || Math.abs(price / now - 1) > 0.2) throw Error("Такой ордер не поставить");
    price = roundTo(price, r.tick);
    if ((now - price) * up <= 0) throw Error("Цена уже ушла, щёлкни ещё раз");
    if (b.equity(now) <= b.funds * (1 - this.c.maxLoss)) throw Error("Достигнут предел убытка");
    const order = { role: "РУКА", hand: true, tag: "hand", type: "limit", side, price, at: this.now }, { total, free, min } = this.purse;
    if (b.qty * up < 0) {
      const left = Math.abs(b.qty) - b.orders.reduce((x, o) => x + (o.hand && o.reduce ? o.qty : 0), 0), qty = roundTo(share === 1 ? left : Math.min(left, Math.max(min, total * share) / price), r.qtyStep, share === 1 ? Math.round : Math.floor);
      if (!(qty > 0)) throw Error("На всю позицию ордера уже стоят"); this.halted = null; return b.place({ ...order, qty, reduce: true });
    }
    const worth = Math.min(free, Math.max(min * 1.02, total * share)); let qty = roundTo(worth / price, r.qtyStep, Math.floor); if (qty * price < min) qty = roundTo(min / price, r.qtyStep, Math.ceil);
    if (qty * price > free) throw Error(total < min ? "На эту монету отдано меньше наименьшего ордера" : "Деньги этой монеты уже в деле");
    // The bot steps aside on this coin, or both would spend the same money.
    this.halted = null; this.pull("ручной ордер", (o) => !o.reduce && !o.hand); return b.place({ ...order, qty });
  }
  /** By hand: "I am wrong". The deal is closed and the same size is opened the other way, to take back what was lost. */
  flip() {
    const b = this.broker, q = b.qty, a = b.atr || this.view?.s?.atr || b.price * 0.02; if (!q) throw Error("Сделки нет, переворачивать нечего"); if (!(b.price > 0)) throw Error("Жду цену"); const up = -Math.sign(q), n = Math.abs(q), won = b.fills.filter((f) => f.profit !== null && f.time > b.since).reduce((x, f) => x + f.profit, 0), loss = -((b.price - b.avg) * q + won), tag = b.tag === "hand" ? "hand" : b.tag || "auto", side = up > 0 ? "Buy" : "Sell";
    this.halted = null; this.peak = null; b.cancel(); b.place({ role: "FLIP", type: "market", reduce: true, hand: true, side, qty: n }); b.place({ role: "FLIP2", type: "market", hand: true, side, qty: n, tag, aim: { flip: flipped(b.price, up, n, loss, a) } }); return loss;
  }
  unhand(id) { return this.pull("снят рукой", (o) => o.hand && o.id === id); }
  /* What the engine itself remembers beside its money: a robot that is woken every quarter of an hour goes on from the same place. */
  memo() { return { deals: this.deals.slice(-40), open: this.open, peak: this.peak || null, sky: this.sky?.mode || null, rest: this.rest ?? null, entry: this.entry || null, trace: this.trace, ...(this.push ? { push: this.push } : {}), halted: this.halted || null, ...(this.easing ? { easing: this.easing, restless: this.restless } : {}) }; }
  recall(x) { if (!x || typeof x !== "object") return; if (Array.isArray(x.deals)) this.deals = x.deals.slice(-40); this.open = x.open || null; this.peak = x.peak || null; if (x.sky) this.sky = { mode: x.sky }; if (x.rest !== null) this.rest = x.rest; this.entry = x.entry || null; if (Array.isArray(x.trace)) this.trace = x.trace.slice(-5); if (x.halted) this.halted = x.halted; if (x.easing) { this.easing = x.easing; this.restless = x.restless === true; } if (x.push) this.push = x.push; }
  /* Out by a limit order (the owner, 31.12.2026: "чтобы она закрывалась лимиткой, а не рынком"): it stands at our own side of the book and goes after the price, the stop
     stays where it is, nothing new is opened. If the price runs away, the stop or СТОП-КРАН closes. */
  /** One deal is closed and the rest of the robot goes on: by a limit that follows the price, or at once (the owner, 02.01.2027: it closed nothing in the history, and on the other places it closed all of them and paused). */
  shut(now) { if (!this.broker.qty) return false; this.push = null; this.easing = now ? "now" : true; this.restless = true; this.broker.cancel((o) => !o.reduce); this.log({ event: now ? "shut" : "easing" }); return true; }
  softly(alone = false) { if (!alone) this.c = { ...this.c, running: false }; if (this.broker.qty) { this.easing = true; this.broker.cancel((o) => !o.reduce); this.log({ event: "easing" }); } }
  flat(why) {
    this.easing = false;
    this.c = { ...this.c, running: false }; this.halted = why; this.broker.cancel();
    if (this.broker.qty) this.broker.place({ role: "FLAT", type: "market", reduce: true, side: this.broker.qty > 0 ? "Sell" : "Buy", qty: Math.abs(this.broker.qty) });
    this.log({ event: "flat", why });
  }
  // The fills since the last time, the switch, the loss limit and the orders. walls: { b, a }, all; proven: those to trust.
  decide(s, way, price, all, proven, rules, now, rest, stamp) {
    let c = this.c; const b = this.broker;
    const was = this.sky?.mode; if (!way || this.skyOf !== way || this.skySense !== c.sense + ":" + c.band) { this.sky = compass(way || [], c.sense, was, c.band); this.skyOf = way; this.skySense = c.sense + ":" + c.band; }   // the days change once a day
    if (!isPair(c.symbol)) c = sided(c, b.qty || this.push?.up || (this.sky.mode === "down" ? -1 : 1));   // a short is led by candles of its own
    if (c.mode === "auto") { this.auto = this.sky; if (was && was !== this.auto.mode) this.log({ event: "switch", from: was, to: this.auto.mode }); } else this.auto = null;
    /* ATLAS and POLIS are changed for each other on the chain: there is no leverage, no short and nothing to stop. A sideways
       market of theirs is the grid. */
    const spot = isPair(c.symbol), mode = this.auto ? this.auto.mode : spot && c.mode === "range" ? "wide" : c.mode;
    // After a stop the bot does not run back in within the same candle.
    const out = b.fills.at(-1); if (out && out !== this.lastFill) { this.lastFill = out; if (out.role === "SL" || out.role === "СТОП" || out.role === "ЛИКВИД") this.rest = stamp;
      if (c.flip && !this.over && !b.qty && out.role === "SL" && out.profit < 0 && s.atr) this.turnOver = { up: out.side === "Buy" ? 1 : -1, qty: out.qty, till: now + 2 * 864e5 }; }
    this.over = !!(b.qty && b.aim?.flip);
    b.watch(price, s.atr); const strict = this.strict?.(), iso = c.iso && !strict && !spot && mode !== "wide", limit = mode === "wide" || spot || iso ? 0 : strict || mode !== "hold" ? c.maxLoss : c.lever > 1 ? 0.9 : 0; b.limit = limit; if (!b.qty) b.iso = iso ? { lever: c.lever, paid: 0 } : null; b.toll = rules.toll || 0;
    /* The way out of the owner is fixed at the entry and changes only when he changes it; the stop is drawn after the price and never back.
       After it the autopilot does not run in again at once: the price must leave the best of that deal behind, or the days must turn. */
    if (c.rule) { { const key = c.frame + ":" + c.symbol; if (this.frameOf !== way || this.frameKey !== key) { this.framed = framed(s, way || [], c.frame); this.frameOf = way; this.frameKey = key; } } const f = this.framed; if (f && c.frame === 240) s = { ...s, marks: deeper(s.marks || [], way || [], price) }; else if (f) s = { ...s, marks: f.marks, tails: f.tails, lows: f.lows, highs: f.highs, two: f.two, reach: f.atr }; }
    { const add = b.qty && b.fills.at(-1); if (add && (add.role === "AR" || add.role === "AN" && b.since < add.time) && b.aim?.reAt !== add.time) b.aim = { from: add.price, reAt: add.time, led: add.role === "AR" ? "all" : b.aim?.led, lead: b.aim?.lead }; }   // filled up: it is a deal anew, from this price
    if (c.rule && b.qty && RULED.includes(b.tag) && !b.aim?.flip && !b.aim?.box) {
      if (b.aim?.t) b.took = b.aim.t; const up = Math.sign(b.qty), a = s.reach || b.atr || s.atr, key = JSON.stringify([...(c.fix ? [c.fix] : []), c.dip, c.under ? 0 : b.avg, c.wave, c.goals, c.under, c.pull, c.by, c.frame, c.mine?.[c.symbol], b.since]), old = b.aim || {}, base = old.base ?? null, start = c.under ? old.from ?? b.avg : b.avg, hand = handOf(c, c.symbol, up, start, price, b), sign = key + JSON.stringify(hand); if (old.rule !== sign) b.aim = { first: old.first ?? b.avg, t: old.t, base, plan: old.plan, parts: old.parts, adds: old.adds, size: old.size, sold: old.sold, led: old.led, lead: old.lead, reAt: old.reAt, wave: old.wave, from: start, rule: sign, trail: null, ...wayOut({ ...c, hand }, s, start, up, a, base) };
      if (Math.abs(b.qty) < (b.aim.size || 0) * 0.999) b.aim.sold = true; if (c.lead && b.aim.sold && Math.abs(b.qty) <= (b.aim.size || 0) * (Math.max(0.34, c.ride) + 0.01)) b.aim.led = "rest"; else if (!c.lead) b.aim.led = null; b.aim.size = Math.max(b.aim.size || 0, Math.abs(b.qty));
      if (c.wave) { const one = Math.abs(Math.log((b.aim.stop ?? b.aim.from * (1 - up * c.dip)) / b.aim.from)) || 0.01, sold = b.fills.filter((f) => f.role === "TPW" && f.time >= b.since).length; b.aim.wave = { ...waves(b.aim.wave && { ...b.aim.wave }, s.bars || [], up, b.since, b.aim.from, one), sold, last: s.bars?.at(-1)?.c }; }
      const n = Math.round(c.pull), l = up > 0 ? s.lows : s.highs; if (n && l?.length >= n) { const t = (up > 0 ? Math.min(...l.slice(-n)) : Math.max(...l.slice(-n))) - up * a * 0.1; if ((t - b.avg) * up > b.avg * 0.002 && (price - t) * up > a * 0.05 && (b.aim.trail === null || (t - b.aim.trail) * up > 0)) b.aim.trail = t; }
      const k = Math.round(up > 0 ? c.near : c.nearDown), four = s.bars; if (k && four?.length >= k) {
        // What it has let go once it lets go again only after the price has gone further than ever.
        const gone = b.fills.findLast((f) => f.role === "SLN" && f.time >= b.since); if (gone && b.aim.nearAt !== gone.time) Object.assign(b.aim, { nearAt: gone.time, nearBest: b.best, near: null });
        const t = (up > 0 ? Math.min(...four.slice(-k).map((x) => x.l)) : Math.max(...four.slice(-k).map((x) => x.h))) - up * b.atr * 0.1, free = !b.aim.nearAt || (b.best - b.aim.nearBest) * up > b.atr; if (free && (t - b.avg) * up > b.avg * 0.004 && (price - t) * up > b.atr * 0.05 && (b.aim.near == null || (t - b.aim.near) * up > 0)) b.aim.near = t;
        if (b.aim.near != null && b.aim.trail !== null && (b.aim.near - b.aim.trail) * up < b.atr * 0.3) b.aim.near = null; } else b.aim.near = null;
      this.open = { t: b.since, avg: b.aim.from, goal: b.aim.goal, stop: b.aim.stop, up };
      this.peak = c.enter === "bottom" ? null : { best: b.best, up, way: this.sky.mode };
    }
    /* A deal that is over stays on the picture as it was: where it went in, where its goal and its stop stood, and how it ended (the owner,
       29.12.2026: "я не вижу, что у нас достиглось"). */
    if (this.open && (!b.qty || b.since !== this.open.t)) { const o = this.open, l = b.fills.filter((f) => f.profit !== null && f.time >= o.t && (!b.qty || f.time <= b.since)), last = l.at(-1); this.open = null; if (last) { this.deals.push({ ...o, end: last.time, price: last.price, role: last.role, parts: l.filter((f) => /^TP/.test(f.role)).length, profit: l.reduce((x, f) => x + f.profit, 0) }); if (this.deals.length > 40) this.deals.shift(); } }
    if (this.peak && !b.qty && (this.sky.mode !== this.peak.way || (price - this.peak.best) * this.peak.up > 0 || !c.rule)) this.peak = null;
    if (mode === "wide") { s = { ...s, usual: s.usual || usualOf(way) }; if (c.running && s.usual) b.born ||= { price, all: b.equity(price) }; } else b.born = null;
    if (b.qty && (b.tag === "figure" || b.tag === "three") && b.aim) b.took = b.aim.t;
    if (c.mode === "figure") { if (this.eyeAt !== stamp + this.sky.mode) { this.eyeAt = stamp + this.sky.mode; this.figure = fresh(s.candles, this.sky.mode, s.seen); } s = { ...s, figure: this.figure }; }
    /* The part is lost. With play money that is no reason to sit: the deal is closed, the purse counts what there is now, and
       the bot goes on with it (the owner, 27.12.2026: "it need not remember from where it came, only how much it has now").
       With the real exchange the limit stops, as it always did. */
    const over = c.running && limit && b.equity(price) <= b.funds * (1 - limit);
    if (over && strict) { this.flat("Достигнут предел убытка " + Math.round(c.maxLoss * 100) + "%"); this.lost = this.sky.mode; this.lostAt = now; }
    const use = (k, book) => [...(c.levels === "chart" ? [] : book), ...(c.levels === "book" ? [] : s.levels.filter((l) => k === "b" ? l.price < price : l.price > price))];
    // The price of about an hour ago, a new one every quarter: a knife is measured from it.
    const quarter = Math.floor(now / 9e5); if (this.trace.at(-1)?.[0] !== quarter) { this.trace.push([quarter, price]); if (this.trace.length > 5) this.trace.shift(); }
    if (b.qty || !c.running || !b.paper) this.entry = null; else if (this.entry?.stamp !== stamp) this.entry = { stamp, price, n: this.entry ? this.entry.n + 1 : 0 };
    if (b.qty && c.lead && b.aim?.led) { const t = leadOf(way || [], Math.sign(b.qty), Math.round(c.lead)); if (t && (b.aim.lead == null || (t - b.aim.lead) * b.qty > 0)) b.aim.lead = t; }
    const m = { best: b.best, lead: b.qty && c.lead && b.aim?.led ? b.aim.lead ?? null : null, slow: this.sky?.avg, big: this.sky?.big, entry: this.entry?.price, waited: this.entry?.n, ref: this.trace.find(([q]) => q >= quarter - 4 && q <= quarter - 3)?.[1], price, now, room: this.room?.(), ...rules, bids: use("b", proven.b), asks: use("a", proven.a) };
    const ease = iso || spot ? 1 : this.ease?.() ?? 1, lever = spot ? 1 : c.lever * ease, work = { ...c, ...(strict ? { nostop: false, bear: true } : c.fix > 0 ? { bear: true } : {}), ...(spot ? { shorts: false } : {}), funds: iso ? Math.min(c.stake, Math.max(0, b.funds + b.cash)) * lever : c.funds * lever, lever, owned: this.owned === true, risk: iso ? 1 : c.risk * ease, share: this.auto?.share };
    let want = plan(work, mode, s, b, m).filter((w) => !(this.quiet.get(w.role) > now));
    /* One clock for all (the owner, 01.01.2027: "одинаковая траектория для всего проекта"). The time machine goes in with the trend when a candle has closed; the live one did it at any second, by a price inside
       the candle, so the same way of play took other deals with other goals. Now both wait for the close. The first deal after START goes in at once, and so does one the owner has named. */
    if (this.auto && c.rule && !(saidOf(c, c.symbol, price, b) > 0 || saidOf(c, c.symbol, price, b) < 0)) { if (b.qty) this.hasty = false; if (!this.hasty && !(now - (stamp + c.tf * 6e4) < 96e4)) want = want.filter((w) => !/^A[+\-R]$/.test(w.role) || w.aim?.flip || b.orders.some((o) => o.role === w.role)); }
    if (c.nostop && !strict && !c.rule) want = want.filter((w) => w.role !== "SL");
    const told = c.mode === "auto" && !!saidOf(c, c.symbol, price, b);
    if (this.peak && !b.qty && c.mode === "auto" && !told) want = want.filter((w) => w.reduce);
    /* An isolated deal has no stop, its liquidation is the stop. But what is left after the goal is no such deal any more: its stop, drawn after the price into the profit, must work. Until 01.01.2027 it was
       only painted, and one ADA was carried for 440 days while nothing new was taken. */
    const kept = (w) => iso && (b.aim?.led && c.lead || b.aim?.sold && b.aim.trail != null) && (b.aim?.led === "all" && c.lead || (w.price - b.avg) * Math.sign(b.qty) > 0);
    if (spot || iso) want = want.filter((w) => (w.role !== "SL" || kept(w)) && (iso || w.side === "Buy" || w.reduce));
    if (this.rest !== undefined && this.rest === stamp && !told) want = want.filter((w) => w.reduce);
    // The switch has gone to other coins: this position is kept to its end, closed at its price, or closed at once.
    if (this.leaving) {
      want = want.filter((w) => w.reduce); const up = Math.sign(b.qty), base = { side: up > 0 ? "Sell" : "Buy", qty: Math.abs(b.qty), reduce: true };
      if (up && this.leaving === "close") want = [{ ...base, role: "TURN", type: "market" }];
      if (up && this.leaving === "even" && !want.some((w) => w.role === "TURN")) want = [...want.filter((w) => w.role !== "TP"), { ...base, role: "TP", type: "limit", price: roundTo(b.avg * (1 + up * 0.0015), rules.tick, up > 0 ? Math.ceil : Math.floor) }];
    }
    if (over && !strict && !this.halted) want = b.qty ? [{ role: "СТОП", type: "market", reduce: true, side: b.qty > 0 ? "Sell" : "Buy", qty: Math.abs(b.qty) }] : [];
    if (this.leaving) this.pull("монета уходит", (o) => o.hand && !o.reduce);
    if (b.orders.some((o) => o.hand && !o.reduce)) want = want.filter((w) => w.reduce);
    // Once, and only after a deal that was not itself a turning over: else a flat place would eat the money there and back.
    // Not after any stop: only when a level where the price has long been held is broken by a closed candle. The way to the goal is as long as to
    // the stop: so it was taken 61 times of 100, three times as far only 29 (docs/LAB.md).
    if (this.turnOver && (b.qty || now > this.turnOver.till)) this.turnOver = null;
    const gone = this.turnOver && broken(s.bars || [], this.turnOver.up); if (gone) { const f = this.turnOver, risk = Math.abs(price - gone.stop); this.turnOver = null; if (c.running && !over && (price - gone.stop) * f.up > 0 && f.qty * price >= rules.minWorth) want = [{ role: f.up > 0 ? "A+" : "A-", side: f.up > 0 ? "Buy" : "Sell", type: "market", price, qty: f.qty, tag: MODES.includes(c.mode) ? c.mode : "auto", aim: { flip: { goal: price + f.up * risk, stop: gone.stop, level: gone.level, ratio: 1, up: f.up, trail: null, far: null } } }]; }
    if (this.easing && !b.qty) { this.easing = false; if (this.restless) { this.rest = stamp; want = []; } this.restless = false; }
    if (this.easing === "now") want = [{ role: "FLAT", type: "market", reduce: true, side: b.qty > 0 ? "Sell" : "Buy", qty: Math.abs(b.qty) }];
    else if (this.easing) want = [...want.filter((w) => w.role === "SL"), { role: "OUT", type: "limit", reduce: true, side: b.qty > 0 ? "Sell" : "Buy", qty: Math.abs(b.qty), price: b.qty > 0 ? roundTo(price + rules.tick * 0.4, rules.tick, Math.ceil) : roundTo(price - rules.tick * 0.4, rules.tick, Math.floor) }];
    /* GO IN NOW: one order at the market, past every waiting, whatever the days say and even on pause. So big that its stop costs no more than the loss the owner allows; the bid lives a minute and a half. */
    if (this.push) { const f = b.fills.at(-1), up = this.push.up; if (f?.role === "AN" && f.time >= this.push.t || !this.push.price && now - this.push.t > (this.slow ? 36e5 : 9e4) && !b.orders.some((o) => o.role === "AN" && o.asked)) this.push = null; else { const at = this.push.price ? roundTo(this.push.price, rules.tick) : price, st = wayOut(sided(c, up), s, at, up, s.reach || s.atr).stop, worst = st ? Math.abs(st / at - 1) + 0.0015 : 0, worth = Math.min(this.push.worth, worst ? this.push.loss * 0.97 / worst : Infinity); let qty = roundTo(worth / at, rules.qtyStep, Math.floor); if (qty * at < rules.minWorth) qty = roundTo(rules.minWorth * 1.02 / at, rules.qtyStep, Math.ceil); want = [...want.filter((w) => w.reduce || (w.side === "Buy") !== up > 0), b.orders.find((o) => o.role === "AN") || { role: "AN", side: up > 0 ? "Buy" : "Sell", type: this.push.kind || "market", ...(this.push.kind === "conditional" ? { above: up > 0 } : {}), price: at, qty, tag: "auto" }]; } }
    if (!this.c.running) want = this.halted ? [] : want.filter((w) => w.reduce || w.role === "AN");
    if (!this.halted) settle(b, want, rules.tick, now, rest);
    const need = Math.max(rules.minWorth, rules.qtyStep * price), first = c.mode === "figure" || c.mode === "hold" || c.mode === "knife" || c.mode === "spike" || c.mode === "trap" || c.mode === "three" || c.mode === "buyer" || c.mode === "wide" ? work.funds : this.auto ? work.funds : Math.max(...ladder(work.funds, { min: rules.minWorth, kind: c.kind }), 0);
    this.view = { price, s: { ...s, candles: undefined, seen: undefined }, mode, sky: this.sky, auto: this.auto, poor: first < need ? need : null, marks: levelsOf(c, s), out: !c.rule || spot ? null : b.qty && b.aim?.rule ? { goal: b.aim.goal, level: b.aim.level, stop: b.aim.stop, trail: b.aim.trail, ratio: b.aim.ratio, far: b.aim.far, up: b.aim.up, held: true, avg: b.avg } : { ...wayOut(c, s, price, mode === "down" && c.shorts ? -1 : 1, s.reach || s.atr), waits: !!this.peak }, walls: all, from: c.min ?? price - c.reach * (s.atr || 0), to: c.max ?? price + c.reach * (s.atr || 0) };
  }
  tick({ book, trades, candles, fine, rules, way, stamp }, now) {
    this.slow = false;
    this.now = now; this.rules = rules;
    if (!book.a.length || !book.b.length) return;
    const fresh = trades.filter((t) => t.time > this.seen), first = !this.seen, before = this.broker.fills.length;
    this.seen = trades.reduce((x, t) => Math.max(x, t.time), this.seen);
    this.broker.onMarket(book, first ? [] : fresh, now);
    this.broker.fills.slice(before).forEach((f) => this.log({ event: "fill", ...f }));
    const price = (book.a[0][0] + book.b[0][0]) / 2, c = this.c, s = signals(candles), ice = this.ice.update(book, trades, now), wide = c.reach * (s.atr || price * 0.006);
    const span = { factor: c.factor, from: c.min ?? price - wide, to: c.max ?? price + wide };
    const all = { b: this.wallWatch.update("b", walls(book.b, span), now), a: this.wallWatch.update("a", walls(book.a, span), now) };
    for (const k of ["b", "a"]) all[k] = [...all[k].filter((w) => !ice[k].some((i) => i.price === w.price)), ...ice[k]];
    const lastFine = fine?.at(-1), buyer = lastFine && now - lastFine.t < 18e5 ? buyerAt(fine, fine.length - 1) : null;
    this.decide({ ...s, candles, buyer, after: (this.c.mode === "range" || this.c.mode === "trap") && lastFine && now - lastFine.t < 18e5 ? afterAt(fine, fine.length - 1, this.c.hit) : null, three: this.c.mode === "three" && lastFine && now - lastFine.t < 18e5 ? threeAt(fine, fine.length - 1, way) : null }, way, price, all, { b: this.wallWatch.proven(all.b), a: this.wallWatch.proven(all.a) }, rules, now, 5000, stamp);
  }
}

/** The deals that are over, told as an exchange tells them (the owner, 31.12.2026: "в конце закрывается, и там пишут результаты, плюсы или минусы, где зашёл, где вышел"): made of the fills, so
    every way of play has them. profit is what is left after the fees. A deal whose beginning is remembered no more is not told at all rather than told wrong. */
export function tripsOf(fills) {
  const out = []; let d = null;
  for (const f of fills) {
    if (f.profit === null) { const up = f.side === "Buy" ? 1 : -1; if (!d || d.up !== up) d = { up, t: f.time, q: 0, v: 0, oq: 0, ov: 0, profit: 0, fees: 0, parts: 0 }; d.q += f.qty; d.v += f.qty * f.price; d.fees += f.fee; continue; }
    if (!d) continue; d.oq += f.qty; d.ov += f.qty * f.price; d.profit += f.profit; d.fees += f.fee; d.parts += 1; if (d.oq < d.q * (1 - 1e-6)) continue;
    if (d.oq < d.q * 1.001) out.push({ up: d.up, t: d.t, end: f.time, qty: d.q, worth: d.v, from: d.v / d.q, to: d.ov / d.oq, profit: d.profit - d.fees, fees: d.fees, parts: d.parts, role: f.role }); d = null;
  }
  return out;
}
/** The place behind the n-th candle from the end among those that go our way: under its low for a long, over its high for a short. Fewer of them than n: behind the first there is. */
export function leadOf(days, up, n) { let k = null, c = 0; for (let i = days.length - 1; i >= 0 && c < n; i -= 1) if ((days[i].c - days[i].o) * up > 0) { k = days[i]; c += 1; } return k ? up > 0 ? k.l : k.h : null; }
