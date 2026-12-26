"use strict";
/* Under the chart of ATLAS and POLIS: above, what the dollars put in are worth, against simply holding; below, how many
   times more tokens these dollars are. Where the ground is green, all waits in dollars. */
function drawTrack(list, s) {
  const el = $("track"), w = s.couple; el.hidden = !w; if (!w) return; const { g, W, H } = sized(el);
  if (!w.dollars || !list || list.length < 2) { g.fillStyle = COLOR.text; g.fillText(w.dollars ? "…" : "Здесь будет видно, сколько стоят деньги и сколько стало монет. Нажми СТАРТ", 14, 22); return; }
  const right = W - 74, mid = Math.round(H * 0.6), X = (t) => (t - list[0][0]) / (list.at(-1)[0] - list[0][0] || 1) * right;
  // Where it waited in dollars.
  g.fillStyle = "#0c3a22"; list.forEach((p, i) => { if (p[3] && i) g.fillRect(X(list[i - 1][0]), 0, Math.max(1, X(p[0]) - X(list[i - 1][0])) + 0.5, H - 18); });
  const panel = (top, bottom, lines, mark, name, left) => {
    const all = lines.flatMap((l) => l.v).filter((x) => x > 0), lo = Math.log(Math.min(...all, mark)), hi = Math.log(Math.max(...all, mark)), span = hi - lo || 1, Y = (x) => bottom - 6 - (Math.log(Math.max(x, 1e-9)) - lo) / span * (bottom - top - 34);
    for (let k = Math.ceil(lo / Math.LN10); k <= hi / Math.LN10; k += 1) { const y = Y(10 ** k); g.fillStyle = COLOR.grid; g.fillRect(0, Math.round(y), right, 1); g.fillStyle = COLOR.text; g.fillText(name(10 ** k), right + 6, y); }
    g.strokeStyle = "#e8dfae"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, Y(mark)); g.lineTo(right, Y(mark)); g.stroke(); g.setLineDash([]);
    for (const l of lines) { g.strokeStyle = l.color; g.lineWidth = l.wide || 2; g.beginPath(); l.v.forEach((x, i) => i ? g.lineTo(X(list[i][0]), Y(x)) : g.moveTo(X(list[i][0]), Y(x))); g.stroke(); g.lineWidth = 1; }
    let at = 8; for (const [text, color] of left) { g.fillStyle = "#061014cc"; g.fillRect(at - 3, top + 3, g.measureText(text).width + 6, 17); g.fillStyle = color; g.fillText(text, at, top + 12); at += g.measureText(text).width + 16; }
  };
  const cash = (x) => "$" + (x >= 1000 ? num(x, 0) : x >= 1 ? num(x, x < 10 ? 2 : 0) : x.toPrecision(2).replace(".", ","));
  panel(0, mid, [{ v: list.map((p) => p[2]), color: "#8a7a6a" }, { v: list.map((p) => p[1]), color: COLOR.up, wide: 2.5 }], w.dollars, cash, [["ДОЛЛАРЫ", COLOR.bright], ["у нас " + cash(w.now), COLOR.up], ["просто держать " + cash(w.hold), "#c0ad97"], ["вложили " + cash(w.dollars), COLOR.bright]]);
  g.fillStyle = "#1c4a47"; g.fillRect(0, mid, W, 2); panel(mid, H - 18, [{ v: list.map((p) => p[1] / p[2]), color: COLOR.ma, wide: 2.5 }], 1, (x) => "×" + (x >= 1 ? num(x, 0) : num(x, 2)), [["МОНЕТ на эти деньги", COLOR.bright], ["×" + num(w.times, w.times < 10 ? 2 : 0) + " к тому, что было", COLOR.ma]]);
  g.fillStyle = COLOR.text; let last = -99; list.forEach((p, i) => { const y = new Date(p[0]).getUTCFullYear(); if (i && y !== new Date(list[i - 1][0]).getUTCFullYear() && X(p[0]) - last > 40) { last = X(p[0]); g.fillStyle = COLOR.grid; g.fillRect(last, 0, 1, H - 18); g.fillStyle = COLOR.text; g.fillText(String(y), last + 3, H - 8); } });
}
