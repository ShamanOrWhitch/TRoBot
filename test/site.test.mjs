import test from "node:test"; import assert from "node:assert/strict"; import { mkdtempSync, readFileSync } from "node:fs"; import { join } from "node:path"; import { tmpdir } from "node:os"; import { DEEDS, PAGES, Passes, SITES, asked } from "../core/site.mjs";
test("a pass of the site: for one person and one site, kept as a mark only, dropped with the password", () => {
  let now = 1e12; const file = join(mkdtempSync(join(tmpdir(), "pass-")), "passes.json"), p = new Passes({ file, now: () => now }), t = p.give("me", SITES[0]);
  assert.equal(p.who(t, SITES[0]), "me"); assert.equal(p.who(t, "https://evil.test"), null); assert.equal(p.who("", SITES[0]), null); assert.equal(p.who(t + "x", SITES[0]), null); assert.throws(() => p.give("me", "https://evil.test")); assert.ok(!readFileSync(file, "utf8").includes(t), "the pass itself is not on the disk");
  assert.equal(new Passes({ file, now: () => now }).who(t, SITES[0]), "me"); now += 181 * 864e5; assert.equal(p.who(t, SITES[0]), null); now -= 181 * 864e5; p.drop("me"); assert.equal(p.who(t, SITES[0]), null);
});
test("what the site may ask is a short list, the same in the window and without it", () => {
  assert.deepEqual(asked({ path: "/api/solana" }), { path: "/api/solana" }); assert.deepEqual(asked({ path: "/api/solana", body: { do: "robot-out", sums: { POLIS: 1 }, address: "thief" } }).body, { do: "robot-out", sums: { POLIS: 1 } });
  for (const d of ["robot-key", "robot-limits", "robot-give", "address", "forget", "password", "make", "enter", "swap-sign", "start", "__proto__", "constructor"]) assert.throws(() => asked({ path: "/api/solana", body: { do: d } }), undefined, d);
  for (const path of ["/api/vault", "/", "/api/online", "/api/solana?x", "/site", undefined]) assert.throws(() => asked({ path })); assert.throws(() => asked({ path: "/api/real", body: { do: "look" } })); assert.throws(() => asked(null));
  const pult = readFileSync(new URL("../ui/pult.js", import.meta.url), "utf8"), same = Function("return " + /DEEDS = (\{.*?\});/.exec(pult)[1])(); assert.deepEqual(same, DEEDS); assert.equal(/const PAGES = (.*);/.exec(pult)[1], String(PAGES));
});
