"use strict";
/* Where the money lies and where it came from. A name means one thing only: what LIES in the purse; what one COULD BUY for
   it; and what there WOULD BE if the tokens of the first day had been kept. */
const dollar = (x) => "$" + (x > 0 && x < 1 ? x.toPrecision(2).replace(".", ",") : num(x)), date = (t) => new Date(t).toLocaleDateString("ru-RU", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "2-digit" });
const percent = (x) => { const d = (x - 1) * 100; return [(d > 0 ? "+" : "") + num(d, Math.abs(d) < 10 || d < -99 ? 1 : 0) + "%", d < 0 ? "i" : "span"]; };
const PAIRWAY = {
  hold: "Держишь, что вложено.", auto: "Сетка от середины, а у предела всё в отставшую.", limit: "Ждёт предела, берёт отставшую целиком и держит до середины.", wide: "Сетка от середины всех лет. Отданное берёт обратно только у середины.", range: "Сетка от середины 90 дней, туда и обратно на каждом шаге.",
  up: "POLIS дорожает к ATLAS — всё в POLIS, иначе пополам.", down: "POLIS дешевеет к ATLAS — всё в ATLAS, иначе пополам.", contra: "Берёт ту, что перепродана (RSI 30 и 70), у 50 — снова пополам.", break: "Пробой 20 дней: всё в ту, что пошла вверх.",
  figure: "Фигура на дневном графике: 20 дней в ту сторону.", knife: "Одна рванула на 15% за день — берёт отставшую, до половины отката.", buyer: "Нужны объёмы, а в истории этой пары только цены."
};
// What was put in, and in brackets what it was worth in dollars on that day.
const sum = (x, q) => [[x.atlas, "ATLAS"], [x.polis, "POLIS"]].filter((y) => y[0] > 0).map((y) => many(y[0]) + " " + y[1]).join(" + ") + (q ? " (" + dollar(x.atlas * q.A + x.polis * q.P) + ")" : ""), typed = (id) => { const t = $(id).value.replace(/\s/g, "").replace(",", "."); return t ? Number(t) : 0; };
/* Under the fields: what each of the two is worth on the first day, and both together. */
function worthOf() {
  const q = last?.couple?.quote; if (!q) return; const a = typed("atlas") * q.A, p = typed("polis") * q.P; if (!(a + p > 0)) { $("worthOf").textContent = ""; return; }
  $("worthOf").textContent = `${date(q.t)}: ATLAS ${dollar(a)} + POLIS ${dollar(p)} = ${dollar(a + p)}. Один ATLAS ${cent(q.A)}, один POLIS ${cent(q.P)}.` + (a + p > 1000 ? " Для этих пулов много: цена сдвинется." : "");
}
function coupleAccount(s) {
  const w = s.couple, c = s.config; if (!w.dollars) { show($("account"), [["ВЛОЖИМ"], ["  ", [sum(c, w.quote), "b"]], (c.even ? "Уравняю их пополам в долларах. " : "") + "Нажми СТАРТ"]); return; }
  const f = w.from, A = w.prices[1], lies = (n, name) => { const x = w.coins[n]; return `  ${name}  ${x ? many(x) + " × " + cent(w.prices[n]) + " = " + dollar(x * w.prices[n]) : "0"}`; }, since = w.trips.at(-1), at = (k) => dollar((w.coins[0] * w.prices[0] + w.coins[1] * A) * k + w.usd), start = w.dollars / f.A;
  show($("account"), [["ВЛОЖИЛИ " + date(f.t)], ["  ", [sum(f, f), "b"]], `  ${f.even ? "уравнял:" : ""} ${many(f.coins[0])} POLIS по ${cent(f.P)}`, `  и ${many(f.coins[1])} ATLAS по ${cent(f.A)}`, "",
    [["СЕЙЧАС В КОШЕЛЬКЕ", "b"], " " + date(s.now)], `  USDC   ${w.usd ? dollar(w.usd) : "0"}`, lies(0, "POLIS"), lies(1, "ATLAS"), ["  ВСЕГО ", [dollar(w.now), "b"], " ", percent(w.now / w.dollars)], ["  если всё в ATLAS: ", [many(w.now / A), "b"], `, было ${many(start)} `, ["×" + num(w.now / A / start, w.now / A / start < 10 ? 2 : 0), w.now / A < start ? "i" : "span"]], "",
    ...(w.inside ? ["Обе +10%: станет " + at(1.1), "Обе −10%: станет " + at(0.9)] : [`В USDC с ${date(since.end)}: сумма стоит, цена монет её не меняет.`, `Монет сейчас нет. На эти деньги можно купить ${many(w.equal[0])} POLIS и ${many(w.equal[1])} ATLAS.`]), "",
    ["ЕСЛИ БЫ НЕ ТРОГАЛИ"], [`  ${sum(f)} сейчас ` + dollar(w.hold) + " ", percent(w.hold / w.dollars)], "", `Обменов ${w.swaps}, комиссии и сдвиг цены ${dollar(w.spent)}`]);
}
function grid(head, rows) {
  const table = document.createElement("table"), top = document.createElement("tr"); for (const t of head) { const e = document.createElement("th"); e.textContent = t; top.append(e); }
  table.append(top, ...rows.map(({ cells, best }) => { const r = document.createElement("tr"); if (best) r.className = "best"; r.append(...cells.map((c) => { const e = document.createElement("td"), [t, good] = Array.isArray(c) ? c : [c]; e.textContent = t; if (good !== undefined) e.className = good ? "good" : "bad"; return e; })); return r; })); return table;
}
/* Each stay in the tokens on its own line: the money at the end of one is the money at the beginning of the next. */
function drawLedger(s) {
  const w = s.couple; $("ledger").hidden = !w; if (!w) return; const mark = JSON.stringify([s.now, w.now, w.dollars, s.table?.from, s.table?.atlas, s.table?.polis, s.table?.list?.length, s.table?.step, s.table?.shape, s.table?.sense]); if ($("ledger").dataset.v === mark) return; $("ledger").dataset.v = mark;
  const trips = w.trips || [], gain = (x) => (x.result ?? w.now) / x.money, most = trips.length > 1 ? Math.max(...trips.map(gain)) : 0, pct = (x) => { const [t, tag] = percent(x); return [t, tag === "span"]; };
  $("tripsNote").textContent = !trips.length ? "Нажми СТАРТ, здесь появится каждая поездка" : most > 1.5 ? `Почти всё решила одна поездка: ×${num(most, 2)}. Без неё было бы ${dollar(w.now / most)}.` : "Деньги в конце одной поездки — начало следующей.";
  $("trips").replaceChildren(grid(["Купили", "Продали в USDC", "POLIS, цена", "ATLAS, цена", "Обменов внутри", "Было", "Стало", "Итог"], [...trips].reverse().map((x) => ({ best: gain(x) === most, cells: [date(x.t), x.end ? date(x.end) : "ещё в монетах", cent(x.P) + " → " + cent(x.P2 ?? w.prices[0]), cent(x.A) + " → " + cent(x.A2 ?? w.prices[1]), String(x.swaps), dollar(x.money), dollar(x.result ?? w.now), pct(gain(x))] }))));
  const t = s.table; if (!t) { $("contestList").replaceChildren(); return; } const list = [...t.list].sort((a, b) => b.end - a.end);
  $("contestNote").textContent = `С ${date(t.from)}, вложено ${sum(t)} (${dollar(list[0].start)}), шаг ${num(t.step * 100, 0)}%, средняя за ${Math.round(200 * 0.1 ** t.sense)} дн. Это прошлое, не обещание.`;
  $("contestList").replaceChildren(grid(["Стратегия", "Где ждёт падение", "Стало", "В долларах", "В пересчёте на ATLAS", "Обменов", "Лучшая поездка", "Без неё"], list.map((x, i) => ({ best: !i, cells: [NAME[x.mode] || "АВТОПИЛОТ", x.cash ? "в USDC" : "в монетах", dollar(x.end), pct(x.end / x.start), ["×" + num(x.atlas, x.atlas < 10 ? 2 : 0), x.atlas >= 1], String(x.swaps), x.trips > 1 ? `×${num(x.best.gain, 2)}, ${date(x.best.t)} – ${x.best.end ? date(x.best.end) : "сейчас"}` : "—", x.trips > 1 ? dollar(x.rest) : "—"] }))));
}
