"use strict";
const $ = (id) => document.getElementById(id), token = document.querySelector("meta[name=trobot]").content;
const num = (x, d = 2) => x === null || x === undefined || !Number.isFinite(x) ? "—" : x.toLocaleString("ru-RU", { minimumFractionDigits: d, maximumFractionDigits: d });
const price = (x) => x === null || x === undefined ? "—" : String(Number(x.toPrecision(6)));
const money = (x) => x >= 1e9 ? num(x / 1e9, 1) + " млрд" : x >= 1e6 ? num(x / 1e6, 1) + " млн" : num(x / 1e3, 1) + " тыс";
const KIND = { up: "ТРЕНД ВВЕРХ", down: "ТРЕНД ВНИЗ", range: "БОКОВИК", unknown: "—" };
let last = null, touched = false;
// Text from the exchange goes in as text only; a line is a list of [text, tag].
function show(el, lines) { const f = document.createDocumentFragment(); lines.forEach((l, i) => { if (i) f.append("\n"); (Array.isArray(l) ? l : [l]).forEach((p) => { if (Array.isArray(p)) { const n = document.createElement(p[1]); n.textContent = p[0]; f.append(n); } else f.append(p); }); }); el.replaceChildren(f); }
async function act(body) {
  try { const r = await fetch("/api/do", { method: "POST", headers: { "content-type": "application/json", "x-trobot": token }, body: JSON.stringify(body) }), j = await r.json(); $("msg").textContent = r.ok ? "" : j.error; if (r.ok) draw(j); return r.ok; }
  catch { $("msg").textContent = "TroBot не отвечает"; return false; }
}
function draw(s) {
  last = s;
  const c = s.config, v = s.view, a = s.account, k = v && v.s;
  show($("top"), [[["TROBOT ", "b"], c.symbol], v ? price(v.price) + " USDT" : "жду рынок…"]);
  show($("mode"), [k ? KIND[k.regime.kind] + (k.regime.kind === "range" ? (k.regime.lean > 0.15 ? " · клонится вверх" : k.regime.lean < -0.15 ? " · клонится вниз" : "") : "") : "—", s.halted ? [[s.halted, "i"]] : c.running ? "бот работает" : "бот стоит"]);
  show($("net"), [s.error ? [["нет связи", "i"]] : "Bybit", s.age === null ? "—" : num(s.age / 1000, 1) + " с назад"]);
  $("run").textContent = c.running ? "ПАУЗА" : "СТАРТ"; $("run").classList.toggle("on", c.running);
  document.querySelectorAll("[data-sw]").forEach((b) => { b.classList.toggle("on", c[b.dataset.sw]); b.setAttribute("aria-pressed", c[b.dataset.sw]); });
  document.querySelectorAll("[data-order]").forEach((b) => { b.classList.toggle("on", c.order === b.dataset.order); b.setAttribute("aria-pressed", c.order === b.dataset.order); });
  if (!touched) for (const el of $("form").elements) if (el.name) el.value = c[el.name] === null ? "" : ["profit", "maxLoss"].includes(el.name) ? Number((c[el.name] * 100).toFixed(2)) : c[el.name];
  const sign = (x) => [(x > 0 ? "+" : "") + num(x), x < 0 ? "i" : "span"];
  show($("account"), ["Всего " + num(a.equity) + " из " + num(a.funds), ["Итог ", sign(a.equity - a.funds)], a.qty ? [(a.qty > 0 ? "ЛОНГ " : "ШОРТ ") + num(Math.abs(a.qty * a.avg)) + " от " + price(a.avg) + " ", sign(a.open)] : "Позиции нет", "Комиссии " + num(a.fees)]);
  show($("orders"), s.orders.length ? [...s.orders].sort((x, y) => y.price - x.price).map((o) => [[o.role.padEnd(5), "b"], (o.side === "Buy" ? "куп " : "прод ") + price(o.price) + "  " + num(o.qty * o.price) + (o.type === "conditional" ? " жду" : "")]) : [c.running ? "Жду своих условий" : "Нет"]);
  show($("fills"), s.fills.length ? s.fills.map((f) => [new Date(f.time).toLocaleTimeString("ru-RU") + (f.side === "Buy" ? " куп " : " прод ") + price(f.price) + " ", f.profit === null ? num(f.qty * f.price) : sign(f.profit)]) : ["Пока нет"]);
  $("lamps").textContent = k ? `Средняя ${price(k.ma)} · CMO ${num(k.cmo, 0)} · RSI ${num(k.rsi, 0)}${k.bottom ? " · второе дно" : ""}${k.top ? " · вторая вершина" : ""}${k.ceiling ? ` · верх ${k.ceiling.touches} кас.` : ""}${k.floor ? ` · низ ${k.floor.touches} кас.` : ""}` : "";
  $("scan").textContent = s.scanning ? "СМОТРЮ…" : "ОБНОВИТЬ"; $("scan").disabled = s.scanning;
  if (JSON.stringify(s.coins) !== $("coins").dataset.v) {
    $("coins").dataset.v = JSON.stringify(s.coins);
    $("coins").replaceChildren(...s.coins.map((x) => { const b = document.createElement("button"); b.className = "key"; b.textContent = `${x.symbol}  ${price(x.price)}\nход ${num(x.amplitude * 100, 1)}% · ${num(x.turns, 1)} в день\nровность ${num(x.even * 100, 0)}% · ${money(x.turnover)}`; b.onclick = () => { touched = false; act({ do: "set", patch: { symbol: x.symbol, min: null, max: null } }); }; return b; }));
  }
  $("leaders").textContent = s.leaders.length ? "Сильнее всех выросли за сутки: " + s.leaders.map((l) => l.symbol + " +" + num(l.change * 100, 1) + "%").join(", ") : "";
  paint(s);
}
function paint(s) {
  const el = $("crt"), W = el.width = Math.max(320, Math.round(el.clientWidth)), H = el.height = Math.max(320, Math.round(el.clientHeight)), g = el.getContext("2d"), v = s.view, ks = s.candles;
  g.fillStyle = "#061014"; g.fillRect(0, 0, W, H); g.font = "700 13px Consolas,monospace"; g.textBaseline = "middle";
  if (!v || ks.length < 2) { g.fillStyle = "#3dff7c"; g.fillText(s.error || "ЖДУ РЫНОК…", 24, 30); return; }
  const base = Math.round(H * 0.66), side = 76, right = W - side;
  const mine = s.orders.filter((o) => Math.abs(o.price / v.price - 1) < 0.08).map((o) => o.price), prices = [...ks.map((k) => k[2]), ...ks.map((k) => k[3]), ...mine, ...(s.account.qty ? [s.account.avg] : [])];
  const top = Math.max(...prices), low = Math.min(...prices), span = top - low || 1, y = (p) => 26 + (top - p) / span * (base - 60), w = (right - 12) / ks.length, most = Math.max(...ks.map((k) => k[5])) || 1;
  // Volume is the hills, palms stand on the highest ones.
  ks.forEach((k, i) => { const h = Math.max(3, Math.round(k[5] / most * 54 / 4) * 4); g.fillStyle = i % 2 ? "#7a3510" : "#94420f"; g.fillRect(12 + i * w, base - h, Math.ceil(w), h); });
  [...ks.keys()].sort((a, b) => ks[b][5] - ks[a][5]).slice(0, 3).forEach((i) => { const x = 12 + i * w, h = ks[i][5] / most * 54; g.fillStyle = "#6b2c0c"; g.fillRect(x, base - h - 20, 4, 20); g.fillStyle = "#1d8a45"; g.fillRect(x - 10, base - h - 24, 24, 4); g.fillRect(x - 6, base - h - 28, 16, 4); g.fillRect(x - 14, base - h - 20, 6, 4); g.fillRect(x + 12, base - h - 20, 6, 4); });
  const line = (p, color, text, dash = []) => { if (p > top + span * 0.02 || p < low - span * 0.02) return; g.strokeStyle = g.fillStyle = color; g.setLineDash(dash); g.beginPath(); g.moveTo(12, y(p)); g.lineTo(right, y(p)); g.stroke(); g.setLineDash([]); g.fillText(text, right + 6, y(p)); };
  for (const [l, color] of [[v.walls.a, "#ff5a36"], [v.walls.b, "#25c768"]]) for (const x of [...l].sort((p, q) => !!q.iceberg - !!p.iceberg || q.times - p.times).filter((p, i, all) => !all.slice(0, i).some((q) => Math.abs(y(q.price) - y(p.price)) < 15)).slice(0, 4)) line(x.price, color, x.iceberg ? "◆ айсб" : "×" + Math.round(x.times), [2, 5]);
  if (v.s.ma) line(v.s.ma, "#3d8f8a", "средн", [8, 5]);
  ks.forEach((k, i) => { const x = 12 + i * w, up = k[4] >= k[1]; g.fillStyle = up ? "#3dff7c" : "#ff5a36"; g.fillRect(Math.round(x + w / 2) - 1, y(k[2]), 2, Math.max(1, y(k[3]) - y(k[2]))); g.fillRect(Math.round(x + 1), y(Math.max(k[1], k[4])), Math.max(2, Math.floor(w - 2)), Math.max(2, Math.abs(y(k[1]) - y(k[4])))); });
  s.orders.forEach((o) => line(o.price, "#ffc14a", o.role, [10, 3]));
  if (s.account.qty) line(s.account.avg, "#fff", "вход");
  g.fillStyle = "#3dff7c"; g.fillRect(right, y(v.price) - 9, side, 18); g.fillStyle = "#061014"; g.fillText(price(v.price), right + 5, y(v.price));
  // The order book: what stands near the price is in the middle.
  if (s.depth) {
    const n = 24, room = H - base - 34, big = Math.max(...s.depth.a, ...s.depth.b) || 1, cw = (W - 24) / (n * 2);
    for (let i = 0; i < n; i += 1) for (const [list, color, x] of [[s.depth.b, "#1fe06a", W / 2 - (i + 1) * cw], [s.depth.a, "#ff4a2a", W / 2 + i * cw]]) { const cells = Math.round(Math.sqrt(list[i] / big) * room / 9); g.fillStyle = color; for (let j = 0; j < cells; j += 1) g.fillRect(x + 1, H - 24 - j * 9 - 7, cw - 2, 6); }
    g.fillStyle = "#1fe06a"; g.fillText("ПОКУПАЮТ −" + num(s.config.width * 100, 0) + "%", 14, H - 11); g.fillStyle = "#ff4a2a"; g.textAlign = "right"; g.fillText("+" + num(s.config.width * 100, 0) + "% ПРОДАЮТ", W - 14, H - 11); g.textAlign = "left";
  }
}
$("run").onclick = () => act({ do: "set", patch: { running: !last?.config.running } });
$("flat").onclick = () => act({ do: "flat" });
$("scan").onclick = () => act({ do: "scan" });
document.querySelectorAll("[data-sw]").forEach((b) => { b.onclick = () => act({ do: "set", patch: { [b.dataset.sw]: !last?.config[b.dataset.sw] } }); });
document.querySelectorAll("[data-order]").forEach((b) => { b.onclick = () => act({ do: "set", patch: { order: b.dataset.order } }); });
document.querySelectorAll("[data-side]").forEach((b) => { b.onclick = () => act({ do: "lever", side: b.dataset.side, all: "all" in b.dataset }); });
$("form").oninput = () => { touched = true; };
$("form").onsubmit = async (e) => {
  e.preventDefault();
  const patch = {}, bad = [];
  for (const el of e.target.elements) if (el.name) {
    const t = el.value.trim().replace(",", ".");
    if (el.name === "symbol") patch.symbol = t.toUpperCase().endsWith("USDT") ? t.toUpperCase() : t.toUpperCase() + "USDT";
    else if (el.name === "kind") patch.kind = t;
    else if (["min", "max"].includes(el.name) && !t) patch[el.name] = null;
    else if (!t || !Number.isFinite(Number(t))) bad.push(el.closest("label").firstChild.textContent);
    else patch[el.name] = ["profit", "maxLoss"].includes(el.name) ? Number(t) / 100 : Number(t);
  }
  if (bad.length) { $("msg").textContent = "Нужно число: " + bad.join(", "); return; }
  if (await act({ do: "set", patch })) { touched = false; draw(last); }
};
addEventListener("resize", () => last && paint(last));
(async function loop() { try { draw(await (await fetch("/api/state")).json()); } catch { show($("net"), [[["TroBot выключен", "i"]]]); } setTimeout(loop, 1000); })();
