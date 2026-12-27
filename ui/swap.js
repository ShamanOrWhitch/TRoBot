"use strict";
/* All in a room of its own: Phantom nails the names phantom and solana to the page, and a script that takes one of them at the
   top does not start at all (27.12.2026: the button did nothing). Only drawSwap goes out. */
(() => {
/* The window of a real exchange. The bot prepares and shows; Phantom asks the owner and signs. This page never sees a key.
   Phantom is found the common way of the wallets of Solana (Wallet Standard): it takes the record as bytes. */
let real = null;   // what the bot has said last
const wallets = [], walletApi = { register: (...l) => { wallets.push(...l); setTimeout(wake, 0); return () => {}; }, get: () => wallets, on: () => () => {} };
addEventListener("wallet-standard:register-wallet", (e) => { try { e.detail(walletApi); } catch { /* a foreign wallet with its own ways */ } });
const phantom = () => wallets.find((w) => w.name === "Phantom" && w.features?.["standard:connect"] && w.features["solana:signAndSendTransaction"]);
/* The wallet of the page: connected or not, and is it the one the bot looks at. The first time Phantom asks the owner; after
   that it is remembered by Phantom itself, and only "disconnect" makes it forget. */
const Wallet = { account: null, busy: false, tried: false, error: "", installed: () => !!phantom() };
const short = (a) => a.slice(0, 4) + "…" + a.slice(-4);
async function wake() {
  const w = phantom(); if (!w || Wallet.tried) { drawWallet(); return; } Wallet.tried = true;
  w.features["standard:events"]?.on?.("change", (x) => { if (x.accounts) { Wallet.account = x.accounts[0] || null; drawWallet(); } });
  try { const r = await w.features["standard:connect"].connect({ silent: true }); Wallet.account = r?.accounts?.[0] || null; } catch { /* not connected before */ } drawWallet();
}
async function connectWallet() {
  const w = phantom(); if (!w || Wallet.busy && Date.now() - Wallet.busy < 12000) { drawWallet(); return null; } const mine = Wallet.busy = Date.now(); Wallet.error = ""; drawWallet();
  try { const r = await w.features["standard:connect"].connect(); Wallet.account = r?.accounts?.[0] || w.accounts?.[0] || null; if (!Wallet.account) Wallet.error = "Phantom не дал адрес"; else if (real && !real.address) await askSwap({ do: "address", address: Wallet.account.address }); }
  catch (e) { Wallet.error = sayWhy(e) ? "Ты отказался подключать" : "Phantom не открылся. Разблокируй его и нажми ещё раз"; } finally { if (Wallet.busy === mine) Wallet.busy = false; drawWallet(); } return Wallet.account;
}
function drawWallet() {
  const here = phantom(), a = Wallet.account, same = a && real?.address === short(a.address), bar = $("walletBar"), go = $("walletGo"), say = (cls, text, help, key, on = true) => { bar.className = cls; $("walletSay").textContent = text; $("walletHelp").textContent = help; go.hidden = !key; if (key && go.textContent !== key) go.textContent = key; go.disabled = !on; }; $("walletOff").hidden = !a || !here?.features["standard:disconnect"];
  if (!here) say("odd", "Phantom не виден", "Открой эту страницу в Brave, где стоит Phantom. Если он там: в меню расширений разреши ему работать на этом сайте и обнови страницу.", "ОБНОВИТЬ СТРАНИЦУ");
  else if (Wallet.busy && Date.now() - Wallet.busy >= 12000) say("odd", "Phantom ждёт тебя, но окно спряталось", "Нажми на значок Phantom справа от адреса страницы (или на значок-пазл), введи там свой пароль и разреши подключение.", "ПОЗВАТЬ ЕЩЁ РАЗ");
  else if (Wallet.busy) say("", "Жду тебя в окне Phantom", "Окно могло открыться справа вверху, у значка расширений.", "ЖДУ…", false);
  else if (!a) say(Wallet.error ? "odd" : "", Wallet.error || "Кошелёк не подключён", "Подключение только показывает боту адрес. Деньги без твоей подписи не двигаются.", "ПОДКЛЮЧИТЬ PHANTOM");
  else if (!real?.address) say("", "Подключён " + short(a.address), "Бот ещё не смотрит этот кошелёк.", "СМОТРЕТЬ ЭТОТ КОШЕЛЁК");
  else if (!same) say("odd", "В Phantom другой кошелёк: " + short(a.address), "Бот смотрит " + real.address + ". Переключи счёт в Phantom или смотри этот.", "СМОТРЕТЬ ЭТОТ КОШЕЛЁК", !real.swap?.order || real.swap.order.state === "shown");
  else say("good", "Кошелёк подключён: " + short(a.address), "Запросы на подпись приходят только после твоей кнопки ниже.", "");
}
$("walletGo").onclick = () => { if (!phantom()) location.reload(); else if (Wallet.account && real && real.address !== short(Wallet.account.address)) askSwap({ do: "address", address: Wallet.account.address }).then(drawWallet); else connectWallet(); };
$("walletOff").onclick = async () => { try { await phantom()?.features["standard:disconnect"]?.disconnect(); } catch { /* it forgets anyway */ } Wallet.account = null; Wallet.error = ""; drawWallet(); };
const SIGNS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes) { let n = 0n, s = ""; for (const b of bytes) n = n * 256n + BigInt(b); while (n) { s = SIGNS[Number(n % 58n)] + s; n /= 58n; } for (const b of bytes) { if (b) break; s = "1" + s; } return s; }
const coins = (x, name) => num(x, x >= 1000 ? 0 : x >= 1 ? 2 : 6) + " " + name;
let signing = false;
function drawSwap(s) {
  real = s; drawWallet(); drawCabinet(s);   const w = s.swap; $("swapWin").hidden = !w || !s.address; if (!w || !s.address) return; const free = s.purse || {}, o = w.order, from = $("swapFrom").value, busy = (id) => document.activeElement === $(id);
  $("swapFree").textContent = "Свободно на кошельке: " + ["POLIS", "ATLAS", "USDC"].map((n) => coins(free[n] || 0, n)).join(", ") + ". То, что лежит в Orca, сюда не входит."; for (const k of ["one", "day", "loss"]) if (!busy("lim-" + k)) $("lim-" + k).value = String(w.limits[k]).replace(".", ",");
  $("swapShow").disabled = w.busy || !!o && o.state !== "shown"; $("swapShow").textContent = w.busy ? "ГОТОВЛЮ…" : "ПОКАЗАТЬ ОБМЕН"; $("swapHalf").textContent = "взять всё: " + coins(free[from] || 0, from); if (w.note) $("swapMsg").textContent = w.note;
  const card = $("swapCard"); card.hidden = !o; if (o) {
    const row = (a, b, name) => { const r = box("div", "row"); r.append(box("span", "", a), box("b", name || "", b)); return r; }, say = { shown: o.wait > 0 ? `цена держится ещё ${Math.ceil(o.wait / 1000)} с` : "цена устарела, покажи заново", signing: "ЖДУ ПОДПИСИ В PHANTOM", sent: "ОТПРАВЛЕНО, ЖДУ ОТВЕТА СЕТИ", lost: "НЕ ЗНАЮ, УШЛО ЛИ. Спрашиваю сеть, новый обмен пока не начать" }[o.state];
    $("swapRows").replaceChildren(row("Отдаёшь", coins(o.give, o.from) + " (" + usd(o.value) + ")"), row("Получишь примерно", coins(o.get, o.to), "good"), row("Не меньше, иначе обмена не будет", coins(o.min, o.to)), row("Теряется на обмене", num(o.loss, 2) + "%"), row("Плата сети", num(o.sol, 6) + " SOL"), row("Останется на комиссии", num(o.left, 4) + " SOL"), row("Через", o.route || "Jupiter"), row("Сейчас", say)); $("swapSign").textContent = Wallet.account ? "ПОДПИСАТЬ В PHANTOM" : "ПОДКЛЮЧИТЬ PHANTOM"; $("swapSign").hidden = o.state !== "shown"; $("swapSign").disabled = signing || !(o.wait > 0); $("swapNo").hidden = o.state !== "shown";
  }
  const v = JSON.stringify(w.list); if ($("swapList").dataset.v === v) return; $("swapList").dataset.v = v;
  $("swapList").replaceChildren(...(w.list.length ? [box("b", "", "ЖУРНАЛ НАСТОЯЩИХ ОБМЕНОВ")] : []), ...w.list.map((x) => box("p", x.state === "done" ? "" : "bad", new Date(x.t).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " · " + (x.state === "done" ? `отдал ${coins(x.gave, x.from)}, получил ${coins(x.got, x.to)}; обещано ${coins(x.get, x.to)} (${x.got >= x.get ? "+" : "−"}${num(Math.abs(x.got / x.get - 1) * 100, 2)}%), сеть ${num(x.sol, 6)} SOL` : `${coins(x.give, x.from)} → ${x.to}: не прошёл`))));
}
/* What the bot would do now with the free tokens, by the settings copied from the play account. One key does all: the exchange is
   prepared and rehearsed, and the request goes to Phantom at once; the numbers stand on the card meanwhile. */
const WAYNAME = { hold: "ДЕРЖИ", auto: "АВТОПИЛОТ", wide: "ШИРОКИЙ ХОД", limit: "У ПРЕДЕЛА", swing: "МЕЛКИЕ КАЧЕЛИ", range: "БОКОВИК", up: "ВВЕРХ", down: "ВНИЗ", contra: "ПРОТИВ ТОЛПЫ", break: "ПРОБОЙ", figure: "ФИГУРЫ", knife: "НОЖИ" };
let going = false; const title = document.title;
function drawCabinet(s) {
  const x = s.cabinet, w = Wallet.account && s.address === short(Wallet.account.address); $("cab").hidden = !s.address; if (!x) return; const c = x.config, o = s.swap?.order, open = o && o.state !== "shown", ready = !!x.from;
  $("cabWay").textContent = c ? `${WAYNAME[c.mode] || c.mode}, шаг ${num(c.step * 100, 0)}%, перенесено ${new Date(c.at).toLocaleDateString("ru-RU")}` : ""; $("cabCashBox").hidden = !c; if (c) $("cabCash").checked = c.cash; $("cabCopy").textContent = c ? "ПЕРЕНЕСТИ ЗАНОВО" : "ПЕРЕНЕСТИ НАСТРОЙКИ С УЧЕБНОГО"; $("cabCopy").classList.toggle("big", !c);
  $("cabSay").textContent = !c ? "Настройки ещё не перенесены. Нажми кнопку: возьму режим и шаг из ОФЛАЙНА и скажу, что сделал бы сейчас с твоими свободными монетами." : (x.parts ? `Свободно на ${usd(x.all)}. По этим настройкам сейчас надо держать: POLIS ${num(x.parts[0] * 100, 0)}%, ATLAS ${num(x.parts[1] * 100, 0)}%${x.parts[2] ? `, USDC ${num(x.parts[2] * 100, 0)}%` : ""}. ` : "") + (ready ? `Поменять ${coins(x.amount, x.from)} (${usd(x.value)}) на ${x.to}.` + (x.rest > 0.05 ? ` Ещё ${usd(x.rest)} потом: на один обмен стоит предел.` : "") : x.why || "");
  const go = $("cabGo"); go.hidden = !c || !ready && !open; go.disabled = going || !!open; go.textContent = open ? "ЖДУ ОТВЕТА СЕТИ…" : going ? "ГОТОВЛЮ, ЖДИ ОКНО PHANTOM…" : w ? `ПРИСЛАТЬ ЗАПРОС В PHANTOM: ${coins(x.amount || 0, x.from || "")} → ${x.to || ""}` : "СНАЧАЛА ПОДКЛЮЧИ PHANTOM"; document.title = ready && !open ? "● ЕСТЬ ОБМЕН · " + title : title;
}
async function request(from, to, amount) {
  if (going || signing) return; going = true; $("cabMsg").textContent = "Готовлю обмен и репетирую в сети…"; if (real) drawCabinet(real);
  try { if (!Wallet.account && !await connectWallet()) { $("cabMsg").textContent = Wallet.error || "Кошелёк не подключён"; return; } if (!await askSwap({ do: "swap-show", from, to, amount })) { $("cabMsg").textContent = $("swapMsg").textContent; return; } $("cabMsg").textContent = "Запрос отправлен в Phantom. Окно не видно? Нажми на его значок справа от адреса страницы."; await signSwap(); $("cabMsg").textContent = $("swapMsg").textContent; } finally { going = false; if (real) drawCabinet(real); }
}
$("cabGo").onclick = () => { const x = real?.cabinet; if (!(Wallet.account && real.address === short(Wallet.account.address))) { connectWallet(); return; } if (x?.from) request(x.from, x.to, x.amount); };
$("cabCopy").onclick = async () => { if (await askSwap({ do: "cabinet-copy" })) $("cabMsg").textContent = "Перенёс режим и шаг. Продажа обеих в USDC здесь выключена, включи галочкой, если хочешь"; else $("cabMsg").textContent = $("swapMsg").textContent; };
$("cabCash").onchange = () => askSwap({ do: "cabinet-set", cash: $("cabCash").checked });
/* From the time machine: the settings are copied and the cabinet is opened. */
window.toCabinet = async () => { document.querySelector("[data-place=solana]").click(); await askSwap({ do: "cabinet-copy" }); $("cabMsg").textContent = "Настройки перенесены из ОФЛАЙНА"; scrollTo(0, 0); };
const sayWhy = (e) => /reject|denied|cancel|declin/i.test((e?.message || "") + (e?.name || "")) || e?.code === 4001;
async function signSwap() {
  const o = real?.swap?.order; if (!o || signing) return; const w = phantom(); if (!w) { $("swapMsg").textContent = "Phantom не виден, смотри подсказку наверху"; return; }
  // The first press only connects: the numbers are read again, then signed.
  if (!Wallet.account) { $("swapMsg").textContent = "Подключаю…"; $("swapMsg").textContent = await connectWallet() ? "Подключено. Проверь числа и нажми ПОДПИСАТЬ" : Wallet.error; if (real) drawSwap(real); return; }
  signing = true; $("swapSign").disabled = true; $("swapMsg").textContent = "Открываю Phantom…"; let given = false;
  try {
    const account = Wallet.account;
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
dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: walletApi }));
setTimeout(wake, 0);
window.drawSwap = drawSwap;
})();
