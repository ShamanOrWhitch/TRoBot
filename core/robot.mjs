import { appendFileSync, existsSync } from "node:fs";
import { readSafe, writeSafe } from "./disk.mjs";
import { decode } from "./orca.mjs";
import { STAY, Swaps, TOKENS, cell, spare, whole } from "./swap.mjs";
import { addressOf, closeCell, compile, forPhantom, fresh, moveSol, moveToken, openCell, signed } from "./tx.mjs";
/* The robot (the owner, 27.12.2026: "to confirm every exchange is impossible for a man"). It has a small wallet of its own; the
   owner fills it with one signature and presses START, and it exchanges by itself. The owner's big wallet is out of its reach:
   there is no key of it here. Everything that is checked for the owner is checked for the robot too (swap.mjs), and more:
   only the three known tokens, by their addresses; the fee of the net not above a hundredth of the exchange; three failures, or
   a fall of the number of tokens by a seventh, stop it. Money leaves its wallet for one address only: the owner's. */
export const RULES = { floor: 0.0015, sol: 0.004, keepSol: 0.0025, most: 25, fee: 0.01, gap: 600000, perDay: 12, fails: 3, fall: 0.15 };
const NAMES = ["POLIS", "ATLAS", "USDC"], held = (a) => a ? Buffer.from(a.data[0], "base64").readBigUInt64LE(64) : 0n;
export class Robot {
  constructor({ dir, orca, cabinet, net, seal, unseal, now = Date.now }) {
    const file = dir + "/robot.json"; if (existsSync(file) && !readSafe(file)) throw Error("robot.json не читается: не трогай его, в нём ключ"); const s = readSafe(file) || {};
    Object.assign(this, { file, dir, orca, cabinet, seal, unseal, now, address: s.address || null, home: s.home || null, sealed: s.sealed || null, on: s.on === true && s.keep === true, keep: s.keep !== false, fails: s.fails || 0, peak: s.peak || 0, last: s.last || 0, since: s.since || 0, note: s.note || null, fund: null, back: s.back || null, purse: null, busy: false, told: null });
    this.eye = { get address() { return self.address; }, rpc: (...a) => orca.rpc(...a), ask: (p) => orca.ask(p), look: () => { this.purse = null; } }; const self = this;
    this.swaps = new Swaps({ file: dir + "/robot-swaps.json", orca: this.eye, net, now, floor: RULES.floor });
  }
  save() { const { address, home, sealed, on, keep, fails, peak, last, since, note, back } = this; writeSafe(this.file, JSON.stringify({ address, home, sealed, on, keep, fails, peak, last, since, note, back })); }
  log(event, more = {}) { try { appendFileSync(this.dir + "/robot.jsonl", JSON.stringify({ t: this.now(), event, ...more }) + "\n"); } catch { /* the disk is full: the exchange itself is in the net */ } }
  say(text) { if (this.note !== text) { this.note = text; this.save(); } }
  /** Once in a life: a second key would leave the money of the first one behind. */
  async create() { if (this.address) throw Error("Кошелёк робота уже есть"); if (!this.orca.address) throw Error("Сначала подключи свой кошелёк"); if (this.making) throw Error("Уже делаю"); this.making = true; try { const x = fresh(), sealed = await this.seal(x.seed), back = await this.unseal(sealed); if (addressOf(back) !== x.address) throw Error("Замок ключа не сошёлся"); Object.assign(this, { address: x.address, home: this.orca.address, sealed }); this.save(); this.log("create"); } finally { this.making = false; } }
  async seed() { const s = await this.unseal(this.sealed); if (addressOf(s) !== this.address) throw Error("Ключ не от этого кошелька"); return s; }
  async copyKey(sure) { if (!this.address) throw Error("Кошелька ещё нет"); if (sure !== true) throw Error("Нужно подтверждение"); this.log("key-copied"); return forPhantom(await this.seed()); }
  async read() { const l = (await this.orca.rpc("getMultipleAccounts", [[this.address, ...NAMES.map((n) => cell(this.address, n))], { encoding: "base64" }])).value; this.purse = { sol: (l[0]?.lamports || 0) / 1e9, cells: l.slice(1).map(Boolean), ...Object.fromEntries(NAMES.map((n, i) => [n, Number(held(l[i + 1])) / 10 ** TOKENS[n].dec])), at: this.now() }; return this.purse; }
  price() { return this.orca.list?.find((x) => x.names[0] === "POLIS" && x.names[1] === "ATLAS")?.usd || null; }
  async hash() { return (await this.orca.rpc("getLatestBlockhash", [{ commitment: "confirmed" }])).value; }
  /** The filling: made here, signed by the owner in Phantom, rehearsed before. */
  async prepareFund({ polis = 0, atlas = 0, sol = RULES.sol }) {
    if (!this.address) throw Error("Сначала создай кошелёк робота"); if (this.orca.address !== this.home) throw Error("Этот робот привязан к другому твоему кошельку"); if (![polis, atlas, sol].every((x) => Number.isFinite(x) && x >= 0) || !(polis + atlas + sol > 0)) throw Error("Впиши, сколько дать роботу"); polis = Math.floor(polis); atlas = Math.floor(atlas); if (sol > 0.1) throw Error("SOL роботу нужно совсем мало, до 0,1");
    const p = this.price(); if (!p) throw Error("Жду цену из сети"); await this.read(); const value = (polis + this.purse.POLIS) * p[0] + (atlas + this.purse.ATLAS) * p[1] + this.purse.USDC; if (value > RULES.most) throw Error("Для начала не больше $" + RULES.most + " у робота"); const units = { POLIS: polis * 1e8, ATLAS: atlas * 1e8 }, me = this.home, mine = (await this.orca.rpc("getMultipleAccounts", [["POLIS", "ATLAS"].map((n) => cell(me, n)), { encoding: "base64" }])).value.map((x) => Number(held(x)) / 1e8); [["POLIS", polis], ["ATLAS", atlas]].forEach(([n, x], i) => { if (x > spare(n, mine[i])) throw Error(`У тебя должно остаться ${STAY[n]} ${n}. Можно дать до ${spare(n, mine[i])}`); });
    const list = [...NAMES.filter((n, i) => !this.purse.cells[i]).map((n) => openCell(me, this.address, n)), ...["POLIS", "ATLAS"].filter((n) => units[n] > 0).map((n) => moveToken(me, this.address, n, units[n])), ...(sol > 0 ? [moveSol(me, this.address, Math.round(sol * 1e9))] : [])], h = await this.hash(), bytes = compile(me, list, h.blockhash);
    const sim = (await this.orca.rpc("simulateTransaction", [bytes.toString("base64"), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: "base64", addresses: [me] } }])).value; if (sim.err) throw Error("Репетиция не прошла: хватает ли монет и SOL на твоём кошельке?"); const left = (sim.accounts?.[0]?.lamports || 0) / 1e9; if (left < 0.003) throw Error("На твоём кошельке осталось бы слишком мало SOL");
    this.fund = { t: this.now(), polis, atlas, sol, value: polis * p[0] + atlas * p[1], left, cells: list.length }; return bytes.toString("base64");
  }
  start({ keep = true } = {}) { if (!this.address) throw Error("Сначала создай кошелёк робота"); if (!this.cabinet.config) throw Error("Сначала перенеси настройки с учебного"); if (this.back) throw Error("Сейчас возвращаю монеты"); Object.assign(this, { on: true, keep: keep === true, fails: 0, peak: 0, since: this.now(), note: null }); this.save(); this.log("start", { config: this.cabinet.config }); }
  stop(why = "Остановлен тобой") { if (this.on) this.log("stop", { why }); this.on = false; this.note = why; this.save(); }
  /** Home go whole numbers, and a little stays, so that the cells live. close: all to the last crumb, with the deposits of the
      cells and the SOL. Only to the owner's address, written down at the creation. */
  async bringBack({ close = false } = {}) {
    if (!this.address) throw Error("Кошелька ещё нет"); if (this.swaps.open) throw Error("Сначала закончится начатый обмен"); if (this.back) throw Error("Уже возвращаю"); if (this.busy) throw Error("Робот занят, нажми через минуту"); this.stop("Возвращаю всё на твой кошелёк"); this.busy = true;
    try { const p = await this.read(), names = NAMES.filter((n, i) => p.cells[i]); if (!names.length && p.sol < 0.00001) throw Error("У робота пусто"); const l = (await this.orca.rpc("getMultipleAccounts", [names.length ? names.map((n) => cell(this.address, n)) : [this.address], { encoding: "base64" }])).value, h = await this.hash(), lamports = Math.round(p.sol * 1e9) - 5000; if (lamports < 0) throw Error("У робота нет SOL даже на возврат: пришли ему 0,002 SOL");
      const rent = await this.orca.rpc("getMinimumBalanceForRentExemption", [165]), homes = (await this.orca.rpc("getMultipleAccounts", [NAMES.map((n) => cell(this.home, n)), { encoding: "base64" }])).value, open = names.filter((n, i) => held(l[i]) > 0n && !homes[NAMES.indexOf(n)]); if (open.length && lamports < open.length * rent) throw Error("Не хватает SOL открыть ячейку на твоём кошельке");
      if (!close) { const go = names.map((n, i) => { const x = spare(n, Number(held(l[i])) / 10 ** TOKENS[n].dec); return [n, whole(n) ? BigInt(x) * BigInt(10 ** TOKENS[n].dec) : held(l[i])]; }).filter(([n, u]) => u > 0n); const extra = lamports - open.length * rent - RULES.keepSol * 1e9, part = [...go.flatMap(([n, u]) => [...(open.includes(n) ? [openCell(this.address, this.home, n)] : []), moveToken(this.address, this.home, n, u)]), ...(extra > 500000 ? [moveSol(this.address, this.home, Math.round(extra))] : [])]; if (!part.length) throw Error("У робота остался только неприкосновенный запас"); await this.away(part, h); return; }
      const list = names.flatMap((n, i) => [...(open.includes(n) ? [openCell(this.address, this.home, n)] : []), ...(held(l[i]) > 0n ? [moveToken(this.address, this.home, n, held(l[i]))] : []), closeCell(this.address, this.home, n)]), rest = lamports - open.length * rent; if (rest > 0) list.push(moveSol(this.address, this.home, rest));
      await this.away(list, h); } finally { this.busy = false; }
  }
  async away(list, h) {
    const x = signed(compile(this.address, list, h.blockhash), await this.seed()); this.back = { signature: x.signature, tx: x.bytes.toString("base64"), last: h.lastValidBlockHeight, t: this.now() }; this.save(); this.log("back", { signature: x.signature }); await this.send(this.back.tx);
  }
  /** The same signed record may be sent many times: the net takes it once. */
  async send(tx) { try { await this.orca.rpc("sendTransaction", [tx, { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 3 }]); } catch { /* the answer is asked from the net, not from here */ } }
  async watchBack() { const b = this.back, s = (await this.orca.rpc("getSignatureStatuses", [[b.signature], { searchTransactionHistory: true }])).value[0]; if (s?.err) { this.back = null; this.say("Возврат не прошёл, монеты у робота на месте. Нажми ещё раз"); return; } if (["confirmed", "finalized"].includes(s?.confirmationStatus)) { this.back = null; this.purse = null; this.say("Монеты вернулись на твой кошелёк"); this.log("back-done"); this.orca.look(); return; } if (!s && await this.orca.rpc("getBlockHeight", [{ commitment: "confirmed" }]) > b.last + 20) { this.back = null; this.say("Возврат не прошёл, монеты у робота на месте. Нажми ещё раз"); return; } if (!s) await this.send(b.tx); }
  coins(p, price) { return (p.POLIS * price[0] + p.ATLAS * price[1] + p.USDC) / Math.sqrt(price[0] * price[1]); }
  /** One look: is there something to do, and may it be done? */
  async tick() {
    if (!this.address || this.busy) return; this.busy = true;
    try {
      if (this.back) { await this.watchBack(); return; }
      const before = this.swaps.list.length; if (this.swaps.open) { if (this.tx && this.swaps.order.state === "sent") await this.send(this.tx); await this.swaps.poll(); if (this.swaps.open) return; } const x = this.swaps.list.length > before ? this.swaps.list.at(-1) : null;
      if (x) { this.tx = null; this.purse = null; this.log(x.state, { from: x.from, to: x.to, gave: x.gave, got: x.got, min: x.min, sol: x.sol, signature: x.signature }); if (x.state === "done") { this.fails = 0; this.last = this.now(); } else { this.fails += 1; if (this.fails >= RULES.fails) this.stop("Три обмена подряд не прошли, остановился сам"); } this.save(); }
      if (!this.on) { if (!this.purse || this.quick > this.now() || this.now() - this.purse.at > 60000) await this.read(); return; }
      const price = this.price(); if (!price || this.now() - (this.orca.at || 0) > 1800000) { this.say("Жду свежую цену из сети"); return; } const p = await this.read(); if (p.sol < RULES.floor) { this.say("Кончается SOL на комиссии: пополни робота"); return; }
      const n = this.coins(p, price); if (this.peak && n < this.peak * (1 - RULES.fall)) { this.stop("Монет стало меньше на 15%, остановился сам"); return; } if (n > this.peak) { this.peak = n; this.save(); }
      const a = this.cabinet.view(p, price, this.swaps.limits); this.told = a; if (!a.from) { this.say(a.why || "Жду своих условий"); return; } if (this.now() - this.last < RULES.gap) { this.say("Обмен был недавно, выжидаю десять минут"); return; } if (this.swaps.list.filter((y) => this.now() - y.t < 864e5).length >= RULES.perDay) { this.say("Двенадцать обменов за сутки, на сегодня хватит"); return; }
      try { await this.swaps.prepare({ from: a.from, to: a.to, amount: a.amount }); } catch (e) { this.say("Не меняю: " + e.message); return; } const o = this.swaps.order, solUsd = this.orca.fuel?.price || 0; if (!solUsd || o.sol * solUsd > o.value * RULES.fee) { this.swaps.refuse({ id: o.id }); this.say("Сеть просит за обмен дороже 1%, жду дешевле"); return; } if (!this.on) { this.swaps.refuse({ id: o.id }); return; }
      // Written down before it is sent: whatever happens to the light, the net is asked by this very number.
      const s = signed(Buffer.from(this.swaps.sign({ id: o.id, account: this.address }), "base64"), await this.seed()); this.swaps.sent({ id: o.id, signature: s.signature }); this.tx = s.bytes.toString("base64"); this.log("send", { from: o.from, to: o.to, give: o.give, min: o.min, loss: o.loss, route: o.route, signature: s.signature }); this.say(`Меняю ${o.from} на ${o.to}`); await this.send(this.tx);
    } catch (e) { this.say("Сеть занята, попробую ещё: " + String(e.message).slice(0, 90)); } finally { this.busy = false; }
  }
  run() { const mine = this.loop = (this.loop || 0) + 1, go = async () => { await this.tick(); if (mine !== this.loop) return; this.clock = setTimeout(go, this.swaps.open || this.back || this.quick > this.now() ? 5000 : this.on ? 45000 : 90000); }; go(); }
  /** The owner has signed the filling: the purse is looked at often for a while. */
  funded(signature) { this.log("fund", { ...this.fund, signature }); this.fund = null; this.quick = this.now() + 180000; this.purse = null; clearTimeout(this.clock); this.run(); }
  view() { const p = this.purse, price = this.price(), s = this.swaps.view(); return { address: this.address, home: this.home && this.home === this.orca.address, on: this.on, keep: this.keep, since: this.since, note: this.note, told: this.told, purse: p, worth: p && price ? p.POLIS * price[0] + p.ATLAS * price[1] + p.USDC : null, fund: this.fund, back: !!this.back, rules: RULES, limits: s.limits, today: s.today, order: s.order, list: s.list, count: this.swaps.list.filter((x) => x.state === "done").length }; }
}
export const isKey = (x) => { try { return decode(x).length === 64; } catch { return false; } };
