import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs"; import { SHARED } from "../tools/guest.mjs";
const text = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8"), names = (s) => [...s.matchAll(/^import \{([^}]*)\}/gm)].flatMap((m) => m[1].split(",").map((x) => x.trim())).filter(Boolean);
test("what the guest's desk takes from the server has all its helpers with it", () => {
  const server = text("server.mjs"), guest = text("site/guest.mjs"), cut = SHARED(server), has = new Set(names(guest)); assert.ok(cut.includes("function state(place)") && cut.includes("async function chart("));
  // The rows of the pools and the wallets stay at home; their names are looked for in the words of the code only.
  for (const n of names(server)) if (new RegExp("(?<![.\\w\"'])" + n + "(?=[.([,;)])").test(cut.replace(/"[^"]*"/g, '""'))) assert.ok(has.has(n) || new RegExp("\\b(const|let|,) ?[^;]*\\b" + n + " = ").test(guest), n + " is not in site/guest.mjs");
});
test("the guest's desk asks for no wallet, no key and no password", () => {
  const guest = text("site/guest.mjs"); assert.doesNotMatch(guest, /vault\.mjs|live\.mjs|robot\.mjs|seal\.mjs|people\.mjs|swap\.mjs/); assert.doesNotMatch(guest, /worlds\.real\s*=/);
  assert.match(text("tools/guest.mjs"), /\[data-place=real\],\[data-place=solana\],#door/);
});
test("the cabinet of the guest has names of its own on the page", () => {
  const page = text("ui/index.html"), all = [...(text("site/cabinet.js") + text("tools/guest.mjs")).matchAll(/id="([A-Za-z0-9]+)"/g)].map((m) => m[1]); assert.ok(all.includes("guestDoor"));
  for (const id of all) if (id !== "guest" && id !== "dead") assert.ok(!page.includes(`id="${id}"`), id + " is taken on the desk");
});
