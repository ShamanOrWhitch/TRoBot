"use strict";
const $ = (id) => document.getElementById(id), token = document.querySelector("meta[name=trobot]").content, each = (sel, f) => document.querySelectorAll(sel).forEach(f);
const num = (x, d = 2) => x === null || x === undefined || !Number.isFinite(x) ? "—" : x.toLocaleString("ru-RU", { minimumFractionDigits: d, maximumFractionDigits: d });
const price = (x) => x === null || x === undefined ? "—" : String(Number(x.toPrecision(6)));
const money = (x) => x >= 1e9 ? num(x / 1e9, 1) + " млрд" : x >= 1e6 ? num(x / 1e6, 1) + " млн" : num(x / 1e3, 1) + " тыс", sign = (x) => [(x > 0 ? "+" : "") + num(x), x < 0 ? "i" : "span"], coin = (s) => s.replace(/USDT$/, "");
const NAME = { up: "ВВЕРХ", down: "ВНИЗ", range: "БОКОВИК", contra: "ПРОТИВ ТОЛПЫ", break: "ПРОБОЙ", figure: "ФИГУРЫ", hold: "ДЕРЖИ", knife: "НОЖИ", wait: "ЖДЁТ" }, FORM = ["funds", "symbol", "coins", "tf", "levels", "kind", "min", "max", "factor", "before", "maxLoss", "goal", "stop", "trail"];
// What the laboratory has shown for a month in which the coin grew, stood, fell (docs/LAB.md, the exam).
const HINT = { knife: "Лимитки стоят на 5, 8 и 12% ниже цены часовой давности и ждут обвала. Выход на половине отскока, стоп на четверть ниже цены до обвала, терпит не больше трёх суток. На истории без плеча по одной монете: +31% в год до июля 2025 и +17% после, просадка до трети. Работает по всем монетам корзины", hold: "Покупает сразу на всё и держит, даже в минусе, пока не скажешь или не сработает предел убытка. Год с $20 и плечом ×1,5 на истории: монета выросла — $48, стояла — $16, упала — $11. Половину теряли 55 счетов из 100", up: "Треть денег сразу, остальное по чуть-чуть на падениях. Рано не продаёт: стоп идёт далеко позади цены и подтягивается, когда рынок стихает. Два года с $20 и плечом ×1,5 на истории: монета выросла — $32, стояла — $20, упала — $14", down: "На истории за месяц: монета росла −7,8%, стояла +0,8%, падала +7,0%", range: "На истории за месяц: монета росла +0,5%, стояла +2,3%, падала −3,2%", contra: "На истории слабее других: на экзамене −16% в год", break: "На истории в среднем ноль или минус: много ложных пробоев", figure: "Двойное дно, когда дни растут; голова и плечи, когда падают. Остальные фигуры только рисуются: на истории они не заработали", auto: "На истории корзина дала +31% и +20% в год, просадка по дороге до 34%" };
let last = null, touched = false, place = "online"; try { place = ["offline", "real"].find((x) => x === localStorage.getItem("trobot-place")) || "online"; } catch { /* no memory, no matter */ }
// Text from the exchange goes in as text only; a line is a list of [text, tag].
function show(el, lines) { const f = document.createDocumentFragment(); lines.forEach((l, i) => { if (i) f.append("\n"); (Array.isArray(l) ? l : [l]).forEach((p) => { if (Array.isArray(p)) { const n = document.createElement(p[1]); n.textContent = p[0]; f.append(n); } else f.append(p); }); }); el.replaceChildren(f); }
async function act(body) {
  try { const r = await fetch("/api/" + place, { method: "POST", headers: { "content-type": "application/json", "x-trobot": token }, body: JSON.stringify(body) }), j = await r.json(); $("msg").textContent = r.ok ? "" : j.error; if (r.ok) draw(j); return r.ok; }
  catch { $("dead").hidden = false; return false; }
}
const set = (patch) => act({ do: "set", patch });
function draw(s) {
  if (s.place !== place) return;
  last = s; document.body.classList.toggle("real", place === "real"); document.body.classList.toggle("closed", !!s.closed);
  $("badge").textContent = place !== "real" ? "УЧЕБНЫЕ ДЕНЬГИ" : s.closed ? "НУЖЕН ВХОД" : { live: "НАСТОЯЩИЕ ДЕНЬГИ", demo: "ДЕМО-СЧЁТ БИРЖИ", testnet: "ТЕСТОВАЯ БИРЖА" }[s.net];
  if (s.closed) {
    document.body.classList.remove("off"); $("time").hidden = true; $("desert").hidden = true; each("[data-place]", (b) => { b.classList.toggle("on", b.dataset.place === place); b.setAttribute("aria-pressed", b.dataset.place === place); });
    for (const id of ["top", "mode", "net", "account", "orders", "fills", "hint", "lamps"]) $(id).textContent = ""; $("basket").replaceChildren(); $("now").textContent = s.vault.open ? "Введи ключ биржи в разделе «Вход и биржа»." : "Биржа заперта. Войди в разделе «Вход и биржа»."; closedChart($("now").textContent); return;
  }
  const c = s.config, v = s.view, a = s.account, k = v?.s, off = place === "offline";
  document.body.classList.toggle("off", off); $("time").hidden = !off; $("desert").hidden = off || place === "real"; $("anew").hidden = place !== "online"; $("autobox").hidden = !["auto", "figure"].includes(c.mode); $("shorts").closest("label").hidden = c.mode === "figure"; drawSky(s);
  each("[data-place]", (b) => { b.classList.toggle("on", b.dataset.place === place); b.setAttribute("aria-pressed", b.dataset.place === place); });
  each("[data-set]", (b) => { const [key, val] = b.dataset.set.split("="), on = c[key] === val; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  show($("top"), [[[coin(c.symbol), "b"], " " + price(s.price)], off ? new Date(s.now).toLocaleDateString("ru-RU", { timeZone: "UTC" }) : s.age === null ? "жду рынок…" : num(s.age / 1000, 0) + " с назад"]);
  show($("mode"), [NAME[c.mode] || "АВТОПИЛОТ", s.loading || (s.error ? [[s.error, "i"]] : c.running ? "работает" : "стоит")]);
  const total = a.equity - a.funds; show($("net"), [num(a.equity) + " USDT", [sign(total), " · " + num(total / a.funds * 100, 1) + "%"]]);
  if (c.running || Date.now() - ready > 6000) $("run").textContent = c.running ? "ПАУЗА" : "СТАРТ"; $("run").classList.toggle("on", c.running); $("hint").textContent = c.mode === "auto" && !c.shorts ? "На истории корзина только в лонг: +45% в год на росте и −5% в год на падении" : HINT[c.mode];
  if (document.activeElement !== $("sense")) $("sense").value = c.sense; $("days").textContent = "средняя за " + Math.round(200 * 0.1 ** $("sense").value) + " дн."; $("shorts").checked = c.shorts;
  drawPower(c, s);
  if (!touched) { for (const n of FORM) { const el = $("form").elements[n], x = n === "coins" ? s.coins.map(coin).join(" ") : n === "symbol" ? coin(c.symbol) : c[n]; el.value = x === null ? "" : n === "maxLoss" ? Number((x * 100).toFixed(2)) : x; } $("form").elements.own.checked = c.own; }
  show($("account"), [...(place === "real" ? ["На бирже " + num(s.wealth) + " USD"] : []), "Всего " + num(a.equity) + " из " + num(a.funds), ["Итог ", sign(total)], "Комиссии " + num(a.fees), ...(a.box ? ["В копилке " + num(a.box)] : []), ...(a.worth ? ["В деле " + num(a.worth) + ", это ×" + num(a.worth / Math.max(0.01, a.equity - a.box), 1) + " к деньгам"] : [])]);
  $("basket").replaceChildren(...s.basket.map((x) => {
    const b = document.createElement("button"), l = document.createElement("span"), r = document.createElement("span"), way = x.auto?.mode || x.mode; b.className = "key" + (x.symbol === c.symbol ? " on" : "");
    l.textContent = coin(x.symbol) + (x.leaving ? " уходит" : ""); r.textContent = x.halted || (x.qty ? (x.qty > 0 ? "лонг " : "шорт ") + num(Math.abs(x.qty * x.price), 1) + "  " + sign(x.open)[0] : x.poor && way !== "wait" ? "мало денег, надо " + num(x.poor, 0) : (way === "up" ? "▲ " : way === "down" ? "▼ " : "") + (way === "wait" ? "у средней" : x.auto ? "ждёт входа" : c.mode === "figure" ? "ждёт фигуру" : "ждёт уровня")); r.className = x.halted || x.open < 0 ? "down" : x.qty ? "up" : "";
    b.append(l, r); b.onclick = () => { touched = false; if (["auto", "figure", "knife"].includes(c.mode)) set({ symbol: x.symbol }); }; return b;
  }));
  $("which").textContent = coin(c.symbol);
  show($("orders"), s.orders.length ? [...s.orders].sort((x, y) => y.price - x.price).map((o) => [[o.role.padEnd(5), "b"], (o.side === "Buy" ? "куп " : "прод ") + price(o.price) + "  " + num(o.qty * o.price) + (o.type === "conditional" ? " жду" : "")]) : [c.running ? "Жду своих условий" : "Нет"]);
  show($("fills"), s.fills.length ? s.fills.map((f) => [new Date(f.time).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", ...(off ? { timeZone: "UTC" } : {}) }) + " " + coin(f.symbol) + (f.side === "Buy" ? " куп " : " прод "), f.profit === null ? num(f.qty * f.price) : sign(f.profit)]) : ["Пока нет"]);
  const w = s.basket.find((x) => x.symbol === c.symbol)?.auto;
  $("lamps").textContent = k ? `Средняя ${price(k.ma)} · CMO ${num(k.cmo, 0)} · RSI ${num(k.rsi, 0)}${k.bottom ? " · второе дно" : ""}${k.top ? " · вторая вершина" : ""}${w?.avg ? ` · дневная за ${w.n}: ${price(w.avg)} · RSI дня ${num(w.rsi, 0)}${w.cross ? " · 50/200 " + (w.cross > 0 ? "вверх" : "вниз") : ""}` : ""}` : "";
  if (off) { if (document.activeElement !== $("speed")) $("speed").value = Math.log10(s.speed); $("speedText").textContent = num(s.speed, s.speed < 1 ? 2 : 0); if (!$("day").value) $("day").value = new Date(s.now).toISOString().slice(0, 10); $("load").textContent = s.loading || (s.scan.history.length ? "СКАЧАТЬ ИСТОРИЮ: " + s.scan.history.map(coin).join(" ") : "ОБНОВИТЬ ИСТОРИЮ"); $("load").disabled = !!s.loading; }
  $("scan").textContent = s.scan.busy ? "СМОТРЮ…" : "ОБНОВИТЬ"; $("scan").disabled = s.scan.busy;
  if (JSON.stringify(s.scan.coins) !== $("coins").dataset.v) {
    $("coins").dataset.v = JSON.stringify(s.scan.coins);
    $("coins").replaceChildren(...s.scan.coins.map((x) => { const b = document.createElement("button"); b.className = "key"; b.textContent = `${coin(x.symbol)}  ${price(x.price)}\nход ${num(x.amplitude * 100, 1)}% · ${num(x.turns, 1)} в день\nровность ${num(x.even * 100, 0)}% · ${money(x.turnover)}`; b.onclick = () => { touched = false; set({ symbol: x.symbol, min: null, max: null }); }; return b; }));
  }
  $("leaders").textContent = s.scan.leaders.length ? "Сильнее всех выросли за сутки: " + s.scan.leaders.map((l) => coin(l.symbol) + " +" + num(l.change * 100, 1) + "%").join(", ") : "";
  // One sentence: what the bot does now.
  const held = s.basket.filter((x) => x.qty), waits = s.basket.filter((x) => !x.qty && !x.halted);
  $("now").textContent = !off && s.age > 45000 ? `Нет связи с рынком уже ${num(s.age / 60000, 0)} мин. Бот ждёт её и сам продолжит.` : !c.running ? s.basket.some((x) => x.halted) ? s.basket.filter((x) => x.halted).map((x) => coin(x.symbol) + ": " + x.halted).join(". ") : place !== "real" ? "Бот стоит. Нажми СТАРТ, деньги учебные." : "Бот стоит, на биржу ничего не отправляет." + (held.length ? " Стопы открытых позиций лежат на бирже." : "") : held.length ? `Держит ${held.map((x) => coin(x.symbol) + (x.qty > 0 ? " на рост" : " на падение")).join(", ")}. Итог ${sign(total)[0]} USDT.${sits(s)}` : waits.length ? s.basket.some((x) => x.halted) && !waits.length ? "" : (c.mode === "knife" ? s.orders.some((o) => /^K/.test(o.role)) ? "Лимитки стоят далеко внизу, ждёт обвала: " : "Смотрит на цену, лимитки поставит минут через 45: " : c.mode === "figure" ? "Работает и ждёт фигуру, их бывает одна-две в месяц: " : "Работает и ждёт хорошей цены: ") + waits.map((x) => coin(x.symbol)).join(", ") + "." : s.basket.some((x) => x.halted) ? "Отдыхает после убытка: " + s.basket.filter((x) => x.halted).map((x) => coin(x.symbol)).join(", ") + ". Вернётся сам, когда рынок " + (c.mode === "knife" ? "сутки отстоится" : c.mode === "up" ? "снова пойдёт вверх" : c.mode === "down" ? "снова пойдёт вниз" : "развернётся") + "." : "Работает, но монет нет.";
  drawIce(s.tape); paintChart(s);
}
/* A position that waits long is no broken bot; it is said what it waits for. */
function sits(s) {
  const f = s.fills.filter((x) => x.symbol === s.config.symbol).reduce((a, x) => Math.max(a, x.time), 0), days = Math.floor(((s.place === "offline" ? s.now : Date.now()) - f) / 864e5); if (!s.position || !f || days < 7) return "";
  const at = (role) => s.orders.find((o) => o.role === role)?.price, goal = at("TP"), stop = at("SL");
  return ` По ${coin(s.config.symbol)} без сделок ${days} дн.: ждёт ${goal ? "цель " + price(goal) : "разворота"}${stop ? " или стоп " + price(stop) : ""}, до этого новых входов может не быть.`;
}
/* Icebergs: the recording, the last ones seen, and an honest count of where the price went after them. */
function drawIce(t) {
  $("icebox").hidden = !t; if (!t) return;
  $("tape").textContent = t.on ? "ОСТАНОВИТЬ ЗАПИСЬ" : "ЗАПИСЫВАТЬ СТАКАН"; $("tape").classList.toggle("on", t.on);
  $("tapeText").textContent = t.error || (t.on ? (t.live ? "Пишу " : "Жду связь. Пишу ") + t.coins.map(coin).join(" ") + ". " : "Запись стоит. ") + (t.hours || t.gb ? `Записано ${num(t.hours, 1)} ч, ${num(t.gb, 2)} ГБ.` : "");
  show($("ice"), t.list.length ? t.list.map((e) => [new Date(e.t).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }) + " ", [coin(e.symbol), "b"], [e.side > 0 ? " купил " : " продал ", e.side > 0 ? "span" : "i"], money(e.worth) + "$ по " + price(e.price) + (e.kind ? `, вернулся ${e.hits} раз` : "") + (e.m15 !== null ? (e.m15 > 0 ? " ✓" : " ✗") : e.cut ? " не досмотрен" : e.broken ? " пробит" : e.end ? " ушёл" : " стоит")]) : ["Пока не видел"]);
  const o = t.score.find((x) => x.minutes === 15); $("iceOdds").textContent = o.n ? `Через 15 минут цена пошла за айсбергом ${o.up} раз, против него ${o.down}. В среднем ${o.mean > 0 ? "+" : ""}${num(o.mean * 100, 3)}%, а вход и выход стоят 0,11%.` + (o.n < 200 ? " Случаев ещё мало, верить рано." : "") : "Куда цена идёт после айсберга, станет видно, когда их накопится хотя бы двести.";
  $("iceOdds").textContent += " На десяти старых днях XRP цена после айсбергов шла в обе стороны почти поровну, поэтому отдельных сделок по ним бот не делает.";
  $("who").textContent = !t.on ? "" : t.who.length ? "Прячутся за одинаковыми кусками: " + t.who.map((p) => `${coin(p.symbol)} ${p.side > 0 ? "покупают" : "продают"} по ${money(p.piece)}$, ${p.n} раз, всего ${money(p.worth)}$`).join("; ") + "." : "Скрытого игрока, который час подряд берёт одинаковыми кусками, сейчас не видно. За 71 день XRP такие игроки направления не подсказали.";
}
$("tape").onclick = () => last?.tape && act({ do: "tape", all: !last.tape.on });
/* On the exchange the money may be real: START asks once more and names the sum. */
let ready = 0;
$("run").onclick = async () => {
  if (!last || last.closed) return;
  if (place !== "real" || last.config.running) { ready = 0; return set({ running: !last.config.running }); }
  if (Date.now() - ready > 6000) { ready = Date.now(); $("run").textContent = `ТОЧНО? ${num(last.config.funds, 0)} USDT`; setTimeout(() => { if (last && !last.closed && !last.config.running) $("run").textContent = "СТАРТ"; }, 6000); return; }
  ready = 0; await act({ do: "set", patch: { running: true }, sure: true });
};
$("flat").onclick = () => last && !last.closed && act({ do: "flat" });
let anew = 0;
$("anew").onclick = async () => {
  if (Date.now() - anew > 6000) { anew = Date.now(); $("anew").textContent = "СЧЁТ С НУЛЯ? ЕЩЁ РАЗ"; setTimeout(() => { $("anew").textContent = "НАЧАТЬ ЗАНОВО"; }, 6000); return; }
  anew = 0; $("anew").textContent = "НАЧАТЬ ЗАНОВО"; const f = Number($("form").elements.funds.value.replace(",", ".")); if (await act({ do: "restart", funds: f })) { touched = false; draw(last); }
};
$("scan").onclick = () => act({ do: "scan" });
$("load").onclick = () => act({ do: "history" });
$("restart").onclick = () => act({ do: "restart", day: $("day").value });
$("speed").oninput = () => { $("speedText").textContent = num(10 ** $("speed").value, 1); }; $("speed").onchange = () => { act({ do: "speed", speed: 10 ** $("speed").value }); $("speed").blur(); };
$("sense").oninput = () => { $("days").textContent = "средняя за " + Math.round(200 * 0.1 ** $("sense").value) + " дн."; }; $("sense").onchange = () => { set({ sense: Number($("sense").value) }); $("sense").blur(); };
/* Where the days go, what the bot does about it, and how often that has been right: counted on the history, not guessed. */
function drawSky(s) {
  const k = s.view?.sky, way = k?.mode, c = s.config, w = way === "up" ? "ТРЕНД ВВЕРХ ▲" : way === "down" ? "ТРЕНД ВНИЗ ▼" : k?.avg ? "ПЕРЕЛОМ, ЦЕНА У СРЕДНЕЙ" : "ТРЕНД: ЖДУ СВЕЧИ"; $("sky").className = way || ""; $("skyWay").textContent = w;
  const does = { up: "только на рост", down: "только на падение", range: "боковик, в обе стороны", contra: "против толпы", break: "ждём пробоя", hold: "купил и держи", knife: "ждём обвала, лимитки далеко внизу", figure: way === "up" ? "ждём двойное дно, на рост" : way === "down" ? "ждём голову и плечи, на падение" : "ждём тренда", auto: way === "up" ? "на рост" : way === "down" && c.shorts ? "на падение" : "ждём" }[c.mode], against = (c.mode === "up" || c.mode === "hold") && way === "down" || c.mode === "down" && way === "up";
  $("skyDo").textContent = "Торгуем: " + does + (against ? ". ПРОТИВ ТРЕНДА!" : ""); const o = s.odds?.sky?.[way]; $("skyOdds").textContent = o ? `Через неделю цена была ${way === "up" ? "выше" : "ниже"} в ${o.hit} случаях из 100. Угаданный ход ${num(o.win, 1)}%, ошибочный ${num(o.lose, 1)}%` : "";
}
/* Leverage: what it has done to twenty dollars on the history stands right under it. */
const leverWord = (x) => x === 1 ? "нет, только свои" : "×" + num(x, x % 1 ? 1 : 0), saveWord = (x) => x ? num(x * 100, 0) + "%" : "ничего";
let held = null;
function drawPower(c, s) {
  $("risky").hidden = c.mode !== "figure"; for (const id of ["lever", "save", "risk"]) if (held !== id) $(id).value = c[id];
  $("riskText").textContent = num($("risk").value * 100, 0) + "% денег, если фигура обманула";
  $("leverText").textContent = leverWord(Number($("lever").value)) + (c.smart && s.account?.power < c.lever - 0.05 && held !== "lever" ? ", сейчас " + leverWord(Math.max(1, Math.round(s.account.power * 10) / 10)) : ""); $("saveText").textContent = saveWord(Number($("save").value)); $("smart").checked = c.smart; $("grow").checked = c.grow; $("boxed").hidden = !c.grow; $("odds").textContent = oddsText(c, s.odds, Number($("lever").value));
}
function oddsText(c, odds, lever) {
  const t = odds?.[c.mode]; if (!t) return "С плечом быстрее растёт и прибыль, и убыток. Для этого положения история с плечом не считалась.";
  // The nearest case that was counted.
  const x = c.mode === "auto" ? lever : Number($("risk").value), rows = c.mode === "auto" && c.smart && t.smart || t.rows, k = Object.keys(rows).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0], o = rows[k];
  if (c.mode === "figure") return `Цена ошибки ${num(k * 100, 0)}%, плечо по надобности, самое большее: ${leverWord(lever)}. Расчёт на год по ${t.deals} сделкам на чужих монетах, из 100 счетов по $20: до $100 дошли ${o.goal}, хотя бы раз были на $40 ${o.twice}, потеряли половину ${o.half}. Обычный конец года $${o.mid}, обычное падение по дороге ${o.fall}%.`;
  return `История с плечом ×${k}${rows === t.smart ? ", которое само падает после потерь" : ""}, ${odds.starts} стартов с $20 на год. Из 100 счетов: до $100 дошли ${o.goal}, хотя бы раз были на $40 ${o.twice}, закончили с половиной или меньше ${o.half}. Обычный конец года $${o.mid}, обычное падение по дороге ${o.fall}%. Монеты ${t.coins.join(", ")}.`;
}
for (const id of ["lever", "save", "risk"]) { $(id).oninput = () => { held = id; if (last) drawPower(last.config, last); }; $(id).onchange = async () => { await set({ [id]: Number($(id).value) }); held = null; $(id).blur(); if (last) drawPower(last.config, last); }; }
$("smart").onchange = () => set({ smart: $("smart").checked });
$("grow").onchange = () => set({ grow: $("grow").checked });
$("shorts").onchange = () => set({ shorts: $("shorts").checked });
each("[data-place]", (b) => { b.onclick = () => { place = b.dataset.place; try { localStorage.setItem("trobot-place", place); } catch { /* no memory, no matter */ } touched = false; $("msg").textContent = ""; $("coins").dataset.v = ""; ready = 0; load(); }; });
each("[data-set]", (b) => { b.onclick = () => { const [k, v] = b.dataset.set.split("="); set({ [k]: v }); }; });
each("[data-side]", (b) => { b.onclick = () => act({ do: "lever", side: b.dataset.side, all: "all" in b.dataset }); });
$("form").oninput = () => { touched = true; };
$("form").onsubmit = async (e) => {
  e.preventDefault();
  const patch = { own: $("form").elements.own.checked }, bad = [];
  for (const n of FORM) {
    const el = $("form").elements[n], t = el.value.trim().replace(",", ".");
    if (n === "coins") patch.coins = el.value; else if (n === "symbol") patch.symbol = coin(t.toUpperCase()) + "USDT"; else if (n === "kind" || n === "levels") patch[n] = t;
    else if ((n === "min" || n === "max") && !t) patch[n] = null; else if (!t || !Number.isFinite(Number(t))) bad.push(el.closest("label").firstChild.textContent); else patch[n] = n === "maxLoss" ? Number(t) / 100 : Number(t);
  }
  if (bad.length) { $("msg").textContent = "Нужно число: " + bad.join(", "); return; }
  if (await set(patch)) { touched = false; draw(last); }
};
addEventListener("resize", () => last && !last.closed && paintChart(last));
async function load() { try { const fresh = await fetch("/api/" + place); if (!$("dead").hidden) { location.reload(); return; } draw(await fresh.json()); } catch (e) { if (e instanceof TypeError) $("dead").hidden = false; else throw e; } }
(async function loop() { await load(); setTimeout(loop, place === "offline" && last?.config.running ? 300 : 1000); })();

/* The door: login and password of this computer, behind them the key of the test exchange. */
let door = null, sure = false;
function drawDoor(d) {
  door = d; const step = !d.made ? "new" : !d.open ? "out" : d.key ? "ready" : "key", f = $("door").elements;
  each("#door [data-for]", (el) => { const w = el.dataset.for; el.hidden = !(w === step || (w === "out" && step === "new") || (w === "in" && (step === "ready" || step === "key")) || (w === "lost" && step === "out")); });
  $("drop").hidden = step !== "ready"; f.login.value ||= d.login || ""; f.password.autocomplete = step === "new" ? "new-password" : "current-password";
  $("doorGo").textContent = { new: "СОЗДАТЬ ВХОД", out: "ВОЙТИ", key: "ПРОВЕРИТЬ И ЗАПОМНИТЬ", ready: "ОБНОВИТЬ СЧЁТ" }[step];
  $("doorText").textContent = { new: "Придумай логин и пароль. Они нужны, чтобы запереть ключ биржи на этом компьютере. Учебные деньги работают и без входа.", out: "Ключ биржи заперт. Введи логин и пароль.",
    key: "Вход открыт. Подойдёт ключ твоего счёта Bybit или его Demo Trading, бот сам поймёт какой. Права: чтение и запись, «Контракты» — ордера и позиции. Вывод не включай, такой ключ не приму.",
    ready: d.key && `${{ live: "Настоящий счёт", demo: "Демо-счёт", testnet: "Тестовая биржа" }[d.key.net]}, ключ …${d.key.tail}. ` + (d.balance ? `На счёте ${num(d.balance.equity)} USD. ` + (d.rights?.trade ? "Торговать этим ключом можно." : "Ключ только для чтения.") + " Режим БИРЖА вверху слева." : d.error || "") }[step];
}
async function knock(body) {
  $("doorGo").disabled = true; $("doorMsg").textContent = "Секунду…";
  try {
    const r = await fetch("/api/vault", { method: "POST", headers: { "content-type": "application/json", "x-trobot": token }, body: JSON.stringify(body) }), j = await r.json();
    $("doorMsg").textContent = r.ok ? "" : j.error; if (r.ok && body.do === "key") { place = "real"; try { localStorage.setItem("trobot-place", place); } catch { /* no memory, no matter */ } } if (r.ok) { touched = false; for (const n of ["password", "again", "key", "secret"]) $("door").elements[n].value = ""; drawDoor(j); }
  } catch { $("doorMsg").textContent = "Бот не отвечает"; } finally { $("doorGo").disabled = false; }
}
$("door").onsubmit = (e) => {
  e.preventDefault(); const f = $("door").elements, login = f.login.value, password = f.password.value; if (!door) return;
  if (!door.made) { if (password !== f.again.value) { $("doorMsg").textContent = "Пароли не совпали"; return; } return knock({ do: "create", login, password }); }
  if (!door.open) return knock({ do: "unlock", login, password });
  if (!door.key) return knock({ do: "key", key: f.key.value, secret: f.secret.value });
  knock({ do: "balance" });
};
$("lock").onclick = () => knock({ do: "lock" });
$("drop").onclick = () => knock({ do: "drop" });
$("lost").onclick = () => { if (!sure) { sure = true; $("lost").textContent = "СТЕРЕТЬ ВХОД И КЛЮЧ?"; setTimeout(() => { sure = false; $("lost").textContent = "ЗАБЫЛ ПАРОЛЬ"; }, 5000); return; } sure = false; $("lost").textContent = "ЗАБЫЛ ПАРОЛЬ"; $("door").elements.login.value = ""; knock({ do: "forget" }); };
fetch("/api/vault").then((r) => r.json()).then(drawDoor).catch(() => {});
