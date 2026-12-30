import { prices, MINTS } from "./pair.mjs";
/* The SOL of the robot (the owner, 30.12.2026: "it must learn to exchange into SOL for the fees, at a good time, while there is still enough for that exchange
   itself; the user should think of it least of all", and "half a SOL is the most, do not fleece the user: I have not even 0.02").
   DEAD: below it the exchange into SOL is impossible: 0.00089 must always lie in a wallet, 0.00204 is locked for a moment while SOL is unwrapped, and the
   fee. One exchange costs about 0.000005, so a tiny store is enough for hundreds of them. */
export const SOL = "So11111111111111111111111111111111111111112", DEAD = 0.0031, KEEP = { least: 0.005, most: 0.5, first: 0.006 }, BOUNCE = 0.05, PURSE = 0.1;
/** How much is held: low - exchanged at once; want - filled up to it, and not before a good moment. fee: what the net has taken for the last ones; a busy net asks for more. */
export function store({ want = KEEP.first, fee = 0.000006, worth = 0, sol = 0 }) {
  const low = Math.max(0.0036, DEAD + fee * 20), top = Math.min(KEEP.most, Math.max(want, low + fee * 100)), cap = sol > 0 ? worth * PURSE / sol : 0; return { low, want: Math.max(low, Math.min(top, Math.max(low + 0.0004, cap))) };
}
/** The state of the store: full, soon (waits for a good moment), low (now), dead (only the owner can help). */
export const stateOf = (have, s) => have < DEAD ? "dead" : have < s.low ? "low" : have < s.low + (s.want - s.low) * 0.6 ? "soon" : "full";
/** list: prices of a token in SOL, one in four hours. Good: a little above the bottom of three days. Measured on five years: waiting for more is worse than not waiting (docs/LAB.md). */
export function moment(list, now) { const w = (list || []).slice(-18); if (w.length < 12 || !(now > 0)) return null; const up = now / Math.min(...w, now) - 1; return { up, good: up >= BOUNCE }; }
/** Fourteen days of POLIS and ATLAS counted in SOL. */
export async function chart(now = Date.now(), net) { const from = now - 14 * 864e5, [s, p, a] = await Promise.all([SOL, MINTS.POLIS, MINTS.ATLAS].map((m) => prices(m, from, now, net))), of = (x) => [...x].filter(([k]) => s.get(k) > 0).sort((u, v) => u[0] - v[0]).map(([k, y]) => y / s.get(k)); return { POLIS: of(p), ATLAS: of(a), at: now }; }
