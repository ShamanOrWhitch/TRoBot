import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { readSafe, writeSafe } from "./disk.mjs";
import { decode } from "./orca.mjs";
import { HURRY, STAY, Swaps, TOKENS, cell, spare, whole } from "./swap.mjs";
import { DEAD, KEEP, moment, stateOf, store } from "./fuel.mjs";
import { addressOf, closeCell, compile, forPhantom, fresh, moveSol, moveToken, openCell, signed } from "./tx.mjs";
/* The robot (the owner, 27.12.2026: "to confirm every exchange is impossible for a man"). It has a small wallet of its own; the
   owner fills it with one signature and presses START, and it exchanges by itself. The owner's big wallet is out of its reach:
   there is no key of it here. Everything that is checked for the owner is checked for the robot too (swap.mjs), and more:
   only the three known tokens, by their addresses; the fee of the net not above a hundredth of the exchange; three failures, or
   a fall of the number of tokens by a seventh, stop it. Money leaves its wallet for one address only: the owner's. */
const GONE = "Тробот переехал на сервер, управляй им на сайте: walkingyog.com/trobot";
export const RULES = { floor: 0.0015, sol: 0.004, keepSol: 0.0025, fee: 0.01, gap: 120000, fails: 3, fall: 0.15 };
const NAMES = ["POLIS", "ATLAS", "USDC"], held = (a) => a ? Buffer.from(a.data[0], "base64").readBigUInt64LE(64) : 0n;
export class Robot {
  constructor({ dir, orca, cabinet, net, seal, unseal, rate = null, solar = null, before = null, now = Date.now }) {
    const file = dir + "/robot.json"; if (existsSync(file) && !readSafe(file)) throw Error("robot.json не читается: не трогай его, в нём ключ"); const s = readSafe(file) || {};
    Object.assign(this, { file, dir, orca, cabinet, seal, unseal, now, address: s.address || null, home: s.home || null, sealed: s.sealed || null, on: s.on === true && s.keep === true && !s.moved && !s.moving, keep: s.keep !== false, fails: s.fails || 0, peak: s.peak || 0, last: s.last || 0, since: s.since || 0, note: s.note || null, fund: null, back: s.back || null, rate, proved: s.proved || 0, solar, before, auto: s.auto !== false, hold: s.hold || KEEP.first, late: 0, rest: 0, fuelAt: 0, fuelNote: null, moved: s.moved || null, moving: s.moving || null, give: s.give || 0, gave: s.gave || 0, returns: s.returns || [], moves: s.moves || null, known: s.known || null, track: readSafe(dir + "/robot-track.json")?.track || [], looked: 0, looks: 0, purse: null, busy: false, told: null });
    this.eye = { get address() { return self.address; }, rpc: (...a) => orca.rpc(...a), ask: (p) => orca.ask(p), look: () => { this.purse = null; } }; const self = this;
    this.swaps = new Swaps({ file: dir + "/robot-swaps.json", orca: this.eye, net, now, floor: RULES.floor });
  }
  save() { const { address, home, sealed, on, keep, fails, peak, last, since, note, back, proved, give, gave, auto, hold, moved, moving } = this; writeSafe(this.file, JSON.stringify({ address, home, sealed, on, keep, fails, peak, last, since, note, back, proved, give, gave, auto, hold, moved, moving, returns: this.returns.slice(-100), moves: this.moves?.slice(-300) || null, known: this.known })); }
  log(event, more = {}) { try { appendFileSync(this.dir + "/robot.jsonl", JSON.stringify({ t: this.now(), event, ...more }) + "\n"); } catch { /* the disk is full: the exchange itself is in the net */ } }
  say(text) { if (this.note !== text) { this.note = text; this.save(); } }
  /** Once in a life: a second key would leave the money of the first one behind. */
  async create() { if (this.address) throw Error("Кошелёк Тробота уже есть"); if (!this.orca.address) throw Error("Сначала подключи свой кошелёк"); if (this.making) throw Error("Уже делаю"); this.making = true; try { const x = fresh(), sealed = await this.seal(x.seed), back = await this.unseal(sealed); if (addressOf(back) !== x.address) throw Error("Замок ключа не сошёлся"); Object.assign(this, { address: x.address, home: this.orca.address, sealed }); this.save(); this.log("create"); } finally { this.making = false; } }
  /** One wallet, one place of work: after the move nothing goes out of here. The spare key stays and can be copied. */
  here() { if (this.lastWay) return; if (this.moved || this.moving) throw Error(this.moved ? GONE : "Тробот переезжает на сервер, подожди"); }
  async seed() { const s = await this.unseal(this.sealed); if (addressOf(s) !== this.address) throw Error("Ключ не от этого кошелька"); return s; }
  async copyKey(sure) { if (!this.address) throw Error("Кошелька ещё нет"); if (sure !== true) throw Error("Нужно подтверждение"); this.log("key-copied"); return forPhantom(await this.seed()); }
  async read() { const l = (await this.orca.rpc("getMultipleAccounts", [[this.address, ...NAMES.map((n) => cell(this.address, n))], { encoding: "base64" }])).value; this.purse = { sol: (l[0]?.lamports || 0) / 1e9, cells: l.slice(1).map(Boolean), ...Object.fromEntries(NAMES.map((n, i) => [n, Number(held(l[i + 1])) / 10 ** TOKENS[n].dec])), at: this.now() }; this.notice(); return this.purse; }
  /** What has come and gone by itself, not by an exchange, is seen by the purse alone: so a filling is shown when it is there. */
  notice() {
    const p = this.purse, n = NAMES.map((x) => p[x]); if (!this.moves) { let old = []; try { old = readFileSync(this.dir + "/robot.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l)); } catch { /* a new one */ } this.moves = old.filter((x) => x.event === "fund").map((x) => ({ t: x.t, kind: "in", POLIS: x.polis, ATLAS: x.atlas, USDC: 0 })).concat(this.returns.map((x) => ({ t: x.t, kind: x.kind, POLIS: -x.came.POLIS, ATLAS: -x.came.ATLAS, USDC: -x.came.USDC }))).sort((a, b) => a.t - b.t); this.known = n; this.save(); }
    else if (!this.swaps.open && !this.back && this.known) { const d = n.map((x, i) => x - this.known[i]); if (d.some((x, i) => x > [0.5, 5, 0.01][i])) { this.moves.push({ t: this.now(), kind: "in", POLIS: Math.max(0, d[0]), ATLAS: Math.max(0, d[1]), USDC: Math.max(0, d[2]) }); this.peak = 0; this.log("came", { POLIS: d[0], ATLAS: d[1] }); this.known = n; this.save(); } }
    // After an exchange or a return the purse is learnt anew. It used not to be, and the next filling passed for a harvest (27.12.2026: "+548%").
    else if (!this.swaps.open && !this.back) { this.known = n; this.save(); }
    this.mend();
    const price = this.price(), last = this.track.at(-1); if (price && (!last || this.now() - last[0] > 600000 || n.some((x, i) => Math.abs(x - last[i + 1]) > 0.01))) { this.track.push([this.now(), ...n, price[0], price[1]]); if (this.track.length > 4000) this.track = this.track.filter((x, i) => i % 2 || i > 3000); try { writeSafe(this.dir + "/robot-track.json", JSON.stringify({ track: this.track })); } catch { /* the disk is full */ } }
  }
  /** Once after a start: a filling that is in the journal, and is seen to have come in the line of the purse, but was not counted. */
  mend() {
    if (this.mended || !this.moves) return; this.mended = true; let old = []; try { old = readFileSync(this.dir + "/robot.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l)); } catch { return; } const near = (x, y) => Math.abs(x - y) <= Math.max(1, y * 0.01), fresh = [];
    for (const x of old) {
      if (x.event !== "fund" || this.moves.some((m) => m.kind === "in" && m.t >= x.t - 1000 && m.t < x.t + 36e5 && near(m.POLIS, x.polis) && near(m.ATLAS, x.atlas))) continue;
      const i = this.track.findIndex((p, k) => k && p[0] >= x.t && p[0] < x.t + 36e5 && near(p[1] - this.track[k - 1][1], x.polis) && near(p[2] - this.track[k - 1][2], x.atlas)); if (i > 0) fresh.push({ t: this.track[i][0], kind: "in", POLIS: x.polis, ATLAS: x.atlas, USDC: 0 });
    }
    if (fresh.length) { this.moves = [...this.moves, ...fresh].sort((a, b) => a.t - b.t); this.log("mended", { count: fresh.length }); this.save(); }
  }
  /** What was given to him, less what was taken back. */
  get given() { return (this.moves || []).reduce((a, x) => NAMES.map((n, i) => a[i] + (x[n] || 0)), [0, 0, 0]); }
  // The price of now: the common one, or that of the owner's own positions.
  price() { return this.rate?.()?.usd || this.orca.list?.find((x) => x.names[0] === "POLIS" && x.names[1] === "ATLAS")?.usd || null; }
  async hash() { return (await this.orca.rpc("getLatestBlockhash", [{ commitment: "confirmed" }])).value; }
  /** The filling: made here, signed by the owner in Phantom, rehearsed before. */
  async prepareFund({ polis = 0, atlas = 0, sol }) {
    this.here();
    if (!this.address) throw Error("Сначала создай кошелёк Тробота"); if (this.orca.address !== this.home) throw Error("Этот Тробот привязан к другому твоему кошельку"); if (![polis, atlas, sol ?? 0].every((x) => Number.isFinite(x) && x >= 0) || !(polis + atlas + (sol ?? RULES.sol) > 0)) throw Error("Впиши, сколько дать Троботу"); polis = Math.floor(polis); atlas = Math.floor(atlas); if (sol > 0.1) throw Error("SOL Троботу нужно совсем мало, до 0,1");
    const p = this.price(); if (!p) throw Error("Жду цену из сети"); await this.read(); sol ??= this.purse.sol < DEAD ? RULES.sol : 0;   // the SOL is added only when it runs out
    if (!(polis + atlas + sol > 0)) throw Error("Впиши, сколько дать Троботу"); const value = (polis + this.purse.POLIS) * p[0] + (atlas + this.purse.ATLAS) * p[1] + this.purse.USDC; const units = { POLIS: polis * 1e8, ATLAS: atlas * 1e8 }, me = this.home, mine = (await this.orca.rpc("getMultipleAccounts", [["POLIS", "ATLAS"].map((n) => cell(me, n)), { encoding: "base64" }])).value.map((x) => Number(held(x)) / 1e8); [["POLIS", polis], ["ATLAS", atlas]].forEach(([n, x], i) => { if (x > spare(n, mine[i])) throw Error(`У тебя должно остаться ${STAY[n]} ${n}. Можно дать до ${spare(n, mine[i])}`); });
    // The cell for USDC costs 0.002 SOL and is needed only by those who sell both for dollars.
    const list = [...NAMES.filter((n, i) => !this.purse.cells[i] && (n !== "USDC" || this.cabinet.config?.cash)).map((n) => openCell(me, this.address, n)), ...["POLIS", "ATLAS"].filter((n) => units[n] > 0).map((n) => moveToken(me, this.address, n, units[n])), ...(sol > 0 ? [moveSol(me, this.address, Math.round(sol * 1e9))] : [])], h = await this.hash(), bytes = compile(me, list, h.blockhash);
    const sim = (await this.orca.rpc("simulateTransaction", [bytes.toString("base64"), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: "base64", addresses: [me] } }])).value; if (sim.err) throw Error("Репетиция не прошла: хватает ли монет и SOL на твоём кошельке?"); const left = (sim.accounts?.[0]?.lamports || 0) / 1e9; if (left < 0.003) throw Error("На твоём кошельке осталось бы слишком мало SOL");
    this.fund = { t: this.now(), polis, atlas, sol, value: polis * p[0] + atlas * p[1], left, cells: list.length }; return bytes.toString("base64");
  }
  start({ keep = true } = {}) { this.here(); if (!this.address) throw Error("Сначала создай кошелёк Тробота"); if (!this.cabinet.config) throw Error("Сначала перенеси настройки с учебного"); if (this.back) throw Error("Сейчас возвращаю монеты"); Object.assign(this, { on: true, keep: keep === true, fails: 0, peak: 0, since: this.now(), note: null }); this.save(); this.log("start", { config: this.cabinet.config }); }
  stop(why = "Остановлен тобой") { if (this.on) this.log("stop", { why }); this.on = false; this.note = why; this.save(); }
  /** Home go whole numbers, and a little stays, so that the cells live. close: all to the last crumb, with the deposits of the
      cells and the SOL. Only to the owner's address, written down at the creation. */
  async bringBack({ close = false } = {}) {
    this.here();
    if (!this.address) throw Error("Кошелька ещё нет"); if (this.swaps.open) throw Error("Сначала закончится начатый обмен"); if (this.back) throw Error("Уже возвращаю"); if (this.busy) throw Error("Тробот занят, нажми через минуту"); this.stop("Возвращаю на твой кошелёк"); this.busy = true;
    try { const p = await this.read(), names = NAMES.filter((n, i) => p.cells[i]); if (!names.length && p.sol < 0.00001) throw Error("У Тробота пусто"); const l = (await this.orca.rpc("getMultipleAccounts", [names.length ? names.map((n) => cell(this.address, n)) : [this.address], { encoding: "base64" }])).value, h = await this.hash(), lamports = Math.round(p.sol * 1e9) - 5000; if (lamports < 0) throw Error("У Тробота нет SOL даже на возврат: пришли ему 0,002 SOL");
      const rent = await this.orca.rpc("getMinimumBalanceForRentExemption", [165]), homes = (await this.orca.rpc("getMultipleAccounts", [NAMES.map((n) => cell(this.home, n)), { encoding: "base64" }])).value, open = names.filter((n, i) => held(l[i]) > 0n && !homes[NAMES.indexOf(n)]); if (open.length && lamports < open.length * rent) throw Error("Не хватает SOL открыть ячейку на твоём кошельке");
      if (!close) { const go = names.map((n, i) => { const x = spare(n, Number(held(l[i])) / 10 ** TOKENS[n].dec); return [n, whole(n) ? BigInt(x) * BigInt(10 ** TOKENS[n].dec) : held(l[i])]; }).filter(([n, u]) => u > 0n); const extra = lamports - open.length * rent - RULES.keepSol * 1e9, part = [...go.flatMap(([n, u]) => [...(open.includes(n) ? [openCell(this.address, this.home, n)] : []), moveToken(this.address, this.home, n, u)]), ...(extra > 500000 ? [moveSol(this.address, this.home, Math.round(extra))] : [])]; if (!part.length) throw Error("У Тробота остался только неприкосновенный запас"); await this.away(part, h, "back"); return; }
      const list = names.flatMap((n, i) => [...(open.includes(n) ? [openCell(this.address, this.home, n)] : []), ...(held(l[i]) > 0n ? [moveToken(this.address, this.home, n, held(l[i]))] : []), closeCell(this.address, this.home, n)]), rest = lamports - open.length * rent; if (rest > 0) list.push(moveSol(this.address, this.home, rest));
      await this.away(list, h, "close"); } finally { this.busy = false; }
  }
  /** The proof (the owner: "I send a hundred there, and it gives nothing back"): one POLIS goes home by the very way all the rest
      will go. Until the net has shown it at home, no more than two dollars are taken in. */
  async tryBack() {
    this.here();
    if (!this.address) throw Error("Кошелька ещё нет"); if (this.back) throw Error("Уже возвращаю"); if (this.swaps.open || this.busy) throw Error("Тробот занят, нажми через минуту"); this.busy = true;
    try { const p = await this.read(), n = spare("POLIS", p.POLIS) >= 1 ? ["POLIS", 1] : spare("ATLAS", p.ATLAS) >= 10 ? ["ATLAS", 10] : null; if (!n) throw Error("Возвращать пока нечего: сначала пополни"); await this.home1([n], "test"); } finally { this.busy = false; }
  }
  /** Any sum at any moment, and it goes on trading with the rest. */
  async bringOut({ polis = 0, atlas = 0 }) {
    this.here();
    if (!this.address) throw Error("Кошелька ещё нет"); if (this.back) throw Error("Уже возвращаю"); if (this.swaps.open || this.busy) throw Error("Тробот занят обменом, нажми через минуту"); if (![polis, atlas].every((x) => Number.isFinite(x) && x >= 0)) throw Error("Нужно число"); const want = [["POLIS", Math.floor(polis)], ["ATLAS", Math.floor(atlas)]].filter(([, x]) => x > 0); if (!want.length) throw Error("Впиши, сколько вывести"); this.busy = true;
    try { const p = await this.read(); for (const [n, x] of want) if (x > spare(n, p[n])) throw Error(`Можно вывести до ${spare(n, p[n])} ${n}: ${STAY[n]} остаются, чтобы ячейка не опустела`); await this.home1(want, "out"); } finally { this.busy = false; }
  }
  /** So many of these tokens go home; a cell is opened there when there is none. */
  async home1(sums, kind) { const homes = (await this.orca.rpc("getMultipleAccounts", [sums.map(([n]) => cell(this.home, n)), { encoding: "base64" }])).value; await this.away(sums.flatMap(([n, x], i) => [...(homes[i] ? [] : [openCell(this.address, this.home, n)]), moveToken(this.address, this.home, n, BigInt(Math.round(x * 10 ** TOKENS[n].dec)))]), await this.hash(), kind); }
  /** What is above this sum in dollars is sent home by itself; 0 - nothing. */
  setGive(x) { x = Number(x); if (!(x === 0 || x >= 1 && x <= 10000)) throw Error("Впиши сумму от $1 или оставь пусто"); if (x && !this.proved) throw Error("Сначала проверь возврат"); this.give = x; this.save(); }
  /** The store of SOL, how it stands and what is good now. */
  fuel(p = this.purse, price = this.price()) {
    if (!p) return null; const sol = this.rate?.()?.sol || this.orca.fuel?.price || 0, fees = this.swaps.list.filter((x) => x.state === "done" && x.sol > 0).slice(-5).map((x) => x.sol), fee = fees.length ? Math.min(0.001, Math.max(...fees)) : undefined, worth = price ? p.POLIS * price[0] + p.ATLAS * price[1] + p.USDC : 0, s = store({ want: this.hold, fee, worth, sol }), c = this.solar?.();
    return { have: p.sol, ...s, dead: DEAD, state: stateOf(p.sol, s), fee: fee || 0.000005, left: Math.max(0, Math.floor((p.sol - RULES.floor) / (fee || 0.000005))), usd: sol, auto: this.auto, hold: this.hold, note: this.fuelNote, moments: price && sol ? { POLIS: moment(c?.POLIS, price[0] / sol), ATLAS: moment(c?.ATLAS, price[1] / sol) } : null };
  }
  setFuel({ auto, want } = {}) { if (want !== undefined) { want = Number(want); if (!(want >= KEEP.least && want <= KEEP.most)) throw Error("Запас SOL: от 0,005 до 0,5"); this.hold = want; } if (auto !== undefined) this.auto = auto === true; this.save(); this.log("fuel-set", { auto: this.auto, want: this.hold }); }
  /** A little of its own POLIS or ATLAS goes into SOL. When there is time, a bounce is waited for; when it runs out, it is done at once. hand: the owner has pressed. */
  async refuel(p, price, hand = false) {
    const f = this.fuel(p, price); if (!f || !f.usd || !price) { if (hand) throw Error("Жду цену из сети"); return false; } if (f.state === "dead") { this.fuelNote = "SOL осталось меньше, чем нужно на сам обмен. Пришли Троботу 0,004 SOL"; if (hand) throw Error(this.fuelNote); return false; }
    if (!hand && (!this.auto || f.state === "full" || this.now() - this.fuelAt < 600000)) return false; if (f.want - p.sol < 0.0002) { if (hand) throw Error("SOL хватает: примерно на " + f.left + " обменов"); return false; }
    // Of the two the one that has gone up further from its bottom, if there is enough of it.
    const need = (f.want - p.sol) * f.usd * 1.01, l = ["POLIS", "ATLAS"].map((n, i) => ({ n, m: f.moments?.[n], amount: Math.ceil(need / price[i]), can: spare(n, p[n]) })).filter((x) => x.can >= x.amount && x.amount > 0).sort((a, b) => (b.m?.up ?? 0) - (a.m?.up ?? 0)), x = l[0];
    if (!x) { this.fuelNote = "Не из чего пополнить SOL: пополни POLIS или ATLAS"; if (hand) throw Error(this.fuelNote); return false; } if (!hand && f.state === "soon" && !x.m?.good) { this.fuelNote = "SOL пополню сам, когда POLIS или ATLAS чуть отскочат вверх"; return false; }
    this.fuelAt = this.now(); try { await this.swaps.prepare({ from: x.n, to: "SOL", amount: x.amount }); } catch (e) { this.fuelNote = "SOL пока не пополнил: " + e.message; if (hand) throw Error(this.fuelNote); return false; }
    const o = this.swaps.order; if (o.sol * f.usd > Math.max(o.value * RULES.fee, 0.003)) { this.swaps.refuse({ id: o.id }); this.fuelNote = "Сеть просит за пополнение SOL слишком дорого, жду дешевле"; if (hand) throw Error(this.fuelNote); return false; } if (!hand && !this.on) { this.swaps.refuse({ id: o.id }); return false; } this.fuelNote = null; await this.go(o); return true;
  }
  /** The button of the owner. */
  async refuelNow() { this.here(); if (!this.address) throw Error("Кошелька ещё нет"); if (this.back || this.swaps.open || this.busy) throw Error("Тробот занят, нажми через минуту"); const price = this.price(); this.busy = true; try { await this.refuel(await this.read(), price, true); } finally { this.busy = false; } }
  /** Written down before it is sent: whatever happens to the light, the net is asked by this very number. */
  async go(o) { const s = signed(Buffer.from(this.swaps.sign({ id: o.id, account: this.address }), "base64"), await this.seed()); this.swaps.sent({ id: o.id, signature: s.signature }); this.tx = null; this.log("send", { from: o.from, to: o.to, give: o.give, min: o.min, loss: o.loss, route: o.route, signature: s.signature }); if (this.before) await this.before(); this.tx = s.bytes.toString("base64"); this.say(o.to === "SOL" ? `Пополняю SOL на комиссии: меняю ${o.give} ${o.from}` : `Меняю ${o.from} на ${o.to}`); await this.send(this.tx); }
  async giveHome(p, price) {
    const worth = p.POLIS * price[0] + p.ATLAS * price[1] + p.USDC; if (!this.give || !this.proved || worth < this.give * 1.05 + 0.5 || this.now() - this.gave < 216e5) return false; const f = (worth - this.give) / worth, sums = [["POLIS", p.POLIS], ["ATLAS", p.ATLAS], ["USDC", p.USDC]].map(([n, x]) => [n, whole(n) ? Math.floor(Math.min(spare(n, x), x * f)) : Math.floor(x * f * 100) / 100]).filter(([, x]) => x > 0); if (!sums.length) return false;
    this.gave = this.now(); this.save(); await this.home1(sums, "give"); return true;
  }
  async away(list, h, kind) {
    const x = signed(compile(this.address, list, h.blockhash), await this.seed()); this.back = { signature: x.signature, tx: x.bytes.toString("base64"), last: h.lastValidBlockHeight, t: this.now(), kind }; this.save(); this.log("back", { kind, signature: x.signature }); if (this.before) await this.before(); await this.send(this.back.tx);
  }
  /** The same signed record may be sent many times: the net takes it once. */
  async send(tx) { try { await this.orca.rpc("sendTransaction", [tx, { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 3 }]); } catch { /* the answer is asked from the net, not from here */ } }
  async watchBack() { const b = this.back, s = (await this.orca.rpc("getSignatureStatuses", [[b.signature], { searchTransactionHistory: true }])).value[0]; if (s?.err) { this.back = null; this.say("Возврат не прошёл, монеты у Тробота на месте. Нажми ещё раз"); return; } if (["confirmed", "finalized"].includes(s?.confirmationStatus)) {
    // Not what was meant is written down but what the net has shown at the owner's address.
    const t = await this.orca.rpc("getTransaction", [b.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]); if (!t?.meta) return; const of = (l, n) => (l || []).filter((x) => x.owner === this.home && x.mint === TOKENS[n].mint).reduce((a, x) => a + Number(x.uiTokenAmount.uiAmountString), 0), i = t.transaction.message.accountKeys.findIndex((k) => (k.pubkey || k) === this.home), came = { SOL: i < 0 ? 0 : (t.meta.postBalances[i] - t.meta.preBalances[i]) / 1e9, ...Object.fromEntries(NAMES.map((n) => [n, of(t.meta.postTokenBalances, n) - of(t.meta.preTokenBalances, n)])) };
    if (NAMES.some((n) => came[n] > 0)) this.proved ||= this.now(); this.returns.push({ t: this.now(), kind: b.kind, came, signature: b.signature }); (this.moves ||= []).push({ t: this.now(), kind: b.kind, POLIS: -came.POLIS, ATLAS: -came.ATLAS, USDC: -came.USDC }); this.known = null; this.back = null; this.purse = null; this.peak = 0; this.say(b.kind === "test" ? "Возврат проверен: монета пришла на твой кошелёк" : b.kind === "give" ? "Прислал тебе излишек" : "Монеты вернулись на твой кошелёк"); this.save(); this.log("back-done", { kind: b.kind, came }); this.orca.look(); return; } if (!s && await this.orca.rpc("getBlockHeight", [{ commitment: "confirmed" }]) > b.last + 20) { this.back = null; this.say("Возврат не прошёл, монеты у Тробота на месте. Нажми ещё раз"); return; } if (!s) await this.send(b.tx); }
  coins(p, price) { return (p.POLIS * price[0] + p.ATLAS * price[1] + p.USDC) / Math.sqrt(price[0] * price[1]); }
  /** One look: is there something to do, and may it be done? */
  async tick() {
    if (!this.address || this.busy) return; this.busy = true; this.looked = this.now(); this.looks += 1;
    try {
      if (this.back) { await this.watchBack(); return; }
      const before = this.swaps.list.length; if (this.swaps.open) { if (this.tx && this.swaps.order.state === "sent") await this.send(this.tx); await this.swaps.poll(); if (this.swaps.open) return; } const x = this.swaps.list.length > before ? this.swaps.list.at(-1) : null;
      if (x) { this.tx = null; this.purse = null; this.known = null; this.log(x.state, { from: x.from, to: x.to, gave: x.gave, got: x.got, min: x.min, sol: x.sol, signature: x.signature }); if (x.state === "done") { this.fails = 0; this.late = 0; this.swaps.push = Math.max(0, this.swaps.push - 1); if (x.to !== "SOL") this.last = this.now(); }
        // Not taken in time: the net is crowded, nothing has been spent. It pays a little more for hurry and waits longer each time, but does not stop.
        else if (x.late) { this.late += 1; this.swaps.push = Math.min(HURRY.length - 1, this.swaps.push + 1); this.rest = this.now() + Math.min(1800000, 60000 * 2 ** this.late); this.log("crowded", { late: this.late }); } else { this.fails += 1; if (this.fails >= RULES.fails) this.stop("Три обмена подряд не прошли, остановился сам"); } this.save(); }
      if (!this.on) { if (!this.purse || this.quick > this.now() || this.now() - this.purse.at > 60000) await this.read(); return; }
      if (this.rest > this.now()) { this.say("Сеть перегружена, обмен не взяли, монеты на месте. Попробую ещё в " + new Date(this.rest).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })); return; }
      const price = this.price(); if (!price || this.now() - (this.rate?.()?.at ?? this.orca.at ?? 0) > 1800000) { this.say("Жду свежую цену из сети"); return; } const p = await this.read(); if (p.sol < RULES.floor) { this.say("Кончился SOL на комиссии: пополни Тробота"); return; } if (await this.refuel(p, price)) return;
      const n = this.coins(p, price); if (this.peak && n < this.peak * (1 - RULES.fall)) { this.stop("Монет стало меньше на 15%, остановился сам"); return; } if (n > this.peak) { this.peak = n; this.save(); }
      if (await this.giveHome(p, price)) { this.say("Присылаю тебе излишек"); return; }
      const a = this.cabinet.view(p, price, this.swaps.limits); this.told = a; if (!a.from) { this.say(a.why || "Жду своих условий"); return; } if (this.now() - this.last < RULES.gap) { this.say("Обмен был недавно, выжидаю две минуты"); return; }
      let part = a.amount; for (let i = 0; ; i += 1) try { await this.swaps.prepare({ from: a.from, to: a.to, amount: part }); break; } catch (e) { if (/теряет|не ту цену/.test(e.message) && i < 7 && part > 20) { part /= 2; continue; } this.say("Не меняю: " + e.message); return; } const o = this.swaps.order, solUsd = this.rate?.()?.sol || this.orca.fuel?.price || 0; if (!solUsd || o.sol * solUsd > o.value * RULES.fee) { this.swaps.refuse({ id: o.id }); this.say("Сеть просит за обмен дороже 1%, жду дешевле"); return; } if (!this.on) { this.swaps.refuse({ id: o.id }); return; }
      await this.go(o);
    } catch (e) { this.say("Сеть занята, попробую ещё: " + String(e.message).slice(0, 90)); } finally { this.busy = false; }
  }
  run() { const mine = this.loop = (this.loop || 0) + 1, go = async () => { await this.tick(); if (mine !== this.loop) return; this.clock = setTimeout(go, this.swaps.open || this.back || this.quick > this.now() ? 5000 : this.on ? 45000 : 90000); }; go(); }
  /** The owner has signed the filling: the purse is looked at often for a while. */
  funded(signature) { this.log("fund", { ...this.fund, signature }); this.fund = null; this.quick = this.now() + 180000; this.purse = null; clearTimeout(this.clock); this.run(); }
  view() { if (this.moved) return { address: this.address, home: this.home === this.orca.address, on: false, moved: this.moved, note: GONE, purse: this.purse, worth: null, list: [], returns: [], moves: [], given: this.given, rules: RULES, limits: this.swaps.limits, track: [], count: 0 }; const p = this.purse, price = this.price(), s = this.swaps.view(); return { address: this.address, home: this.home && this.home === this.orca.address, on: this.on, keep: this.keep, since: this.since, note: this.note, told: this.told, purse: p, worth: p && price ? p.POLIS * price[0] + p.ATLAS * price[1] + p.USDC : null, fund: this.fund, fuel: this.fuel(), crowded: this.rest > this.now() ? this.rest : 0, back: !!this.back, proved: this.proved, give: this.give, returns: this.returns.slice(-8).reverse(), price, rules: RULES, moves: (this.moves || []).slice(-60).reverse(), given: this.given, looked: this.looked, looks: this.looks, wait: this.on ? 45 : 90, track: thin(this.track), plan: p && this.address ? this.cabinet.plan?.(p, price, s.limits.one) : null, limits: s.limits, today: s.today, order: s.order, list: s.list, count: this.swaps.list.filter((x) => x.state === "done").length }; }
}
const thin = (l) => { const n = Math.ceil(l.length / 400) || 1; return l.filter((x, i) => i % n === 0 || i === l.length - 1); };
export const isKey = (x) => { try { return decode(x).length === 64; } catch { return false; } };
