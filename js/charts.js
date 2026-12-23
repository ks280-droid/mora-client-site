// SVG charts as strings, so the page and the PDF draw the same pictures. Plain hex colours: the PDF can't read CSS.
window.RS = window.RS || {};
(() => {
  const C = { ink: "#1c2b38", text: "#445361", line: "#d8e2ea", blue: "#34617f", risk: "#f39a33", band: "#fdebd3", save: "#34617f" };
  const clock = (h) => { h %= 24; return h === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12} ${h < 12 ? "a.m." : "p.m."}`; };
  /** [20,21,22] -> "7 to 10 p.m." */
  const windows = (hes) => {
    const w = []; for (const h of hes) { const l = w[w.length - 1]; if (l && h === l[1] + 1) l[1] = h; else w.push([h, h]); }
    const t = w.map(([a, b]) => { const s = clock(a - 1), e = clock(b); return `${s.slice(-4) === e.slice(-4) && /m\.$/.test(s) ? s.slice(0, -5) : s} to ${e}`; });
    return t.length > 1 ? t.slice(0, -1).join(", ") + " and " + t[t.length - 1] : t[0] || "";
  };
  /** 694.8 -> "695 kW"; small loads keep a decimal. */
  const load = (kw) => `${kw.toLocaleString("en-US", { maximumFractionDigits: kw < 10 ? 1 : 0 })} kW`;
  const step = (max) => { if (!max) return 1; const p = 10 ** Math.floor(Math.log10(max / 3)); return [1, 2, 5, 10].map((k) => k * p).find((s) => max / s <= 4) || 10 * p; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 14}" fill="${o.fill || C.text}" text-anchor="${o.a || "start"}"${o.b ? ' font-weight="bold"' : ""}>${esc(s)}</text>`;

  function panel(vals, o) {
    const { W, L, top, h, risk, title, fmt, fill } = o, w = (W - L) / 24, min = Math.min(...vals, 0), max = Math.max(...vals, min === 0 ? 0.001 : 0);
    const st = step(max - min), low = Math.floor(min / st), high = Math.ceil(max / st);
    const y = (v) => top + h * (high - v / st) / (high - low);
    let g = T(0, top - 14, title, { b: 1, fill: C.ink, size: 15 });
    for (const r of risk) g += `<rect x="${L + (r - 1) * w}" y="${top}" width="${w + 0.5}" height="${h}" fill="${C.band}"/>`;
    for (let i = low; i <= high; i++) g += `<line x1="${L}" x2="${W}" y1="${y(i * st)}" y2="${y(i * st)}" stroke="${C.line}" stroke-width="1"/>` + T(L - 10, y(i * st) + 5, fmt(i * st), { a: "end", size: 13 });
    vals.forEach((v, i) => { g += `<rect x="${L + i * w + 4}" y="${y(Math.max(0, v))}" width="${w - 8}" height="${Math.abs(y(0) - y(v))}" fill="${risk.includes(i + 1) ? C.risk : fill}"${o.tip ? ` data-tip="${esc(o.tip(i))}"` : ""}/>`; });
    return g;
  }
  const axis = (W, L, y) => [0, 6, 12, 18].map((h) => T(L + (h * (W - L)) / 24, y, clock(h), { size: 13 })).join("") + T(W, y, "midnight", { a: "end", size: 13 });
  const svg = (W, H, label, g) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">${g}</svg>`;

  /** Average day: usage above price, risk hours in orange. */
  function day(m) {
    const W = 1000, L = 62, tip = (i) => m.n && !m.n[i] ? `${clock(i)} to ${clock(i + 1)}: no readings` : `${clock(i)} to ${clock(i + 1)}: ${load(m.kw[i])}, $${m.px[i].toFixed(2)} per MWh${m.risk.includes(i + 1) ? " (high-risk hour)" : ""}`;
    return svg(W, 430, "Average usage and price for each hour of the day",
      panel(m.kw, { W, L, top: 34, h: 145, risk: m.risk, title: "Average usage, kW", fmt: (v) => v.toLocaleString("en-US"), fill: C.blue, tip }) +
      panel(m.px, { W, L, top: 232, h: 145, risk: m.risk, title: "Average real-time price, $ per MWh", fmt: (v) => `$${+v.toFixed(2)}`, fill: "#8fb1c7", tip }) + axis(W, L, 400));
  }
  /** Lines over time or hour of day, drawn at the width given so text keeps its size. ticks = [[index, label]]. */
  function lines({ W, label, series, ticks, tips }) {
    const H = W < 600 ? 250 : 310, L = 46, top = 12, h = H - 44, n = series[0].vals.length, all = series.flatMap((s) => s.vals), max = Math.max(...all), min = Math.min(0, ...all), st = step(max - min), hi = Math.ceil(max / st) * st, lo = Math.floor(min / st) * st;
    const x = (i) => L + ((W - L - 6) * (i + 0.5)) / n, y = (v) => top + h * (1 - (v - lo) / (hi - lo || 1));
    let g = "";
    for (let v = lo; v <= hi + 1e-9; v += st) g += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? "#8499a8" : C.line}" stroke-width="1"/>` + T(L - 8, y(v) + 5, `$${v}`, { a: "end", size: 13 });
    for (const [i, t] of ticks) g += T(x(i), H - 8, t, { size: 13, a: i === 0 ? "start" : "middle" });
    for (const s of series) g += `<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" points="${s.vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`;
    const w = (W - L - 6) / n;
    for (let i = 0; i < n; i++) g += `<rect class="hit" x="${x(i) - w / 2}" y="${top}" width="${w}" height="${h}" data-tip="${esc(tips(i))}"/>`;
    return `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>` + svg(W, H, label, g);
  }
  const STOPS = [[0, 255, 255, 255], [0.1, 253, 243, 223], [0.2, 249, 217, 140], [0.45, 242, 181, 61], [0.7, 224, 108, 108], [1, 158, 42, 42]];
  /** Chance of an emergency by month (rows, in the order given) and hour. max is shared so every heatmap uses one scale. */
  function heat(months, keys, max, short, long, print) {
    const color = (v) => { const t = v / max; let i = 1; while (i < 5 && t > STOPS[i][0]) i++; const [a, b] = [STOPS[i - 1], STOPS[i]], f = (t - a[0]) / (b[0] - a[0]); return `rgb(${[1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * f))})`; };
    return `<div class="scroll"><div class="heatmap"><span class="m"></span>${[...Array(24)].map((_, i) => `<span class="h">${i % 3 ? "" : clock(i)}</span>`).join("")}${keys.map((m) => `<span class="m">${short(m)}</span>` + months[m].eea.map((v, i) => `<span style="background:${color(v)}${v / max > 0.8 ? ";color:#fff" : ""}" data-tip="${long(m)}, ${windows([i + 1])}: ${(v * 100).toFixed(2)}% chance">${v >= print ? (v * 100 + 1e-9).toFixed(1) + "%" : ""}</span>`).join("")).join("")}</div></div>
<div class="key"><i style="background:linear-gradient(90deg,${STOPS.map(([t, ...c]) => `rgb(${c}) ${t * 100}%`).join(",")})"></i><span>Estimated chance of a grid emergency, 0% to ${(max * 100).toFixed(1)}%. Only values of ${print * 100}% or more are labeled. A blank cell does not mean zero risk.</span></div>`;
  }
  /** Two bars: what the moved load cost, and what it would have cost. */
  function compare(before, after, usd) {
    const W = 1000, max = Math.max(before, after, 1), X = 0, full = 760, bar = (y, v, label, fill) => { const w = Math.max(3, (full * Math.max(0, v)) / max); return T(X, y, label, { size: 17, fill: C.ink }) + `<rect x="${X}" y="${y + 12}" width="${w}" height="46" fill="${fill}"/>` + T(w + 16, y + 44, usd(v), { size: 26, b: 1, fill: C.ink }); };
    return svg(W, 178, `Cost of the usage you move: ${usd(before)} as used, ${usd(after)} after moving`, bar(20, before, "During high-risk hours", C.risk) + bar(112, after, "At cheaper times the same day", C.blue));
  }
  RS.charts = { load, day, lines, heat, compare, clock, windows, esc, C };
})();
