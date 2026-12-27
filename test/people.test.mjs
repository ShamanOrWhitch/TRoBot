import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { People } from "../core/people.mjs";
import { Room } from "../core/room.mjs";
const place = () => mkdtempSync(join(tmpdir(), "people-")), plain = (made = []) => (d) => { const r = { d, runs: 0, run() { this.runs += 1; } }; made.push(r); return r; };
test("the first login takes what is there, the next ones get rooms of their own; an empty password is a password", async () => {
  const dir = place(); try {
    let now = 1e12; const made = [], p = new People({ dir, room: plain(made), now: () => now }); assert.equal(p.door().first, true); assert.equal(made[0].d, dir, "what is nobody's works too"); const a = await p.make("Джа", "", true), A = p.who(a); assert.equal(A.room, made[0], "nothing of the first one is begun anew"); await assert.rejects(p.make("джа", "x"), /уже есть/); const b = await p.make("Вторая", "пароль 1"), B = p.who(b); assert.notEqual(B.room, A.room); assert.ok(B.room.d.startsWith(join(dir, "people"))); assert.equal(B.room.runs, 1); assert.equal(p.who("чужое"), null); assert.equal(p.who(undefined), null);
    await assert.rejects(p.enter("Вторая", ""), /не подходит/); await assert.rejects(p.enter("Вторая", "пароль 1"), /Подожди/); now += 3000; assert.equal(p.who(await p.enter("вторая", "пароль 1")).name, "Вторая"); assert.equal(p.who(await p.enter("Джа", "")).name, "Джа"); const file = readFileSync(join(dir, "people.json"), "utf8"); assert.ok(!file.includes("пароль 1") && !file.includes(a) && !file.includes(b));
    const q = new People({ dir, room: plain(), now: () => now }); assert.equal(q.who(a).name, "Джа", "remembered after the light went out"); assert.equal(q.rooms.size, 2); assert.equal(q.who(a).room.d, dir); q.leave(a); assert.equal(q.who(a), null); now += 864e5; assert.equal(q.who(b), null, "a tab is remembered for half a day"); const id = q.list[0].id; await assert.rejects(q.password(id, "нет", "1"), /Старый/); await q.password(id, "", "1"); await assert.rejects(q.enter("Джа", ""), /не подходит/);
    writeFileSync(join(dir, "people.json"), "{half"); rmSync(join(dir, "people.json.bak"), { force: true }); assert.throws(() => new People({ dir, room: plain() }), /не читается/, "a broken file is not taken for an empty one");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("the room of one does not know of the other, and takes only the commands it has", async () => {
  const dir = place(), common = { candles: () => [], rate: () => null, play: () => ({ mode: "limit", shape: "edge", step: 0.05, sense: 0.7, away: 1 }) }, box = async (b) => Buffer.from(b).toString("hex"), open = async (s) => Buffer.from(s, "hex"); try {
    const p = new People({ dir, room: (d) => { const r = new Room({ dir: d, common, seal: box, unseal: open }); r.run = () => {}; return r; } }), A = p.who(await p.make("a", "")).room, B = p.who(await p.make("b", "")).room; A.orca.address = "11111111111111111111111111111112"; await A.robot.create(); assert.ok(A.robot.address); assert.equal(B.robot.address, null); assert.ok(existsSync(join(dir, "robot.json"))); await A.command({ do: "cabinet-copy" }); assert.equal(A.cabinet.config.mode, "limit"); assert.equal(B.cabinet.config, null); await assert.rejects(B.command({ do: "robot-key", sure: true }), /ещё нет/); await assert.rejects(A.command({ do: "robot-key" }), /подтверждение/); await assert.rejects(A.command({ do: "all" }), /Неизвестная/); const v = JSON.stringify(A.view()); assert.ok(!v.includes(A.robot.sealed));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
