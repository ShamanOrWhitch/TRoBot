"use strict";
/* The bridge between the Safe on the site and the Trobot of this computer (the owner, 27.12.2026: "and it is governed right from
   there"). The site opened this window and speaks to it by messages; the server itself stays shut for every foreign page. Only
   the sites named here, only after the owner has pressed "let in" in this very window, only the deeds of the list: the spare
   key, the address of home, the limits and the exchanges by hand are not among them. */
(() => {
const SITES = ["https://walkingyog.com", "https://bcm4staratlas.onrender.com"], DEEDS = { look: [], "robot-start": [], "robot-stop": [], "robot-try": [], "robot-back": [], "robot-out": ["sums"], "robot-fund": ["sums"], "robot-funded": ["signature"], "cabinet-way": ["mode", "step"] };
const $ = (id) => document.getElementById(id), token = document.querySelector('meta[name="trobot"]').content, site = window.opener; let from = null, seen = 0;
const allowed = () => { try { return JSON.parse(localStorage.getItem("trobot-sites")) || []; } catch { return []; } }, who = () => { try { return sessionStorage.getItem("trobot-who") || localStorage.getItem("trobot-who") || ""; } catch { return ""; } };
function face(say, text, { yes = false, no = false, door = false } = {}) { $("pultSay").textContent = say; $("pultText").textContent = text; $("pultYes").hidden = !yes; $("pultNo").hidden = !no; $("pultDoor").hidden = !door; }
async function server(o) { const r = await fetch("/api/solana", o ? { method: "POST", headers: { "content-type": "application/json", "x-trobot": token, "x-who": who() }, body: JSON.stringify(o) } : { headers: { "x-who": who() } }), j = await r.json(); if (!r.ok) throw Error(j.error || "Тробот не ответил"); return j; }
const shown = (j) => ({ address: j.address, robot: j.robot, cabinet: j.cabinet, purse: j.purse, stay: j.stay, fuel: j.fuel, error: j.error, tx: j.tx });
addEventListener("message", async (e) => {
  const m = e.data; if (!site || e.source !== site || !SITES.includes(e.origin) || !m || m.trobot !== "ask" || !Object.hasOwn(DEEDS, m.do)) return; from = e.origin; seen = Date.now(); const answer = (x) => site.postMessage({ trobot: "answer", id: m.id, ...x }, from), name = new URL(from).host;
  if (!allowed().includes(from)) { face("САЙТ ПРОСИТ ПУЛЬТ", `${name} хочет видеть монеты Тробота, запускать и останавливать его, менять стратегию и возвращать монеты на твой кошелёк. Ключа он не получит.`, { yes: true }); return answer({ wait: "allow" }); }
  try { let j = await server(); if (!j.address && !j.robot) { face("ВОЙДИ В КАБИНЕТ", "Тот же вход, что в кабинете Тробота.", { door: true }); return answer({ wait: "door" }); } if (m.do !== "look") { const o = { do: m.do }; for (const k of DEEDS[m.do]) o[k] = m[k]; j = await server(o); } face("ПУЛЬТ РАБОТАЕТ", `Троботом управляет Сейф на ${name}. Сверни это окно, но не закрывай.`, { no: true }); answer({ data: shown(j) }); } catch (x) { answer({ error: x instanceof TypeError ? "Тробот выключен: запусти TroBot на компьютере" : x.message }); }
});
$("pultYes").onclick = () => { if (from) try { localStorage.setItem("trobot-sites", JSON.stringify([...new Set([...allowed(), from])])); face("ПУСТИЛ", "Вернись на сайт: Сейф сейчас оживёт."); } catch { $("pultMsg").textContent = "Браузер не даёт запомнить разрешение"; } };
$("pultNo").onclick = () => { try { localStorage.setItem("trobot-sites", JSON.stringify(allowed().filter((x) => x !== from))); } catch { /* nothing was kept */ } face("БОЛЬШЕ НЕ ПУСКАЮ", "Сайт Троботом не управляет. Это окно можно закрыть."); };
$("pultDoor").onsubmit = async (e) => { e.preventDefault(); try { const j = await server({ do: "enter", name: $("pultName").value, password: $("pultPass").value, keep: true }); $("pultPass").value = ""; localStorage.setItem("trobot-who", j.session); $("pultMsg").textContent = ""; face("ВОШЁЛ", "Вернись на сайт."); } catch (x) { $("pultMsg").textContent = x.message; } };
if (!site) face("ЭТО ОКНО ОТКРЫВАЕТ САЙТ", "Открой Сейф на сайте и нажми там «Подключить Тробота»."); else { const hello = () => { if (site.closed) { face("САЙТ ЗАКРЫТ", "Это окно больше не нужно."); return; } if (Date.now() - seen > 3000) for (const s of SITES) try { site.postMessage({ trobot: "hello" }, s); } catch { /* another site */ } }; hello(); setInterval(hello, 1000); }
})();
