"use strict";
const $ = (id) => document.getElementById(id), token = document.querySelector("meta[name=trobot]").content, each = (sel, f) => document.querySelectorAll(sel).forEach(f);
const num = (x, d = 2) => x === null || x === undefined || !Number.isFinite(x) ? "—" : x.toLocaleString("ru-RU", { minimumFractionDigits: d, maximumFractionDigits: d });
const price = (x) => x === null || x === undefined ? "—" : String(Number(x.toPrecision(6)));
const money = (x) => x >= 1e9 ? num(x / 1e9, 1) + " млрд" : x >= 1e6 ? num(x / 1e6, 1) + " млн" : num(x / 1e3, 1) + " тыс", sign = (x) => [(x > 0 ? "+" : "") + num(x), x < 0 ? "i" : "span"], coin = (s) => s.replace(/USDT$/, "");
const NAME = { up: "ВВЕРХ", down: "ВНИЗ", range: "БОКОВИК", contra: "ПРОТИВ ТОЛПЫ", break: "ПРОБОЙ", wait: "ЖДЁТ" }, FORM = ["funds", "symbol", "coins", "tf", "levels", "kind", "min", "max", "factor", "before", "maxLoss", "goal", "stop", "trail"];
// What the laboratory has shown for a month in which the coin grew, stood, fell (docs/LAB.md, the exam).
const HINT = { up: "На истории за месяц: монета росла +6,9%, стояла +0,2%, падала −6,8%", down: "На истории за месяц: монета росла −7,8%, стояла +0,8%, падала +7,0%", range: "На истории за месяц: монета росла +0,5%, стояла +2,3%, падала −3,2%", contra: "На истории слабее других: на экзамене −16% в год", break: "На истории в среднем ноль или минус: много ложных пробоев", auto: "На истории корзина дала +31% и +20% в год, просадка по дороге до 34%" };
let last = null, touched = false, place = "online"; try { place = localStorage.getItem("trobot-place") === "offline" ? "offline" : "online"; } catch { /* no memory, no matter */ }
// Text from the exchange goes in as text only; a line is a list of [text, tag].
function show(el, lines) { const f = document.createDocumentFragment(); lines.forEach((l, i) => { if (i) f.append("\n"); (Array.isArray(l) ? l : [l]).forEach((p) => { if (Array.isArray(p)) { const n = document.createElement(p[1]); n.textContent = p[0]; f.append(n); } else f.append(p); }); }); el.replaceChildren(f); }
async function act(body) {
  try { const r = await fetch("/api/" + place, { method: "POST", headers: { "content-type": "application/json", "x-trobot": token }, body: JSON.stringify(body) }), j = await r.json(); $("msg").textContent = r.ok ? "" : j.error; if (r.ok) draw(j); return r.ok; }
  catch { $("dead").hidden = false; return false; }
}
const set = (patch) => act({ do: "set", patch });
function draw(s) {
  if (s.place !== place) return;
  last = s;
  const c = s.config, v = s.view, a = s.account, k = v?.s, off = place === "offline";
  document.body.classList.toggle("off", off); $("time").hidden = !off; $("desert").hidden = off; $("autobox").hidden = c.mode !== "auto";
  each("[data-place]", (b) => { b.classList.toggle("on", b.dataset.place === place); b.setAttribute("aria-pressed", b.dataset.place === place); });
  each("[data-set]", (b) => { const [key, val] = b.dataset.set.split("="), on = c[key] === val; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  show($("top"), [[[coin(c.symbol), "b"], " " + price(s.price)], off ? new Date(s.now).toLocaleDateString("ru-RU", { timeZone: "UTC" }) : s.age === null ? "жду рынок…" : num(s.age / 1000, 0) + " с назад"]);
  show($("mode"), [NAME[c.mode] || "АВТОПИЛОТ", s.loading || (s.error ? [[s.error, "i"]] : c.running ? "работает" : "стоит")]);
  const total = a.equity - a.funds; show($("net"), [num(a.equity) + " USDT", [sign(total), " · " + num(total / a.funds * 100, 1) + "%"]]);
  $("run").textContent = c.running ? "ПАУЗА" : "СТАРТ"; $("run").classList.toggle("on", c.running); $("hint").textContent = c.mode === "auto" && !c.shorts ? "На истории корзина только в лонг: +45% в год на росте и −5% в год на падении" : HINT[c.mode];
  if (document.activeElement !== $("sense")) $("sense").value = c.sense; $("days").textContent = "средняя за " + Math.round(200 * 0.1 ** $("sense").value) + " дн."; $("shorts").checked = c.shorts;
  if (!touched) { for (const n of FORM) { const el = $("form").elements[n], x = n === "coins" ? s.coins.map(coin).join(" ") : n === "symbol" ? coin(c.symbol) : c[n]; el.value = x === null ? "" : n === "maxLoss" ? Number((x * 100).toFixed(2)) : x; } $("form").elements.own.checked = c.own; }
  show($("account"), ["Всего " + num(a.equity) + " из " + num(a.funds), ["Итог ", sign(total)], "Комиссии " + num(a.fees)]);
  $("basket").replaceChildren(...s.basket.map((x) => {
    const b = document.createElement("button"), l = document.createElement("span"), r = document.createElement("span"), way = x.auto?.mode || x.mode; b.className = "key" + (x.symbol === c.symbol ? " on" : "");
    l.textContent = coin(x.symbol) + (x.leaving ? " уходит" : ""); r.textContent = x.halted || (x.qty ? (x.qty > 0 ? "лонг " : "шорт ") + num(Math.abs(x.qty * x.price), 1) + "  " + sign(x.open)[0] : x.poor && way !== "wait" ? "мало денег, надо " + num(x.poor, 0) : (way === "up" ? "▲ " : way === "down" ? "▼ " : "") + (way === "wait" ? "у средней" : x.auto ? "ждёт входа" : "ждёт уровня")); r.className = x.halted || x.open < 0 ? "down" : x.qty ? "up" : "";
    b.append(l, r); b.onclick = () => { touched = false; if (c.mode === "auto") set({ symbol: x.symbol }); }; return b;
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
  $("now").textContent = !off && s.age > 45000 ? `Нет связи с рынком уже ${num(s.age / 60000, 0)} мин. Бот ждёт её и сам продолжит.` : !c.running ? "Бот стоит. Нажми СТАРТ, деньги учебные." : held.length ? `Держит ${held.map((x) => coin(x.symbol) + (x.qty > 0 ? " на рост" : " на падение")).join(", ")}. Итог ${sign(total)[0]} USDT.` : waits.length ? "Работает и ждёт хорошей цены: " + waits.map((x) => coin(x.symbol)).join(", ") + "." : "Работает, но монет нет.";
  paint(s);
}
function paint(s) {
  const el = $("crt"), W = el.width = Math.max(320, Math.round(el.clientWidth)), H = el.height = Math.max(320, Math.round(el.clientHeight)), g = el.getContext("2d"), v = s.view, ks = s.candles;
  g.fillStyle = "#061014"; g.fillRect(0, 0, W, H); g.font = "700 13px Consolas,monospace"; g.textBaseline = "middle";
  if (ks.length < 2) { g.fillStyle = "#3dff7c"; g.fillText(s.error || (s.place === "offline" ? "НЕТ ИСТОРИИ: нажми СКАЧАТЬ" : "ЖДУ РЫНОК…"), 24, 30); return; }
  const base = Math.round(H * 0.66), side = 76, right = W - side;
  const now = s.price ?? ks.at(-1)[4], mine = s.orders.filter((o) => o.type !== "market" && Math.abs(o.price / now - 1) < 0.12).map((o) => o.price), prices = [...ks.map((k) => k[2]), ...ks.map((k) => k[3]), ...mine, ...(s.position && Math.abs(s.position.avg / now - 1) < 0.3 ? [s.position.avg] : [])];
  const top = Math.max(...prices), low = Math.min(...prices), span = top - low || 1, y = (p) => 26 + (top - p) / span * (base - 60), w = (right - 12) / ks.length, most = Math.max(...ks.map((k) => k[5])) || 1;
  // Volume is the hills, palms stand on the highest ones.
  ks.forEach((k, i) => { const h = Math.max(3, Math.round(k[5] / most * 54 / 4) * 4); g.fillStyle = i % 2 ? "#7a3510" : "#94420f"; g.fillRect(12 + i * w, base - h, Math.ceil(w), h); });
  [...ks.keys()].sort((a, b) => ks[b][5] - ks[a][5]).slice(0, 3).forEach((i) => { const x = 12 + i * w, h = ks[i][5] / most * 54; g.fillStyle = "#6b2c0c"; g.fillRect(x, base - h - 20, 4, 20); g.fillStyle = "#1d8a45"; g.fillRect(x - 10, base - h - 24, 24, 4); g.fillRect(x - 6, base - h - 28, 16, 4); g.fillRect(x - 14, base - h - 20, 6, 4); g.fillRect(x + 12, base - h - 20, 6, 4); });
  const line = (p, color, text, dash = []) => { if (p > top + span * 0.02 || p < low - span * 0.02) return; g.strokeStyle = g.fillStyle = color; g.setLineDash(dash); g.beginPath(); g.moveTo(12, y(p)); g.lineTo(right, y(p)); g.stroke(); g.setLineDash([]); g.fillText(text, right + 6, y(p)); };
  if (v) for (const x of s.levels) line(x.price, "#1f4d4a", "", [2, 6]);
  if (v) for (const [l, color] of [[v.walls.a, "#ff5a36"], [v.walls.b, "#25c768"]]) for (const x of [...l].sort((p, q) => !!q.iceberg - !!p.iceberg || q.times - p.times).filter((p, i, all) => !all.slice(0, i).some((q) => Math.abs(y(q.price) - y(p.price)) < 15)).slice(0, 4)) line(x.price, color, x.iceberg ? "◆ айсб" : "×" + Math.round(x.times), [2, 5]);
  if (v?.s.ma) line(v.s.ma, "#3d8f8a", "средн", [8, 5]);
  ks.forEach((k, i) => { const x = 12 + i * w, up = k[4] >= k[1]; g.fillStyle = up ? "#3dff7c" : "#ff5a36"; g.fillRect(Math.round(x + w / 2) - 1, y(k[2]), 2, Math.max(1, y(k[3]) - y(k[2]))); g.fillRect(Math.round(x + 1), y(Math.max(k[1], k[4])), Math.max(2, Math.floor(w - 2)), Math.max(2, Math.abs(y(k[1]) - y(k[4])))); });
  s.orders.forEach((o) => line(o.price, "#ffc14a", o.role, [10, 3]));
  if (s.position) line(s.position.avg, "#fff", "вход");
  g.fillStyle = "#3dff7c"; g.fillRect(right, y(now) - 9, side, 18); g.fillStyle = "#061014"; g.fillText(price(now), right + 5, y(now));
  if (!s.depth) { g.fillStyle = "#1fe06a"; for (let j = 0; j < 7; j += 1) g.fillRect(12, base + 14 + j * (H - base - 24) / 7, W - 24, (H - base - 24) / 7 - 6); g.fillStyle = "#061014"; g.fillRect(16, base + 16, 300, 20); g.fillStyle = "#3dff7c"; g.fillText(s.place === "offline" ? "В ИСТОРИИ СТАКАНА НЕТ, СМОТРЮ НА УРОВНИ" : "СТАКАН ПРИДЁТ СО СЛЕДУЮЩИМ ШАГОМ", 20, base + 26); }
  // The order book: what stands near the price is in the middle.
  if (s.depth) {
    const n = 24, room = H - base - 34, big = Math.max(...s.depth.a, ...s.depth.b) || 1, cw = (W - 24) / (n * 2);
    for (let i = 0; i < n; i += 1) for (const [list, color, x] of [[s.depth.b, "#1fe06a", W / 2 - (i + 1) * cw], [s.depth.a, "#ff4a2a", W / 2 + i * cw]]) { const cells = Math.round(Math.sqrt(list[i] / big) * room / 9); g.fillStyle = color; for (let j = 0; j < cells; j += 1) g.fillRect(x + 1, H - 24 - j * 9 - 7, cw - 2, 6); }
    g.fillStyle = "#1fe06a"; g.fillText("ПОКУПАЮТ до " + price(v.from), 14, H - 11); g.fillStyle = "#ff4a2a"; g.textAlign = "right"; g.fillText("до " + price(v.to) + " ПРОДАЮТ", W - 14, H - 11); g.textAlign = "left";
  }
}
$("run").onclick = () => set({ running: !last?.config.running });
$("flat").onclick = () => act({ do: "flat" });
$("scan").onclick = () => act({ do: "scan" });
$("load").onclick = () => act({ do: "history" });
$("restart").onclick = () => act({ do: "restart", day: $("day").value });
$("speed").oninput = () => { $("speedText").textContent = num(10 ** $("speed").value, 1); }; $("speed").onchange = () => { act({ do: "speed", speed: 10 ** $("speed").value }); $("speed").blur(); };
$("sense").oninput = () => { $("days").textContent = "средняя за " + Math.round(200 * 0.1 ** $("sense").value) + " дн."; }; $("sense").onchange = () => { set({ sense: Number($("sense").value) }); $("sense").blur(); };
$("shorts").onchange = () => set({ shorts: $("shorts").checked });
each("[data-place]", (b) => { b.onclick = () => { place = b.dataset.place; try { localStorage.setItem("trobot-place", place); } catch { /* no memory, no matter */ } touched = false; $("msg").textContent = ""; $("coins").dataset.v = ""; load(); }; });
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
addEventListener("resize", () => last && paint(last));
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
    key: "Вход открыт. Ключ нужен с testnet.bybit.com, без права вывода. Ключ настоящей биржи не подойдёт.",
    ready: d.key && `Тестовая биржа, ключ …${d.key.tail}. ` + (d.balance ? `На счёте ${num(d.balance.equity)} USD. ` + (d.rights?.trade ? "Торговать этим ключом можно." : "Ключ только для чтения.") + " Ордера туда бот пока не ставит." : d.error || "") }[step];
}
async function knock(body) {
  $("doorGo").disabled = true; $("doorMsg").textContent = "Секунду…";
  try {
    const r = await fetch("/api/vault", { method: "POST", headers: { "content-type": "application/json", "x-trobot": token }, body: JSON.stringify(body) }), j = await r.json();
    $("doorMsg").textContent = r.ok ? "" : j.error; if (r.ok) { for (const n of ["password", "again", "key", "secret"]) $("door").elements[n].value = ""; drawDoor(j); }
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
