import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs"; import { SHARED } from "../tools/guest.mjs";
const text = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8"), names = (s) => [...s.matchAll(/^import \{([^}]*)\}/gm)].flatMap((m) => m[1].split(",").map((x) => x.trim())).filter(Boolean);
test("what the guest's desk takes from the server has all its helpers with it", () => {
  const server = text("server.mjs"), guest = text("site/guest.mjs"), cut = SHARED(server), has = new Set(names(guest)); assert.ok(cut.includes("function state(place)") && cut.includes("async function chart("));
  // The rows of the pools and the wallets stay at home; their names are looked for in the words of the code only.
  for (const n of names(server)) if (new RegExp("(?<![.\\w\"'])" + n + "(?=[.([,;)])").test(cut.replace(/"[^"]*"/g, '""'))) assert.ok(has.has(n) || new RegExp("\\b(const|let|,) ?[^;]*\\b" + n + " = ").test(guest), n + " is not in site/guest.mjs");
});
test("the guest's desk asks for no wallet, no key and no password", () => {
  const guest = text("site/guest.mjs"); assert.doesNotMatch(guest, /vault\.mjs|live\.mjs|robot\.mjs|seal\.mjs|people\.mjs|swap\.mjs/); assert.doesNotMatch(guest, /worlds\.real\s*=/);
  // The real desk is shown on the site too, but every field for a key, a password or an address of home stays off the page.
  const hidden = /<style>([^{]*)\{display:none!important\}/.exec(text("tools/guest.mjs"))[1].split(","); for (const id of ["#door", "#whoForm", "#solForm", "#botMore", "#botGiveBox", "#swapWin"]) assert.ok(hidden.includes(id), id + " must not be seen on the site");
  // And the window of the Trobot gives the site only these addresses and lets it do only these deeds.
  const pult = text("ui/pult.js"), pages = eval(/const PAGES = (.*);/.exec(pult)[1]), deeds = /DEEDS = \{(.*?)\};/.exec(pult)[1];
  for (const p of ["/api/solana", "/api/real", "/api/pair?tf=240", "/api/chart-real?tf=60"]) assert.ok(pages.test(p), p); for (const p of ["/api/vault", "/", "/api/solana?x", "/api/../data", "/api/offline", "http://evil.test/api/real"]) assert.ok(!pages.test(p), p);
  for (const d of ["robot-key", "robot-limits", "robot-give", "address", "password", "enter", "make", "swap-sign"]) assert.ok(!deeds.includes('"' + d + '"'), d); assert.match(pult, /m\.path !== "\/api\/solana"/);
});
test("the cabinet of the guest has names of its own on the page", () => {
  const page = text("ui/index.html"), all = [...(text("site/cabinet.js") + text("tools/guest.mjs")).matchAll(/id="([A-Za-z0-9]+)"/g)].map((m) => m[1]); assert.ok(all.includes("guestDoor"));
  for (const id of all) if (id !== "guest" && id !== "dead") assert.ok(!page.includes(`id="${id}"`), id + " is taken on the desk");
});
test("no name of one script of the desk is taken over by another", () => {
  const files = ["app", "chart", "track", "ledger", "solana", "desk", "trobot", "swap"], own = new Map(), twice = []; for (const f of files) { const s = text(`ui/${f}.js`), shut = /^\(\(\) => \{/m.test(s), names = (shut ? [] : [...s.matchAll(/^(?:async )?function (\w+)|^(?:const|let) (\w+)\b/gm)].map((m) => m[1] || m[2])).concat([...s.matchAll(/^window\.(\w+) = /gm)].map((m) => m[1])); for (const n of new Set(names)) { if (own.has(n)) twice.push(n + ": " + own.get(n) + ", " + f); else own.set(n, f); } }
  assert.deepEqual(twice, []);
});
test("what is hidden with the two ways in is only what belongs to them", () => { assert.match(text("ui/app.js"), /each\("#places \[data-of\]"/); assert.doesNotMatch(text("ui/app.js"), /each\("\[data-of\]"/); });
