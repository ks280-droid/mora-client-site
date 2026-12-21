// SVG charts as strings, so the page and the PDF draw the same pictures. Plain hex colours: the PDF can't read CSS.
window.RS = window.RS || {};
(() => {
  const C = { ink: "#1c2b38", text: "#445361", line: "#d8e2ea", blue: "#3f6f92", risk: "#f39a33", band: "#fdebd3", save: "#3f6f92" };
  const clock = (h) => { h %= 24; return h === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12} ${h < 12 ? "a.m." : "p.m."}`; };
  /** [20,21,22] -> "7 to 10 p.m." */
  const windows = (hes) => {
    const w = []; for (const h of hes) { const l = w[w.length - 1]; if (l && h === l[1] + 1) l[1] = h; else w.push([h, h]); }
    const t = w.map(([a, b]) => { const s = clock(a - 1), e = clock(b); return `${s.slice(-4) === e.slice(-4) && /m\.$/.test(s) ? s.slice(0, -5) : s} to ${e}`; });
    return t.length > 1 ? t.slice(0, -1).join(", ") + " and " + t[t.length - 1] : t[0] || "";
  };
  const step = (max) => { const p = 10 ** Math.floor(Math.log10(max / 3)); return [1, 2, 5, 10].map((k) => k * p).find((s) => max / s <= 4) || 10 * p; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 14}" fill="${o.fill || C.text}" text-anchor="${o.a || "start"}"${o.b ? ' font-weight="bold"' : ""}>${esc(s)}</text>`;

  function panel(vals, o) {
    const { W, L, top, h, risk, title, fmt, fill } = o, w = (W - L) / 24, max = Math.max(...vals, 0.001), st = step(max), cap = Math.ceil(max / st) * st, y = (v) => top + h * (1 - Math.max(0, v) / cap);
    let g = T(0, top - 14, title, { b: 1, fill: C.ink, size: 15 });
    for (const r of risk) g += `<rect x="${L + (r - 1) * w}" y="${top}" width="${w + 0.5}" height="${h}" fill="${C.band}"/>`;
    for (let i = 0; i * st <= cap + 1e-9; i++) g += `<line x1="${L}" x2="${W}" y1="${y(i * st)}" y2="${y(i * st)}" stroke="${C.line}" stroke-width="1"/>` + T(L - 10, y(i * st) + 5, fmt(i * st), { a: "end", size: 13 });
    vals.forEach((v, i) => { g += `<rect x="${L + i * w + 4}" y="${y(v)}" width="${w - 8}" height="${top + h - y(v)}" fill="${risk.includes(i + 1) ? C.risk : fill}"${o.tip ? ` data-tip="${esc(o.tip(i))}"` : ""}/>`; });
    return g;
  }
  const axis = (W, L, y) => [0, 6, 12, 18].map((h) => T(L + (h * (W - L)) / 24, y, clock(h), { size: 13 })).join("") + T(W, y, "midnight", { a: "end", size: 13 });
  const svg = (W, H, label, g) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">${g}</svg>`;

  /** Average day: usage above price, risk hours in orange. */
  function day(m) {
    const W = 1000, L = 62, tip = (i) => `${clock(i)} to ${clock(i + 1)}: ${Math.round(m.kw[i]).toLocaleString("en-US")} kW, ${(m.px[i] / 10).toFixed(1)}¢ per kWh${m.risk.includes(i + 1) ? " (risk hour)" : ""}`;
    return svg(W, 430, "Average usage and price for each hour of the day",
      panel(m.kw, { W, L, top: 34, h: 145, risk: m.risk, title: "Your usage, kW", fmt: (v) => v.toLocaleString("en-US"), fill: C.blue, tip }) +
      panel(m.px.map((v) => v / 10), { W, L, top: 232, h: 145, risk: m.risk, title: "Price of power, cents per kWh", fmt: (v) => `${+v.toFixed(2)}¢`, fill: "#8fb1c7", tip }) + axis(W, L, 400));
  }
  function price(px) {
    const W = 560, L = 44, hi = px.map((v, i) => [v, i + 1]).sort((a, b) => b[0] - a[0]).slice(0, 4).map((x) => x[1]);
    return svg(W, 285, "Average price of power for each hour of the day", panel(px.map((v) => v / 10), { W, L, top: 30, h: 215, risk: hi, title: "Average price, cents per kWh", fmt: (v) => `${v}¢`, fill: "#8fb1c7", tip: (i) => `${clock(i)} to ${clock(i + 1)}: ${(px[i] / 10).toFixed(1)}¢ per kWh` }) + axis(W, L, 268));
  }
  /** Two bars: what the moved load cost, and what it would have cost. */
  function compare(before, after, usd) {
    const W = 1000, max = Math.max(before, after, 1), X = 0, full = 760, bar = (y, v, label, fill) => { const w = Math.max(3, (full * Math.max(0, v)) / max); return T(X, y, label, { size: 17, fill: C.ink }) + `<rect x="${X}" y="${y + 12}" width="${w}" height="46" fill="${fill}"/>` + T(w + 16, y + 44, usd(v), { size: 26, b: 1, fill: C.ink }); };
    return svg(W, 178, `Cost of the load you move: ${usd(before)} as used, ${usd(after)} after moving`, bar(20, before, "In the risk hours, as you used it", C.risk) + bar(112, after, "Moved to cheaper hours the same day", C.blue));
  }
  RS.charts = { day, price, compare, clock, windows, esc, C };
})();
