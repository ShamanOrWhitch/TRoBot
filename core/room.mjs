import { join } from "node:path";
import { Cabinet } from "./cabinet.mjs";
import { OrcaWatch } from "./orca.mjs";
import { Robot } from "./robot.mjs";
import { STAY, Swaps, TOKENS } from "./swap.mjs";
/* The room of one person: the wallet looked at, the exchanges signed by hand, the settings and the Trobot. Nothing of one room
   is seen from another. common: what all share: candles, the price of now, the settings of the play account. */
export class Room {
  constructor({ dir, common, seal, unseal, born, before }) {
    this.common = common; this.orca = new OrcaWatch({ file: join(dir, "solana.json"), journal: join(dir, "solana.jsonl") }); this.swaps = new Swaps({ file: join(dir, "swaps.json"), orca: this.orca }); this.cabinet = new Cabinet({ file: join(dir, "cabinet.json"), candles: common.candles });
    try { this.robot = new Robot({ dir, orca: this.orca, cabinet: this.cabinet, seal, unseal, rate: common.rate, solar: common.solar, born, before }); } catch (e) { console.error(e.message); this.robot = { broken: e.message, view: () => ({ broken: e.message }), run() {} }; }
  }
  run() { if (this.going) return; this.going = true; this.orca.run(); this.robot.run(); this.clock = setInterval(() => this.swaps.poll(), 4000); }
  get purse() { return Object.fromEntries(Object.entries(TOKENS).map(([n, t]) => [n, this.orca.purse?.[t.mint] || 0])); }
  view() { const purse = this.purse; return { ...this.orca.view(), boot: this.common.boot, robot: this.robot.view(), stay: STAY, swap: this.swaps.view(), cabinet: this.orca.address ? this.cabinet.view(purse, this.common.rate()?.usd, this.swaps.limits) : null, purse }; }
  /** Returns what the page has to be given beside the view: a record to sign, or the spare key. */
  async command(o) {
    const { do: what, id } = o, { orca, swaps, cabinet, robot } = this; if (swaps.open && (what === "address" || what === "forget")) throw Error("Сначала закончится начатый обмен"); if (what.startsWith("robot-") && robot.broken) throw Error(robot.broken);
    switch (what) {
      case "address": orca.set(o.address); break; case "look": orca.look(); break; case "forget": orca.forget(); break;
      case "robot-create": await robot.create(); robot.quick = Date.now() + 60000; robot.run(); break; case "robot-fund": return { tx: await robot.prepareFund(o.sums || {}) }; case "robot-funded": robot.funded(o.signature); for (const t of [6000, 16000, 40000]) setTimeout(() => orca.look(), t).unref?.(); break;   // what is left with the owner is told at once, not in ten minutes
      case "robot-start": if (!cabinet.config) cabinet.copy(this.common.play()); robot.start({ keep: o.keep }); robot.quick = Date.now() + 60000; robot.tick(); break; case "robot-stop": robot.stop(); break;
      case "robot-try": await robot.tryBack(); robot.quick = Date.now() + 120000; robot.run(); break; case "robot-out": await robot.bringOut(o.sums || {}); robot.quick = Date.now() + 120000; robot.run(); break; case "robot-give": robot.setGive(o.give); break; case "robot-fuel": await robot.refuelNow(); robot.quick = Date.now() + 120000; robot.run(); break; case "robot-fuel-set": robot.setFuel({ auto: o.auto, want: o.want }); break; case "robot-back": await robot.bringBack({ close: o.close === true }); robot.quick = Date.now() + 120000; robot.run(); break;
      case "robot-limits": robot.swaps.setLimits(o.limits); break; case "robot-key": return { key: await robot.copyKey(o.sure), only: true };
      case "cabinet-copy": cabinet.copy(this.common.play()); break; case "cabinet-way": cabinet.way(o); break; case "cabinet-best": return { best: cabinet.best((robot.address && robot.view().purse) || this.purse, this.common.rate()?.usd) }; case "cabinet-try": { const bot = robot.address && robot.view().purse; return { trial: cabinet.trial(o, bot || this.purse, this.common.rate()?.usd, 1e9) }; } case "cabinet-set": cabinet.set({ cash: o.cash }); break;
      case "swap-show": await swaps.prepare({ from: o.from, to: o.to, amount: o.amount }); break; case "swap-sign": return { tx: swaps.sign({ id, account: o.account }) }; case "swap-sent": swaps.sent({ id, signature: o.signature }); swaps.poll(); break; case "swap-no": swaps.refuse({ id, sure: o.sure }); break; case "swap-limits": swaps.setLimits(o.limits); break;
      default: throw Error("Неизвестная команда");
    }
    return {};
  }
}
