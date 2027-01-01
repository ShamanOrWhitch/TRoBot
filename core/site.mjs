import { createHash, randomBytes } from "node:crypto";
import { readSafe, writeSafe } from "./disk.mjs";
/* The page of the site speaks to this Trobot by itself (the owner, 30.12.2026: "a window comes up that shuts everything from me, I close it, and two
   seconds later the robot is gone"). Once the owner has let the site in and signed in, the window gives it a pass and closes. The pass is not the login:
   with it only these addresses are read and only these deeds are done; no key of a wallet or an exchange, no limits, no address of home. */
export const SITES = ["https://walkingyog.com"];
export const PAGES = /^\/api\/(solana|real|pair\?(tf=(240|1440)|hours)|(chart|flow)-real(\?tf=\d{1,6})?)$/;
/* The exchange at the server is led from the site (the owner, 31.12.2026: "everything must move to the server and open there, only there"); the one on his computer is not. */
export const TRADE = { look: [], set: ["patch", "sure"], flat: [], out: ["side", "key", "now"], draft: ["patch"], lever: ["side", "all"], enter: ["side", "part", "sure", "kind", "price"], unenter: ["key"] };
const WAY = ["mode", "step", "shape", "least", "mid", "canal", "bars", "bold", "extra", "sight", "leap", "double", "fade"];
export const DEEDS = { look: [], "robot-start": [], "robot-stop": [], "robot-try": [], "robot-back": [], "robot-out": ["sums"], "robot-fund": ["sums"], "robot-funded": ["signature"], "robot-fuel": [], "robot-fuel-set": ["auto", "want"], "cabinet-way": WAY, "cabinet-try": WAY, "cabinet-best": [] };
/** What the site asks, stripped to what it may. */
export function asked(o, trade = false) {
  if (!o || typeof o.path !== "string" || !PAGES.test(o.path)) throw Error("Этого сайту знать не положено"); if (o.body === undefined) return { path: o.path };
  const b = o.body; if (trade && o.path === "/api/real" && b && typeof b === "object" && Object.hasOwn(TRADE, b.do)) return { path: o.path, body: Object.fromEntries([["do", b.do], ...TRADE[b.do].filter((k) => b[k] !== undefined).map((k) => [k, b[k]])]) }; if (o.path !== "/api/solana" || !b || typeof b !== "object" || !Object.hasOwn(DEEDS, b.do)) throw Error("Это делается только в самом Троботе на компьютере");
  return { path: o.path, body: Object.fromEntries([["do", b.do], ...DEEDS[b.do].filter((k) => b[k] !== undefined).map((k) => [k, b[k]])]) };
}
const mark = (t) => createHash("sha256").update(String(t)).digest("base64"), DAY = 864e5;
export class Passes {
  constructor({ file, now = Date.now }) { Object.assign(this, { file, now, list: (readSafe(file)?.list || []).filter((x) => x.until > now()) }); }
  save() { writeSafe(this.file, JSON.stringify({ list: this.list.slice(-20) })); }
  give(id, site) { if (!SITES.includes(site)) throw Error("Этому сайту пропуск не даю"); const t = randomBytes(24).toString("base64url"); this.list = [...this.list.filter((x) => x.until > this.now()), { mark: mark(t), id, site, until: this.now() + 180 * DAY }].slice(-20); this.save(); return t; }
  who(t, site) { if (!t || typeof t !== "string") return null; const m = mark(t); return this.list.find((x) => x.mark === m && x.site === site && x.until > this.now())?.id || null; }
  drop(id) { this.list = this.list.filter((x) => x.id !== id); this.save(); }
}
