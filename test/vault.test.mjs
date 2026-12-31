import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bybit } from "../core/bybit.mjs";
import { Vault } from "../core/vault.mjs";

const KEY = { key: "TESTKEY1234abcd", secret: "TESTSECRET-not-a-real-one-0000" };
const room = (t) => { const d = mkdtempSync(join(tmpdir(), "trobot-")); t.after(() => rmSync(d, { recursive: true, force: true })); return join(d, "vault.json"); };

test("the key is remembered behind the login and is not on the disk in the open", async (t) => {
  const file = room(t), v = new Vault(file); assert.equal(v.made, false);
  await v.create("jah", "long enough 1"); v.keep(Vault.clean(KEY));
  const disk = readFileSync(file, "utf8"); for (const s of [KEY.key, KEY.secret, "long enough"]) assert.ok(!disk.includes(s) && !disk.includes(Buffer.from(s).toString("base64")));
  const again = new Vault(file); assert.deepEqual(again.view(), { made: true, open: false, login: "jah", key: null }); assert.throws(() => again.keep(null), /войди/);
  await again.unlock("jah", "long enough 1"); assert.equal(again.key.secret, KEY.secret); assert.deepEqual(again.view().key, { net: "testnet", tail: "abcd" }); assert.ok(!JSON.stringify(again.view()).includes(KEY.secret));
  again.lock(); assert.equal(again.key, null);
});
test("a wrong password or login opens nothing, and each miss makes the next try later", async (t) => {
  let now = 1e6; const v = new Vault(room(t), () => now); await v.create("jah", "long enough 1"); v.lock();
  await assert.rejects(v.unlock("jah", "wrong"), /не подходит/); await assert.rejects(v.unlock("jah", "long enough 1"), /Подожди/);
  now += 3000; await assert.rejects(v.unlock("other", "long enough 1"), /не подходит/); assert.equal(v.open, false); now += 5000; await v.unlock("jah", "long enough 1"); assert.ok(v.open);
});
test("a changed file does not open; a forgotten password clears the login and the key", async (t) => {
  const file = room(t), v = new Vault(file); await v.create("jah", "long enough 1"); const box = JSON.parse(readFileSync(file, "utf8")); writeFileSync(file, JSON.stringify({ ...box, login: "thief" }));
  await assert.rejects(new Vault(file).unlock("thief", "long enough 1"), /не подходит/); v.forget(); assert.equal(new Vault(file).made, false);
});
test("bad words are refused with a reason", async (t) => { const v = new Vault(room(t)); await assert.rejects(v.create("jah", "short"), /8 знаков/); await assert.rejects(v.create("j", "long enough 1"), /Логин/); assert.throws(() => Vault.clean({ key: "a b", secret: KEY.secret }), /API Key/); });
test("a signed question, and a key that can withdraw is refused", async () => {
  const calls = [], answer = (permissions, readOnly = 0) => async (url, o) => { calls.push([url, o]); return { ok: true, json: async () => ({ retCode: 0, result: /query-api/.test(url) ? { permissions, readOnly } : { list: [{ totalEquity: "12.5", coin: [{ coin: "USDT", walletBalance: "12.5" }, { coin: "BTC", walletBalance: "0" }] }] } }) }; };
  const make = (p, ro) => new Bybit({ ...Vault.clean(KEY), fetch: answer(p, ro), now: () => 1700000000000 });
  assert.deepEqual(await make({ ContractTrade: ["Order", "Position"] }).rights(), { trade: true, until: null }); assert.equal((await make({ ContractTrade: ["Order"] }, 1).rights()).trade, false);
  await assert.rejects(make({ Wallet: ["AccountTransfer", "Withdraw"] }).rights(), /выводить/);
  assert.deepEqual(await make({}).balance(), { equity: 12.5, coins: [{ coin: "USDT", amount: 12.5 }] });
  const [url, o] = calls.at(-1); assert.equal(url, "https://api-testnet.bybit.com/v5/account/wallet-balance?accountType=UNIFIED"); assert.equal(o.method, undefined);
  assert.equal(o.headers["X-BAPI-SIGN"], createHmac("sha256", KEY.secret).update("1700000000000" + KEY.key + "5000" + "accountType=UNIFIED").digest("hex"));
});
test("remembered on this computer: after a restart it opens without the password; the exit and a new login forget it", async (t) => {
  const file = room(t), x = 0x5a, seal = async (b) => Buffer.from(b.map((v) => v ^ x)).toString("base64"), unseal = async (s) => Buffer.from(Buffer.from(s, "base64").map((v) => v ^ x)), v = new Vault(file); await v.create("jah", "long enough 1"); v.keep(Vault.clean(KEY)); assert.equal(v.kept, false);
  await v.remember(seal); const disk = readFileSync(v.note, "utf8"); for (const s of [KEY.key, KEY.secret, "long enough", v.lock1.toString("base64")]) assert.ok(!disk.includes(s));
  const again = new Vault(file); assert.equal(again.open, false); assert.equal(await again.recall(unseal), true); assert.equal(again.key.secret, KEY.secret); again.keep(null); const third = new Vault(file); assert.equal(await third.recall(unseal), true); assert.equal(third.key, null);
  const thief = new Vault(file); await assert.rejects(thief.recall(async () => Buffer.alloc(32))); assert.equal(thief.open, false);
  third.strange(); assert.equal(await new Vault(file).recall(unseal), false, "the exit forgets"); await third.remember(seal); third.forget(); await third.create("jah", "other enough 2"); assert.equal(third.kept, false); assert.equal(await new Vault(file).recall(unseal), false);
});
