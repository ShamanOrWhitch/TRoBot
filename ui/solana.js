"use strict";
/* The owner's positions on Orca. Only what is there: nothing on this page can move them. */
const many = (x) => x === null || x === undefined ? "—" : x.toLocaleString("ru-RU", { maximumFractionDigits: x >= 1000 ? 0 : x >= 10 ? 1 : 2 }), usd = (x) => x === null || x === undefined ? "" : x > 0 && x < 0.01 ? "меньше $0,01" : "$" + num(x);
function box(tag, name, text) { const e = document.createElement(tag); if (name) e.className = name; if (text !== undefined) e.textContent = text; return e; }
function drawSolana(s) {
  const sum = (k) => s.list.reduce((a, x) => a + (x[k] || 0), 0), old = s.age !== null && s.age > 1800000;
  $("solSum").textContent = s.list.length ? `Внутри ${usd(sum("worth"))} · не собрано ${usd(sum("feeWorth")) || "$0"}` : s.address ? "Позиций Orca не видно" : "Позиции Orca";
  $("solNote").textContent = s.error ? "Не вышло: " + s.error + ". Повторю сам." : s.busy && !s.list.length ? "Читаю…" : s.age === null ? "" : (s.age < 90000 ? "только что" : num(s.age / 60000, 0) + " мин назад") + " · " + s.address; $("solNote").className = s.error || old ? "bad" : "";
  $("solLook").hidden = !s.address; $("solLook").disabled = s.busy; $("solForget").hidden = !s.address; $("solForm").classList.toggle("small", !!s.address);
  const v = JSON.stringify(s.list); if ($("solList").dataset.v === v) return; $("solList").dataset.v = v;
  $("solList").replaceChildren(...s.list.map((x) => {
    const card = box("article", "pos"), head = box("div", "posHead"), [a, b] = x.names, left = (x.price / x.lo - 1) * 100, right = (x.hi / x.price - 1) * 100, near = Math.min(left, right);
    head.append(box("b", "", `${a} / ${b}`), box("span", "", `пул ${num(x.rate, x.rate % 1 ? 2 : 0)}%`), box("b", "sum", usd(x.worth))); card.append(head);
    // The scale: the edges of the range and the price of now between them.
    const bar = box("div", "bar" + (!x.works ? " out" : near < 12 ? " near" : "")), at = Math.max(0, Math.min(100, Math.log(x.price / x.lo) / Math.log(x.hi / x.lo) * 100)), pin = box("i"); pin.style.left = at + "%"; bar.append(pin); card.append(bar);
    const ends = box("div", "ends"); ends.append(box("span", "", many(x.lo)), box("b", "", `1 ${a} = ${many(x.price)} ${b}`), box("span", "", many(x.hi))); card.append(ends);
    card.append(box("p", !x.works || near < 12 ? "warn" : "", !x.works ? `ВНЕ ДИАПАЗОНА: не собирает, внутри только ${x.price >= x.hi ? b : a}` : near < 12 ? `Близко к краю: ${right < left ? "вверх" : "вниз"} ${num(near, 0)}%` : `В диапазоне, до края ${num(near, 0)}%`));
    const row = (name, text) => { const p = box("p", "row"); p.append(box("span", "", name), box("b", "", text)); card.append(p); };
    row("Внутри", `${many(x.have[0])} ${a} + ${many(x.have[1])} ${b}`);
    row("Не собрано", x.fee ? `${many(x.fee[0])} ${a} + ${many(x.fee[1])} ${b}` + (x.feeWorth ? " · " + usd(x.feeWorth) : "") : "не посчитать");
    if (x.seen?.times) row("Собрано с " + new Date(x.seen.since).toLocaleDateString("ru-RU"), `${many(x.seen.taken[0])} ${a} + ${many(x.seen.taken[1])} ${b}`);
    row("Приносит, примерно", `за 7 дней ${usd(x.week) || "$0"} · за 30 ${usd(x.month) || "$0"}`); row("Доля в пуле", x.share && x.share < 0.01 ? "меньше 1%" : num(x.share * 100, 0) + "%");
    return card;
  }));
}
async function askSolana(body) { try { const r = await fetch("/api/solana", { method: "POST", headers: { "content-type": "application/json", "x-trobot": token }, body: JSON.stringify(body) }), j = await r.json(); $("solMsg").textContent = r.ok ? "Только просмотр. Секретную фразу и ключ сюда не вводи." : j.error; $("solMsg").className = r.ok ? "" : "bad"; if (r.ok && place === "solana") draw(j); return r.ok; } catch { $("dead").hidden = false; return false; } }
$("solForm").onsubmit = async (e) => { e.preventDefault(); const text = $("solAddress").value; $("solAddress").value = ""; await askSolana({ do: "address", address: text }); };   // a mistake may have been a secret: the field is always emptied
$("solLook").onclick = () => askSolana({ do: "look" }); $("solForget").onclick = () => askSolana({ do: "forget" });
