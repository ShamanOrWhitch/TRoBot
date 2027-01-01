import { DEFAULTS, Engine, MANY, TRAP, cleanConfig, tripsOf } from "./engine.mjs";
import { PaperBroker } from "./paper.mjs";
import { DOWN, isDown, isPair, isSymbol } from "./pair.mjs";
import { ALL, ENOUGH, FAMOUS, HANDS, SCOUTS, coinOf, handOn, suffixOf } from "./hands.mjs"; import { THREE } from "./three.mjs"; import { note, worth } from "./learned.mjs";
/* The leverage that regulates itself: all of it while the money is at its highest, less and less after losses, and
   at `keep` of the highest money only the own money is left, no leverage. What a figure may cost shrinks with it. */
export const SMART = { keep: 0.5 };
export const BASKET = ["XRPUSDT", "SOLUSDT", "DOGEUSDT", "ETCUSDT", "ADAUSDT"];
/* One purse and one switch over several coins. The autopilot holds all coins of the basket, each with an equal part of the
   money; by hand one coin is traded with all of it. done: what the engines that are gone have earned. */
export class Purse {
  // broker: who holds the orders - the play-money one or the real exchange (live.mjs).
  constructor(saved, log = () => {}, fixed = {}, broker = (funds, was) => new PaperBroker(funds, was), awake = false) {
    this.broker = broker; this.log = log; this.fixed = fixed; this.engines = new Map(); this.done = Number(saved?.done) || 0; this.box = Number(saved?.box) || 0; this.top = Number(saved?.top) || 0; this.peak = Number(saved?.peak) || 0; this.taken = Number(saved?.taken) || 0; this.strict = false; this.own = saved?.own && typeof saved.own === "object" ? saved.own : {}; this.told = saved?.told || {};
    this.coins = clean(saved?.coins) || BASKET; const older = saved?.brokers && Object.keys(saved.brokers).length && saved.config && saved.config.whole === undefined && saved.config.mode === "auto" && !(saved.config.knives > 0 || saved.config.buyers > 0);   // a robot from before works with all of them too
    this.c = { ...cleanConfig(DEFAULTS, { ...saved?.config, ...(older ? ALL : saved?.config?.whole === true && saved.config.shapes === undefined ? { shapes: ALL.shapes } : {}) }), running: awake && saved?.config?.running === true, ...fixed }; const kept = new Set();
    for (const [symbol, b] of Object.entries(saved?.brokers || {})) if (isSymbol(coinOf(symbol))) { const e = this.make(symbol, broker(b.funds, b)); e.leaving = b.leaving || null; e.recall(b.memo); if (awake) kept.add(symbol); }
    this.sync(kept);
  }
  make(symbol, broker = this.broker(this.c.funds)) { const e = new Engine(broker, { ...this.c, ...this.side(symbol), symbol: coinOf(symbol), funds: broker.funds }, (x) => this.log({ symbol, ...x })); e.room = () => { let x = this.money * this.c.lever * (this.twins ? 2 : 1); const way = this.wayIn(symbol), cap = this.c.split && way ? this.money * this.c.lever * (this.c.split[way] ?? 0) : Infinity; let mine = cap; for (const [k, o] of this.engines) if (o !== e) { const w = Math.abs(o.broker.qty * o.broker.price); x -= w; if (way && this.wayIn(k) === way) mine -= w; } return Math.max(0, Math.min(x, mine)); }; e.ease = () => this.ease; e.strict = () => this.strict; if (symbol.endsWith(":P")) e.owned = true; this.engines.set(symbol, e); return e; }
  /** Which share of the money an engine lives on: by the ways of play; what the owner has bid himself has none. */
  wayIn(key) { return key.endsWith(":P") || this.c.mode !== "auto" ? null : handOn(key) || "trend"; }
  // The autopilot gives every coin its part. Figures and strong buyers are rare, so there each coin may take from the whole purse.
  // How many stakes the money is cut into, for the ways that watch the whole market.
  get pieces() { return this.c.mode === "three" ? THREE.share : TRAP.share; }
  get parts() { return this.watch ? Math.max(1, this.c.mode === "three" ? THREE.share : this.caught.length * TRAP.share / SCOUTS.length) : this.c.mode === "figure" || this.c.mode === "buyer" ? 1 : this.active.length; }
  /* The catcher has a list of its own: the known coins of the market, only as many as orders the exchange takes. The stake is a fifteenth of the money: when all
     of them are filled in one hour of a common fall, that is one and a half times the money and not ten. */
  get caught() { const all = SCOUTS.filter((s) => !this.knows || this.knows(s)); return all.slice(0, Math.max(1, Math.min(all.length, Math.floor(this.c.funds * this.c.lever / 5.3 * SCOUTS.length / this.pieces)))); }
  get watch() { return this.c.mode === "trap" || this.c.mode === "three"; }
  // Figures are rare: on five coins one in a month. They hold no orders while they wait, so all the known coins may be looked at.
  get gallery() { return [...new Set([...this.coins, ...SCOUTS.slice(0, FAMOUS)])].filter((s) => !this.knows || this.knows(s)); }
  /* A deal the owner has named goes alone, and his basket is not touched by it: until 31.12.2026 the ticket wrote its own coin over the basket, and in the evening he asked where the others had gone. */
  get named() { const { mode, rule, lines, lines2 } = this.c; return mode === "auto" && rule ? [...new Set([...Object.keys(lines || {}), ...Object.keys(lines2 || {})])].filter((s) => lines?.[s]?.once || lines2?.[s]?.once) : []; }
  get active() { return this.watch ? this.caught : this.c.mode === "figure" ? this.gallery : MANY.includes(this.c.mode) ? this.named.length ? this.named : this.coins : [this.c.symbol]; }
  /* A long and a short at once. Each side has the money of the whole while the purse stands at its highest, so together twice as much is in work, one
     against the other; after losses less and less, down to half each: that is the leverage the autopilot regulates by itself. */
  get twins() { return this.c.mode === "auto" && this.c.longs && this.c.shorts && this.c.twin && !isPair(this.c.symbol); }
  /* The hands beside the autopilot (the owner, 30.12.2026: "every coin has an air of its own… choose what suits it"): a part of the money lies in wait far under
     the price for a crash, a part waits for a strong buyer. They fall at other times than the trend does, so together they fall less (docs/LAB.md).
     Only while the autopilot plays both ways: UP alone and DOWN alone stay as the owner likes them. */
  // The leverage counts: a dollar at x20 is an order of twenty (the owner, 30.12.2026).
  get thin() { return this.c.iso ? this.c.stake * this.c.lever < 5.3 : this.c.funds * this.c.lever / this.active.length < (this.c.whole ? 5.3 : ENOUGH); }
  get team() { return this.c.mode === "auto" && !isPair(this.c.symbol) && !this.named.length ? this.c.team || [] : []; }
  get hands() { if (this.team.length) return this.team.map((m) => [suffixOf(m), 0.5]); return this.strict || this.c.mode !== "auto" || !this.c.longs || !this.c.shorts || isPair(this.c.symbol) || this.thin ? [] : Object.entries({ ":K": this.c.knives, ":B": this.c.buyers, ":V": this.c.spikes, ":F": this.c.shapes }).filter(([, part]) => part > 0); }
  get every() { const trend = this.c.longs || this.c.shorts || !this.team.length, ends = [...(trend ? [""] : []), ...(this.twins ? [DOWN] : []), ...this.hands.map(([k]) => k)]; const own = ends.length > 1 || !trend ? this.active.flatMap((s) => ends.map((x) => s + x)) : this.active, more = this.scouts; return more.length ? [...own, ...more.flatMap((s) => this.hands.map(([k]) => s + k))] : own; }
  /* Which of them are let in. A coin keeps the ways whose score is above nothing; a deal that stands is led to its end whatever the table says. */
  get bid() { return [...this.engines].filter(([k, e]) => k.endsWith(":P") && (e.push || e.broker.qty || e.broker.busy)).map(([k]) => k); }
  get keys() { const l = this.led; return [...l, ...this.bid.filter((k) => !l.includes(k))]; }
  get led() { const l = this.every; if (!this.c.learn || this.c.mode !== "auto" || this.named.length) return l; const good = l.filter((k) => this.engines.get(k)?.broker.qty || this.score(k) > 0); return good.length ? good : [[...l].sort((a, b) => this.score(b) - this.score(a))[0]]; }
  score(key) { const k = coinOf(key) + this.wayOf(key); this.scores ||= new Map(); if (!this.scores.has(k)) this.scores.set(k, worth(coinOf(key).replace(/USDT$/, ""), this.wayOf(key), this.own).score); return this.scores.get(k); }
  wayOf(key) { return handOn(key) || (isDown(key) ? "down" : this.twins || !this.c.shorts ? "up" : this.c.longs ? "up" : "down"); }
  /** Every deal that has closed since the last look goes into the robot's own table. */
  study() { for (const [key, e] of this.engines) { const l = tripsOf(e.broker.fills).filter((d) => d.end > (this.told[key] || 0)); if (!l.length) continue; if (this.told[key] !== undefined || this.c.running) for (const d of l) this.scores = null, note(this.own, coinOf(key).replace(/USDT$/, ""), !key.endsWith(":P") && handOn(key) || (d.up > 0 ? "up" : "down"), d.profit / Math.max(5, e.broker.funds) * 100); this.told[key] = l.at(-1).end; } }
  /** The coins that only the hands watch, beside the coins of the basket. knows: has this place the prices of a coin (the time machine has not all). */
  get scouts() {
    if (!this.c.scouts || !this.c.whole || !this.hands.length) return [];
    /* On 10.10.2025 the whole market fell in one hour and the traps of all the coins were filled together. So the watch gets no money of its own: what the traps
       of the basket had is shared out among all the coins, and there are only so many of them as orders the exchange takes. */
    const most = Math.floor(this.c.funds * this.c.lever * this.c.knives * (this.twins ? 2 : 1) / 5.3); return SCOUTS.filter((s) => !this.active.includes(s) && (!this.knows || this.knows(s))).slice(0, Math.max(0, most - this.active.length));
  }
  /** What part of a coin's money this engine has. All that work at once have as much as before: the hands take theirs from the two sides. */
  weight(key) { const way = this.c.split && this.wayIn(key); if (way) { const s = this.c.split[way] ?? 0, part = this.money / this.parts; return Math.min(s * this.parts, Math.max(s, 5.6 / (this.c.lever * part))); }   // a coin gets its part of the share, or the smallest deal the exchange takes, as long as the share lasts
    const hands = this.hands, own = hands.find(([k]) => String(key).endsWith(k)), all = this.twins ? 2 : 1; const here = this.active.length, seen = own ? here + this.scouts.length : here, thinner = !own || seen === here ? 1 : own[0] === ":B" ? Math.min(1, here / 4) : here / seen;   // a strong buyer is rare: a quarter of the purse for each, the room does the rest
    return (own ? own[1] * all * thinner : this.c.whole || this.team.length ? 1 : 1 - hands.reduce((x, [, p]) => x + p, 0)) * this.each; }
  side(key) { if (handOn(key)) return { mode: handOn(key), longs: true, shorts: true }; if (!this.twins) return {};
    // Usually the first engine of a coin is for the way up; when it already holds a short, the second one takes the way up beside it.
    const coin = coinOf(key), a = this.engines.get(coin)?.broker.qty || 0, b = this.engines.get(coin + DOWN)?.broker.qty || 0, turned = a < 0 || b > 0, down = isDown(key) !== turned; return down ? { longs: false, shorts: true } : { longs: true, shorts: false }; }
  get each() { if (!this.twins) return 1; const now = this.closed, top = Math.max(this.peak, this.c.funds, now); return 0.5 + 0.5 * (this.c.smart ? Math.max(0, Math.min(1, (now / top - SMART.keep) / (1 - SMART.keep))) : 1); }
  /** What the other engines of this coin hold beside the one that is shown. */
  others(symbol, e) { return [symbol, symbol + DOWN, ...Object.keys(HANDS).map((k) => symbol + k)].map((k) => this.engines.get(k)).filter((x) => x && x !== e); }
  /** The one to be shown for a coin: the side that is in a deal, or the one the days are for. */
  lead(symbol) { const up = this.engines.get(symbol), down = this.engines.get(symbol + DOWN); if (!up?.broker.qty && !down?.broker.qty) { const h = this.others(symbol, null).filter((x) => x.broker.qty).sort((x, y) => Math.abs(y.broker.qty * y.broker.price) - Math.abs(x.broker.qty * x.broker.price))[0]; if (h) return h; }   // whoever is in a deal there is the one to be shown
    if (!down && !up) return this.others(symbol, null).sort((x, y) => Math.abs(y.broker.qty * y.broker.price) - Math.abs(x.broker.qty * x.broker.price))[0]; if (!down) return up; if (!up) return down; return up.broker.qty ? up : down.broker.qty || down.sky?.mode === "down" ? down : up; }
  get held() { return [...this.engines.values()].some((e) => e.broker.qty); }
  // Every engine gets the settings of the purse; those that are not on the switch any more finish and go.
  // kept: the coins that go on with the money they had when the robot fell asleep; dividing it anew each time would forget what they have earned.
  sync(kept = new Set()) {
    const active = this.keys, part = this.c.funds / this.parts;
    for (const symbol of active) {
      const e = this.engines.get(symbol) || this.make(symbol); e.leaving = null;
      if (symbol.endsWith(":P")) { const { funds, symbol: _, ...own } = this.c; e.configure({ ...own, ...this.side(symbol), maxLoss: e.bidLoss ?? e.c.maxLoss }); continue; }
      const { funds, symbol: _, ...own } = this.c, rest = { ...own, ...this.side(symbol) }; e.configure(e.broker.qty || kept.has(symbol) ? rest : { ...rest, funds: Math.max(5, part * (this.hands.length || this.c.split ? this.weight(symbol) : 1)) });
    }
    if (!kept.size) this.level();
    for (const [symbol, e] of this.engines) if (!active.includes(symbol)) { if (e.broker.qty || e.broker.busy) { e.leaving ||= this.c.turn; e.configure({ running: this.c.running }); } else this.drop(symbol); }
  }
  drop(symbol) { this.done += this.engines.get(symbol).broker.cash; this.engines.delete(symbol); }
  // What is left after everything that is closed; money: the part of it that works.
  get closed() { let x = this.c.funds + this.done; for (const e of this.engines.values()) x += e.broker.cash; return x; }
  get money() { const now = this.closed - this.box; return this.c.grow ? now : Math.min(this.c.funds, now); }
  get ease() { if (!this.c.smart) return 1; const now = this.closed, top = Math.max(this.peak, this.c.funds, now); return Math.max(1 / this.c.lever, Math.min(1, (now / top - SMART.keep) / (1 - SMART.keep))); }
  /* The coins that hold nothing divide the money anew, so what one has earned works in all. Of a new profit a part goes
     into the box first. */
  level() {
    this.peak = Math.max(this.peak, this.closed);
    const now = this.closed - this.box; this.top ||= now;
    // The grid needs all it has: nothing is put aside from it.
    if (this.c.grow && now > this.top && this.c.mode !== "wide" && !isPair(this.c.symbol)) { const x = (now - this.top) * this.c.save; this.box += x; this.top = now - x; }
    const active = this.keys; if (active.some((s) => !this.engines.has(s))) return this.sync(new Set(this.engines.keys()));   // the years of more coins have come meanwhile
    for (const s of active) { if (s.endsWith(":P")) continue; const part = Math.max(5.3, this.money / this.parts * this.weight(s)), e = this.engines.get(s), b = e.broker; if (b.qty || b.busy || Math.abs(part - b.funds) < b.funds * 0.03 && Math.abs(b.cash) < b.funds * 0.03) continue;   // what it has lost or earned is counted in: only the money of now matters
      this.done += b.cash; b.cash = 0; e.configure({ funds: part }); }
  }
  /* Called after every move of the market. With play money nothing makes the bot sit: when the working money is over, it is
     taken from the box, up to the sum it was given; it stops only when there is nothing left to make an order with. */
  sweep(now = Date.now()) {
    this.study(); this.kickOff(now);
    if (this.c.running && !this.strict) {
      this.level(); if (this.money < 5 && !this.held) { const x = Math.min(this.box, this.c.funds - this.money); if (x > 0 && this.money + x >= 5) { this.box -= x; this.taken += x; this.log({ event: "refill", sum: x }); this.level(); } else this.flat("Деньги кончились"); }
      const active = this.keys; for (const [symbol, e] of this.engines) if (!active.includes(symbol) && !e.broker.qty && !e.broker.busy) this.drop(symbol); return;
    }
    if (this.c.running && this.equity() <= this.c.funds * (1 - this.c.maxLoss)) this.flat("Достигнут предел убытка " + Math.round(this.c.maxLoss * 100) + "%");
    this.level();
    /* A coin that has lost half of its part must not stand aside for ever while the desk says "works". The autopilot begins
       anew with it when its market has turned; the limit of the whole purse stays where it was. UP and DOWN come back
       when the price goes their way again. HOLD stops openly: there it is the owner's to say. */
    const lost = (e) => e?.halted && e.lost !== undefined && !e.broker.qty && !e.broker.busy;
    const one = this.active.length === 1 && this.engines.get(this.active[0]);
    if (this.c.running && lost(one) && (this.c.mode === "hold" || this.money < 5)) this.flat(this.money < 5 ? "Рабочие деньги кончились" + (this.box ? ", копилка цела" : "") : one.halted + " от последней доли");
    const back = (e) => { if (this.c.mode === "knife" || this.c.mode === "buyer") return e.now - e.lostAt > 864e5; const way = e.sky?.mode, s = e.view?.s, side = this.c.mode === "up" ? 1 : this.c.mode === "down" ? -1 : 0; return side ? way === this.c.mode && s?.ma && (e.view.price - s.ma) * side > 0 : way && way !== "wait" && way !== e.lost; };
    if (this.c.running) for (const s of this.active) { const e = this.engines.get(s); if (!lost(e) || !back(e)) continue; this.log({ symbol: s, event: "back", why: e.halted }); this.done += e.broker.cash; e.broker.cash = 0; e.configure({ running: true, funds: Math.max(5, this.money / this.parts) }); }
    const active = this.keys; for (const [symbol, e] of this.engines) if (!active.includes(symbol) && !e.broker.qty && !e.broker.busy) this.drop(symbol); }
  set(patch) {
    const c = { ...cleanConfig(this.c, patch), ...this.fixed }, coins = patch.coins === undefined ? this.coins : clean(patch.coins);
    if (!coins) throw Error("Корзина: от 1 до 12 монет через пробел, например XRP SOL ETC");
    if (c.funds !== this.c.funds && this.held) throw Error("Сумму можно менять, когда позиций нет");
    if (c.funds !== this.c.funds) this.top = this.peak = this.taken = 0;
    const go = c.running && !this.c.running && c.kick; this.c = c; this.coins = coins; this.sync(); this.kick = go ? { tries: 0 } : c.running ? this.kick : null;
  }
  /** What a deal may cost at the most: the loss the owner allows, and no more than is left till it. */
  get spare() { let open = 0; for (const [k, e] of this.engines) if (k.endsWith(":P") && (e.broker.qty || e.push)) open += (e.bidLoss || 0) * e.broker.funds; return Math.max(0, Math.min(this.money * this.c.maxLoss, this.strict ? this.closed - this.c.funds * (1 - this.c.maxLoss) : Infinity) - open); }
  /** GO IN NOW on a coin: part of all the money. A deal that stands this way already is added to. */
  enter(symbol, up, part = this.c.part, now = Date.now(), share = this.spare, { kind, price } = {}) {
    /* By the market, by a limit at a better price or by an order that waits for the price to break through (the owner, 02.01.2027: "ставя лимитки, отложенные или рынком"): the same in the history, on live prices and at the exchange. */
    const own = kind === "limit" || kind === "conditional", at = own ? Number(price) : 0, near = [...this.engines].find(([k, e]) => coinOf(k) === coinOf(symbol) && (e.view?.price || e.broker.price))?.[1], last = near?.view?.price || near?.broker.price; if (own) { if (!(at > 0)) throw Error("Нужна цена"); if (last && (kind === "limit" ? (at - last) * up >= 0 : (at - last) * up <= 0)) throw Error(kind === "limit" ? "Лимитка в " + (up > 0 ? "лонг ставится ниже" : "шорт ставится выше") + " цены. Для пробоя есть ОТЛОЖЕННЫЙ" : "Отложенный в " + (up > 0 ? "лонг ставится выше" : "шорт ставится ниже") + " цены. Для захода получше есть ЛИМИТКА"); if (last && Math.abs(at / last - 1) > 0.5) throw Error("Эта цена дальше 50% от рынка: проверь"); }
    const coin = coinOf(symbol), money = this.money, funds = money * part, worth = funds * this.c.lever, loss = share; if (isPair(coin)) throw Error("Это для монет биржи"); if (!(part > 0 && part <= 1)) throw Error("Часть денег: от 1 до 100%"); if (worth < 5.3) throw Error("Это всего $" + worth.toFixed(2) + ", а биржа берёт от $5. Подвинь часть до " + Math.ceil(5.3 / (money * this.c.lever) * 100) + "%"); if (loss < 0.1) throw Error("Предел потери уже занят открытыми сделками. Подними «Закрыть сделку, если потеряла» или закрой одну");
    const bid = { up, t: now, worth, loss, ...(own ? { kind, price: at } : {}) }, same = [...this.engines].find(([k, e]) => coinOf(k) === coin && Math.sign(e.broker.qty) === up); if (same) { same[1].broker.cancel((o) => o.role === "AN"); same[1].push = bid; same[1].halted = null; return "add"; }
    const key = coin + ":P", was = this.engines.get(key); if (was?.broker.qty) throw Error("По этой монете уже стоит твоя сделка в другую сторону"); if (was) this.drop(key); const e = this.make(key, this.broker(Math.max(1, funds))); e.bidLoss = Math.min(0.9, loss / Math.max(1, funds)); e.push = bid; this.sync(); return "new";
  }
  /* START: a part at once (kick). One side is switched on - there, whatever the days say: he has pressed it; both - where the trend of the coin goes. As many coins as the smallest order allows, the best first. */
  kickOff(now = Date.now()) {
    if (!this.kick || !this.c.running) return; const { longs, shorts } = this.c, one = this.c.mode === "auto" && longs !== shorts ? longs ? 1 : -1 : 0, trend = this.c.mode === "auto" && (longs || shorts), list = []; let blind = 0; if (!trend || this.named.length) { this.kick = null; return; }
    for (const s of this.active) { const l = [...this.engines].filter(([k]) => coinOf(k) === s), sky = l.map(([, e]) => e.sky?.mode).find(Boolean); if (!sky || !l.some(([, e]) => e.view?.price || e.broker.price)) { blind += 1; continue; } if (l.some(([, e]) => e.broker.qty)) continue; const up = one || (sky === "up" ? 1 : sky === "down" ? -1 : 0), score = up && worth(s.replace(/USDT$/, ""), up > 0 ? "up" : "down", this.own).score; if (up && (one || !this.c.learn || score > 0)) list.push({ s, up, score }); }
    if (blind && (this.kick.tries += 1) < 60) return; this.kick = null; const all = this.spare, n = Math.min(list.length, Math.floor(this.money * this.c.part * this.c.lever / 5.3)); for (const x of list.sort((a, b) => b.score - a.score).slice(0, n)) try { this.enter(x.s, x.up, this.c.part / n, now, all / n); } catch (e) { this.log({ symbol: x.s, event: "kick", why: e.message }); }
  }
  /** side: only the deal that goes this way, the other one plays on. */
  softly(side = 0) { if (side) { for (const e of this.engines.values()) if (Math.sign(e.broker.qty) === side) e.softly(true); return; } this.c = { ...this.c, running: false }; for (const e of this.engines.values()) e.softly(); }
  /** What he has bid and is still waiting is taken off. */
  unbid(key) { const e = this.engines.get(key); if (!e?.push) throw Error("Этого ордера уже нет"); e.push = null; e.broker.cancel((o) => o.role === "AN"); this.sync(); }
  /** One deal of a coin, by its key; without a key the one that is shown. */
  shut(key, now) { const e = this.engines.get(key) || this.lead(this.c.symbol); if (!e?.shut(now)) throw Error("Этой сделки уже нет"); return e; }
  flat(why) { this.c = { ...this.c, running: false }; for (const e of this.engines.values()) e.flat(why); }
  equity() { let x = this.c.funds + this.done; for (const { broker: b } of this.engines.values()) x += b.equity() - b.funds; return x; }
  save() { return { own: this.own, told: this.told, config: this.c, coins: this.coins, done: this.done, box: this.box, top: this.top, peak: this.peak, taken: this.taken, brokers: Object.fromEntries([...this.engines].map(([s, e]) => [s, { ...e.broker.save(), leaving: e.leaving, memo: e.memo() }])) }; }
}
/** A purse that goes on with what it was doing: a robot that works stays at work. */
export function revive(saved, log, fixed) { return new Purse(saved, log, fixed, undefined, true); }
export function clean(list) {
  if (typeof list === "string") list = list.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  if (!Array.isArray(list)) return null;
  const out = [...new Set(list.map((s) => isPair(s) || String(s).endsWith("USDT") ? String(s) : s + "USDT"))];
  return out.length && out.length <= 12 && out.every(isSymbol) ? out : null;
}
