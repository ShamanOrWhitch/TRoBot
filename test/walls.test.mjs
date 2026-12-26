import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// The page's own file, without a page.
const watch = runInNewContext(readFileSync(new URL("../ui/chart.js", import.meta.url), "utf8") + "\nwatchWalls;", { localStorage: { getItem: () => null }, addEventListener: () => {} });
const book = (a, q) => Array.from({ length: 20 }, (_, i) => i < 10 ? { k: a + i, ask: true, q: a + i === 12 ? q : 100 } : { k: a - 1 - (i - 10), ask: false, q: 100 });
const look = (old, now, q, more = {}) => watch(old, { key: "X1", now, usual: 100, best: { a: 11, b: 10 }, trades: [], rows: book(11, q), ...more });
const stood = (more) => look(look(null, 0, 900, more), 2000, 900, more), kind = (w, k = 12) => w.news.get(k)?.kind;

test("a big order that stood before the first look is not news; a new one is, when it has stood two seconds", () => {
  assert.equal(kind(stood()), undefined);
  let w = look(null, 0, 100); w = look(w, 250, 900); assert.equal(kind(w), undefined); w = look(w, 2250, 900); assert.equal(kind(w), "fresh");
  w = look(w, 6000, 900); assert.equal(kind(w), "fresh"); w = look(w, 6400, 900); assert.equal(kind(w), undefined);
});
test("one that flashed for a second is not news at all", () => {
  let w = look(null, 0, 100); w = look(w, 250, 900); w = look(w, 1250, 50); assert.equal(w.news.size, 0);
});
test("taken away without trades, or eaten by them", () => {
  assert.equal(kind(look(stood(), 2250, 50)), "gone");
  const first = { t: 5, k: 12, up: true, v: 250 }; let w = look(stood(), 2250, 600, { trades: [first] }); assert.equal(kind(w), undefined);
  assert.equal(kind(look(w, 2500, 50, { trades: [first] })), "gone", "the same trade is counted once");
  w = look(stood(), 2250, 600, { trades: [first] }); assert.equal(kind(look(w, 2500, 50, { trades: [first, { t: 6, k: 12, up: true, v: 200 }] })), "eaten");
});
test("trades older than the first look and trades of the other side do not eat", () => {
  const was = [{ t: 5, k: 12, up: true, v: 900 }], w = stood({ trades: was });
  assert.equal(kind(look(w, 2250, 0, { trades: [...was, { t: 6, k: 12, up: false, v: 900 }] })), "gone");
});
test("the price has gone through it: the row is on the other side now", () => {
  assert.equal(kind(look(stood(), 2250, 0, { best: { a: 13, b: 12 }, rows: book(13, 0), trades: [{ t: 7, k: 12, up: true, v: 900 }] })), "eaten");
});
test("no blinking at the edge, and no news from another coin, another step or after a pause", () => {
  let w = stood(); for (const [i, q] of [480, 520, 460, 510].entries()) { w = look(w, 2250 + 250 * i, q); assert.equal(w.news.size, 0); }
  assert.equal(look(stood(), 2250, 0, { key: "Y1" }).news.size, 0); assert.equal(look(stood(), 9000, 0).news.size, 0);
});
test("a row that has only left the sight is not news", () => {
  assert.equal(look(stood(), 2250, 0, { best: { a: 2, b: 1 }, rows: book(2, 100).filter((r) => r.k !== 12) }).news.size, 0);
});
test("among nearly empty rows five times the usual one is not yet big", () => {
  const rows = (q) => book(11, q).map((r) => r.k === 12 ? r : { ...r, q: r.k % 2 ? 1 : 400 }); let w = look(null, 0, 0, { usual: 1, rows: rows(0) }); w = look(w, 250, 0, { usual: 1, rows: rows(300) }); assert.equal(look(w, 2500, 0, { usual: 1, rows: rows(300) }).news.size, 0);
});
