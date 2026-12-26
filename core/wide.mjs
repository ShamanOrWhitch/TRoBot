/* The wide way (the owner, 27.12.2026: "one has to learn to work with a wide sideways market; ATLAS and POLIS are the best
   example", "at the very edge more, in the middle less"). Half and half at the usual price of the last 90 days; the dearer
   one of the two becomes, the more of it is given for the other. Counted in tokens. In 2021-2026 one POLIS went between 47
   and 145 ATLAS and came back every time (docs/LAB.md). shapes: how many times the price must go from the usual one to give
   all away, and how much of it is kept for the edge: "edge" is the owner's own layout, little in the middle and most at the
   very edge; gap: a smaller shift is let be, cost: what an exchange over several pools takes. */
export const WIDE = { days: 90, shapes: { edge: [2, 2], even: [1.7, 1] }, gap: 0.1, cost: 0.01, least: 40 };
export const middle = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
export function wanted(price, usual, shape = "edge") { const [edge, steep] = WIDE.shapes[shape] || WIDE.shapes.edge, x = Math.log(price / usual); return 0.5 - Math.sign(x) * 0.5 * Math.min(1, (Math.abs(x) / Math.log(edge)) ** steep); }
/** The usual price out of finished days, or null while there are too few of them. */
export const usualOf = (days) => days?.length >= WIDE.least ? middle(days.slice(-WIDE.days).map((k) => k.c)) : null;
