// The last way home. When the bot itself does not open any more, this alone sends all the money of a Trobot to the owner's
// address that was written down at its creation, and to no other. Double-click ВЕРНУТЬ-МОНЕТЫ.cmd, or: node tools/home.mjs
import { existsSync, readdirSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OrcaWatch } from "../core/orca.mjs";
import { Robot } from "../core/robot.mjs";
import { seal, unseal } from "../core/seal.mjs";
import { readSafe } from "../core/disk.mjs";
const dir = process.env.TROBOT_DATA || join(dirname(fileURLToPath(import.meta.url)), "..", "data"), port = Number(process.env.TROBOT_PORT) || 8377, look = process.argv.includes("--look");
if (!look && await fetch("http://127.0.0.1:" + port + "/").then(() => true, () => false)) { console.log("Бот сейчас работает. Возвращай монеты кнопкой в КАБИНЕТЕ. Если кнопка не помогает, закрой бота и запусти это ещё раз."); process.exit(1); }
const people = join(dir, "people"), names = readSafe(join(dir, "people.json"))?.list || [], places = [dir, ...(existsSync(people) ? readdirSync(people).map((x) => join(people, x)) : [])].filter((d) => existsSync(join(d, "robot.json")));
if (!places.length) { console.log("Троботов здесь нет."); process.exit(0); }
const talk = createInterface({ input: process.stdin, output: process.stdout }), short = (a) => a.slice(0, 4) + "…" + a.slice(-4);
for (const d of places) {
  const orca = new OrcaWatch({ file: join(d, "home-net.json") }), bot = new Robot({ dir: d, orca, cabinet: { config: null, view: () => ({}) }, seal, unseal }); if (!bot.address) continue; const who = names.find((x) => (x.home === "" ? dir : join(people, x.home)) === d)?.name || "без входа", p = await bot.read();
  console.log(`\nТробот (${who}), кошелёк ${short(bot.address)}: ${p.POLIS} POLIS, ${p.ATLAS} ATLAS, ${p.USDC} USDC, ${p.sol} SOL. Дом: ${short(bot.home)}`); await bot.seed(); console.log("Ключ открывается."); if (bot.moved) console.log("Этот Тробот работает на сервере. Обычно монеты возвращают кнопкой на сайте; отсюда они уйдут домой, даже если сервера больше нет."); if (look) continue; bot.lastWay = true; if (!p.sol && !p.POLIS && !p.ATLAS && !p.USDC) { console.log("Пусто."); continue; }
  if ((await talk.question("Отправить всё домой? Напиши ДА: ")).trim().toUpperCase() !== "ДА") continue; await bot.bringBack({ close: true }); console.log("Отправлено, жду сеть…"); while (bot.back) { await new Promise((ok) => setTimeout(ok, 4000)); await bot.tick(); } console.log(bot.note);
}
talk.close();
