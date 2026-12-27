"use strict";
/* The window of a real exchange. The bot prepares and shows; Phantom asks the owner and signs. This page never sees a key.
   Phantom is found the common way of the wallets of Solana (Wallet Standard): it takes the record as bytes. */
const wallets = [], walletApi = { register: (...l) => { wallets.push(...l); return () => {}; }, get: () => wallets, on: () => () => {} };
addEventListener("wallet-standard:register-wallet", (e) => { try { e.detail(walletApi); } catch { /* a foreign wallet with its own ways */ } });
dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: walletApi }));
const phantom = () => wallets.find((w) => w.name === "Phantom" && w.features?.["standard:connect"] && w.features["solana:signAndSendTransaction"]);
const SIGNS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes) { let n = 0n, s = ""; for (const b of bytes) n = n * 256n + BigInt(b); while (n) { s = SIGNS[Number(n % 58n)] + s; n /= 58n; } for (const b of bytes) { if (b) break; s = "1" + s; } return s; }
const coins = (x, name) => num(x, x >= 1000 ? 0 : x >= 1 ? 2 : 6) + " " + name;
let signing = false, real = null;   // real: what the bot has said last
function drawSwap(s) {
  real = s;   const w = s.swap; $("swapWin").hidden = !w || !s.address; if (!w || !s.address) return; const free = s.purse || {}, o = w.order, from = $("swapFrom").value, busy = (id) => document.activeElement === $(id);
  $("swapFree").textContent = "Свободно на кошельке: " + ["POLIS", "ATLAS", "USDC"].map((n) => coins(free[n] || 0, n)).join(", ") + ". То, что лежит в Orca, сюда не входит."; for (const k of ["one", "day", "loss"]) if (!busy("lim-" + k)) $("lim-" + k).value = String(w.limits[k]).replace(".", ",");
  $("swapShow").disabled = w.busy || !!o && o.state !== "shown"; $("swapShow").textContent = w.busy ? "ГОТОВЛЮ…" : "ПОКАЗАТЬ ОБМЕН"; $("swapHalf").textContent = "взять всё: " + coins(free[from] || 0, from); if (w.note) $("swapMsg").textContent = w.note;
  const card = $("swapCard"); card.hidden = !o; if (o) {
    const row = (a, b, name) => { const r = box("div", "row"); r.append(box("span", "", a), box("b", name || "", b)); return r; }, say = { shown: o.wait > 0 ? `цена держится ещё ${Math.ceil(o.wait / 1000)} с` : "цена устарела, покажи заново", signing: "ЖДУ ПОДПИСИ В PHANTOM", sent: "ОТПРАВЛЕНО, ЖДУ ОТВЕТА СЕТИ", lost: "НЕ ЗНАЮ, УШЛО ЛИ. Спрашиваю сеть, новый обмен пока не начать" }[o.state];
    $("swapRows").replaceChildren(row("Отдаёшь", coins(o.give, o.from) + " (" + usd(o.value) + ")"), row("Получишь примерно", coins(o.get, o.to), "good"), row("Не меньше, иначе обмена не будет", coins(o.min, o.to)), row("Теряется на обмене", num(o.loss, 2) + "%"), row("Плата сети", num(o.sol, 6) + " SOL"), row("Останется на комиссии", num(o.left, 4) + " SOL"), row("Через", o.route || "Jupiter"), row("Сейчас", say)); $("swapSign").hidden = o.state !== "shown"; $("swapSign").disabled = signing || !(o.wait > 0); $("swapNo").hidden = o.state !== "shown";
  }
  const v = JSON.stringify(w.list); if ($("swapList").dataset.v === v) return; $("swapList").dataset.v = v;
  $("swapList").replaceChildren(...(w.list.length ? [box("b", "", "ЖУРНАЛ НАСТОЯЩИХ ОБМЕНОВ")] : []), ...w.list.map((x) => box("p", x.state === "done" ? "" : "bad", new Date(x.t).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " · " + (x.state === "done" ? `отдал ${coins(x.gave, x.from)}, получил ${coins(x.got, x.to)}; обещано ${coins(x.get, x.to)} (${x.got >= x.get ? "+" : "−"}${num(Math.abs(x.got / x.get - 1) * 100, 2)}%), сеть ${num(x.sol, 6)} SOL` : `${coins(x.give, x.from)} → ${x.to}: не прошёл`))));
}
const sayWhy = (e) => /reject|denied|cancel|declin/i.test((e?.message || "") + (e?.name || "")) || e?.code === 4001;
async function signSwap() {
  const o = real?.swap?.order; if (!o || signing) return; const w = phantom(); if (!w) { $("swapMsg").textContent = "Phantom на этой странице не виден. Открой её в том браузере, где он стоит, и разблокируй его"; return; }
  signing = true; $("swapSign").disabled = true; $("swapMsg").textContent = "Открываю Phantom…"; let given = false;
  try {
    const { accounts } = await w.features["standard:connect"].connect(), account = accounts?.[0] || w.accounts?.[0]; if (!account) throw Error("Phantom не дал адрес");
    const r = await askSwap({ do: "swap-sign", id: o.id, account: account.address }); if (!r?.tx) return; given = true; $("swapMsg").textContent = "Проверь в окне Phantom те же числа и подпиши, или откажись";
    const [{ signature }] = await w.features["solana:signAndSendTransaction"].signAndSendTransaction({ account, chain: "solana:mainnet", transaction: Uint8Array.from(atob(r.tx), (c) => c.charCodeAt(0)) });
    $("swapMsg").textContent = "Подписано, жду ответа сети"; await askSwap({ do: "swap-sent", id: o.id, signature: typeof signature === "string" ? signature : base58(signature) });
  } catch (e) { const no = sayWhy(e); if (given) await askSwap({ do: "swap-no", id: o.id, sure: no }); $("swapMsg").textContent = no ? "Ты отказался, ничего не ушло" : given ? "Phantom не ответил ясно. Спрашиваю сеть, ушло ли" : "Phantom: " + (e?.message || "не открылся"); } finally { signing = false; }
}
async function askSwap(body) { try { const r = await fetch("/api/solana", { method: "POST", headers: { "content-type": "application/json", "x-trobot": token }, body: JSON.stringify(body) }), j = await r.json(); if (r.status === 403) { location.reload(); return null; } if (!r.ok) { $("swapMsg").textContent = j.error; return null; } draw(j); return j; } catch { $("swapMsg").textContent = "Бот не отвечает"; return null; } }
$("swapForm").onsubmit = async (e) => { e.preventDefault(); $("swapMsg").textContent = "Готовлю и репетирую в сети, ничего не отправляю…"; if (await askSwap({ do: "swap-show", from: $("swapFrom").value, to: $("swapTo").value, amount: typed("swapSum") })) $("swapMsg").textContent = "Готово. Проверь числа"; };
$("swapFrom").onchange = () => { if ($("swapTo").value === $("swapFrom").value) $("swapTo").value = $("swapFrom").value === "ATLAS" ? "POLIS" : "ATLAS"; if (real?.swap) drawSwap(real); };
$("swapTo").onchange = () => { if ($("swapTo").value === $("swapFrom").value) $("swapFrom").value = $("swapTo").value === "ATLAS" ? "POLIS" : "ATLAS"; if (real?.swap) drawSwap(real); };
$("swapHalf").onclick = () => { const x = real?.purse?.[$("swapFrom").value] || 0; $("swapSum").value = String(x).replace(".", ","); };
$("swapSign").onclick = signSwap; $("swapNo").onclick = () => real?.swap?.order && askSwap({ do: "swap-no", id: real.swap.order.id });
for (const k of ["one", "day", "loss"]) $("lim-" + k).onchange = () => { $("lim-" + k).blur(); askSwap({ do: "swap-limits", limits: { [k]: typed("lim-" + k) } }); };
