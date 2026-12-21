// The PDF report, built in the browser with pdfmake.
window.RS = window.RS || {};
(() => {
  const { C } = RS.charts, c = RS.config.contact;
  /** Drawn on white first: PDF viewers show a halo around see-through edges. */
  const image = (u) => new Promise((ok, no) => { const i = new Image(); i.onerror = no; i.onload = () => { const k = document.createElement("canvas"); k.width = i.naturalWidth; k.height = i.naturalHeight; const g = k.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, k.width, k.height); g.drawImage(i, 0, 0); ok(k.toDataURL("image/png")); }; i.src = u; });
  const rule = (w = 515, color = C.line, t = 0.7) => ({ canvas: [{ type: "line", x1: 0, y1: 0, x2: w, y2: 0, lineWidth: t, lineColor: color }] });
  const lines = { hLineWidth: (i, n) => (i === 0 ? 0 : i === 1 ? 1.2 : 0.5), vLineWidth: () => 0, hLineColor: (i) => (i === 1 ? C.blue : C.line), paddingLeft: () => 0, paddingRight: () => 8, paddingTop: () => 4, paddingBottom: () => 4 };
  /** Roboto in the PDF can't be measured like the page font, so the SVG text uses the PDF's own font. */
  const pic = (s, width) => ({ svg: s.replace(/ data-tip="[^"]*"/g, ""), width });

  async function make(v) {
    await RS.parse.script("vendor/pdfmake.min.js"); await RS.parse.script("vendor/vfs_fonts.js");
    const logo = await image("img/logo.png"), H = (t) => ({ text: t, style: "h2" });
    const table = (head, rows, widths, foot, left) => ({ layout: lines, margin: [0, 6, 0, 0], table: { headerRows: 1, dontBreakRows: true, widths, body: [head.map((t, i) => ({ text: t, bold: true, color: C.ink, alignment: i && !left ? "right" : "left" })), ...rows.map((r) => r.map((t, i) => ({ text: t, alignment: i && !left ? "right" : "left" }))), ...(foot ? [foot.map((t, i) => ({ text: t, bold: true, color: C.ink, alignment: i && !left ? "right" : "left" }))] : [])] } });
    const help = { unbreakable: true, margin: [0, 10, 0, 0], table: { widths: ["*"], body: [[{ border: [false, false, false, false], fillColor: "#eff5f9", margin: [12, 6, 12, 6], stack: [{ text: "Want help acting on this?", bold: true, color: C.ink, fontSize: 12 }, `Talk to ${c.name} at ${c.company}: ${c.phone} or ${c.email}`] }]] } };
    const doc = {
      pageSize: "LETTER", pageMargins: [48, 36, 48, 50], info: { title: `Energy savings report: ${v.name}`, author: "Red Shield Consulting" },
      defaultStyle: { font: "Roboto", fontSize: 9.5, color: C.text, lineHeight: 1.25 },
      styles: { h1: { fontSize: 21, bold: true, color: C.ink, lineHeight: 1.12 }, h2: { fontSize: 13, bold: true, color: C.ink, margin: [0, 16, 0, 3] } },
      footer: (p, n) => ({ margin: [48, 14, 48, 0], fontSize: 8, columns: [{ text: `${c.company}  |  ${c.phone}  |  ${c.email}` }, { text: `Page ${p} of ${n}`, alignment: "right", width: 70 }] }),
      content: [
        { columns: [{ image: logo, width: 118 }, { alignment: "right", margin: [0, 8, 0, 0], stack: [{ text: "Energy savings report", bold: true, color: C.ink, fontSize: 11 }, v.made] }] },
        { ...rule(516, C.risk, 2), margin: [0, 12, 0, 14] },
        { text: [{ text: v.name, bold: true, color: C.ink }, v.idText ? `  |  ${v.idText}` : "", `  |  ${v.zoneText}`, `  |  ${v.period}`], margin: [0, 0, 0, 8] },
        { text: v.headline, style: "h1" }, { text: v.detail, margin: [0, 8, 0, 0], fontSize: 10.5 },
        H("What the load you move would have cost"), { ...pic(RS.charts.compare(v.before, v.after, v.usd), 370), margin: [0, 6, 0, 0] }, { text: v.rangeText, margin: [0, 4, 0, 0] },
        H(v.dayTitle), { text: v.dayText, margin: [0, 0, 0, 8] }, pic(RS.charts.day(v.month), 516),
        help,
        { ...H("Hours to avoid in the coming months"), pageBreak: "before", margin: [0, 0, 0, 3] },
        table(["Month", "Level", "Hours to avoid", "Highest chance of a grid emergency"], v.plan.map((o) => [o.name, o.level, o.avoid, o.chance]), [90, 60, "*", "auto"], null, true),
        ...(v.stress ? [{ text: v.stress, margin: [0, 7, 0, 0] }] : []),
        ...(v.sites ? [H("By site"), table(v.sites.head, v.sites.rows, ["*", "auto", "auto", "auto", "auto"])] : []),
        H("Month by month"), table(v.table.head, v.table.rows, ["*", "auto", "auto", "auto", "auto", "auto"], v.table.foot),
        { unbreakable: true, stack: [H("How we worked this out"), { ol: v.method, margin: [0, 2, 0, 0] }, { text: v.caveat, margin: [0, 8, 0, 0] }, ...(v.notes.length ? [{ text: "About your data: " + v.notes.join(" "), margin: [0, 6, 0, 0] }] : [])] },
      ],
    };
    return pdfMake.createPdf(doc);
  }
  RS.report = { make };
})();
