// Number and date wording, tables and the chart label. Shared by the home, market and usage analysis pages. Load after charts.js.
window.RS = window.RS || {};
(() => {
  const { esc } = RS.charts;
  const usd = (n) => (n < -0.5 ? "-" : "") + "$" + Math.abs(Math.round(n)).toLocaleString("en-US"), num = (n) => Math.round(n).toLocaleString("en-US");
  const MN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthName = (m) => `${MN[+m.slice(5) - 1]} ${m.slice(0, 4)}`, dateText = (iso) => `${MN[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}, ${iso.slice(0, 4)}`;

  // --- hover/tap label for chart bars ---
  const tip = document.createElement("div"); tip.style.cssText = "position:fixed;pointer-events:none;display:none;background:#1c2b38;color:#fff;font-size:15px;line-height:1.35;padding:6px 10px;border-radius:4px;z-index:20;max-width:280px;white-space:pre-line"; document.body.append(tip);
  const hover = (e) => { const t = e.target.closest && e.target.closest("[data-tip]"); if (!t) { tip.style.display = "none"; return; } tip.textContent = t.dataset.tip; tip.style.display = "block"; tip.style.left = Math.max(6, Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8)) + "px"; tip.style.top = Math.max(6, e.clientY - tip.offsetHeight - 12) + "px"; };
  document.addEventListener("pointermove", hover); document.addEventListener("pointerdown", hover); document.addEventListener("scroll", () => (tip.style.display = "none"), true);

  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const tbl = (t) => `<div class="scroll"><table><thead><tr>${t.head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody>${t.foot ? `<tfoot><tr>${t.foot.map((c) => `<td>${c}</td>`).join("")}</tr></tfoot>` : ""}</table></div>`;

  function save(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
  RS.ui = { usd, num, MN, monthName, dateText, cap, tbl, save };
})();
