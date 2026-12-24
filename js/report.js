// The PDF report, built in the browser with pdfmake.
window.RS = window.RS || {};
(() => {
  const { C } = RS.charts, c = RS.config.contact;
  /** Drawn on white first: PDF viewers show a halo around see-through edges. */
  const image = (u) => new Promise((ok, no) => { const i = new Image(); i.onerror = no; i.onload = () => { const k = document.createElement("canvas"); k.width = i.naturalWidth; k.height = i.naturalHeight; const g = k.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, k.width, k.height); g.drawImage(i, 0, 0); ok(k.toDataURL("image/png")); }; i.src = u; });
  const rule = (w = 515, color = C.line, t = 0.7) => ({ canvas: [{ type: "line", x1: 0, y1: 0, x2: w, y2: 0, lineWidth: t, lineColor: color }] });
  const lines = { hLineWidth: (i, n) => (i === 0 ? 0 : i === 1 ? 1.2 : 0.5), vLineWidth: () => 0, hLineColor: (i) => (i === 1 ? C.blue : C.line), paddingLeft: () => 0, paddingRight: () => 8, paddingTop: () => 1.5, paddingBottom: () => 1.5 };
  const b64 = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u); const a = new Uint8Array(await r.arrayBuffer()); let t = ""; for (let i = 0; i < a.length; i += 8192) t += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(t); };
  /** The site's own lettering. It only holds Latin letters, so a site name in another script uses Roboto throughout. */
  async function fonts(latin) {
    if (!latin) { await RS.parse.script("vendor/vfs_fonts.js"); return { Text: { normal: "Roboto-Regular.ttf", bold: "Roboto-Medium.ttf" }, Head: { bold: "Roboto-Medium.ttf" } }; }
    const f = ["SourceSans3-400.ttf", "SourceSans3-600.ttf", "BarlowCondensed-600.ttf"], d = await Promise.all(f.map((x) => b64("vendor/" + x)));
    pdfMake.vfs = { ...pdfMake.vfs, ...Object.fromEntries(f.map((x, i) => [x, d[i]])) };
    return { Text: { normal: f[0], bold: f[1] }, Head: { bold: f[2] } };
  }
  const pic = (s, width) => ({ svg: s.replace(/ data-tip="[^"]*"/g, ""), width });

  async function make(v) {
    await RS.parse.script("vendor/pdfmake.min.js");
    const face = await fonts(/^[\x20-\xff\u2010-\u2026]*$/.test(v.name + v.notes.join("")));
    const logo = await image("img/logo.png"), H = (t) => ({ text: t, style: "h2" });
    const table = (head, rows, widths, foot, left, fontSize = 10) => ({ layout: lines, fontSize, margin: [0, 6, 0, 0], table: { headerRows: 1, dontBreakRows: true, widths, body: [head.map((t, i) => ({ text: t, bold: true, color: C.ink, alignment: i && !left ? "right" : "left" })), ...rows.map((r) => r.map((t, i) => ({ text: t, noWrap: !i, alignment: i && !left ? "right" : "left" }))), ...(foot ? [foot.map((t, i) => ({ text: t, bold: true, color: C.ink, alignment: i && !left ? "right" : "left" }))] : [])] } });
    const tight = v.years || v.coverage; // a table or a warning above the charts: smaller charts keep page 1 to one page
    const help = { unbreakable: true, margin: [0, tight ? 5 : 10, 0, 0], table: { widths: ["*"], body: [[{ border: [false, false, false, false], fillColor: "#f1f4f6", margin: [12, 6, 12, 6], stack: [{ text: "Review these results with us", bold: true, color: C.ink, fontSize: 12 }, `${c.name}, ${c.company}: ${c.phone} or ${c.email}`] }]] } };
    const doc = {
      pageSize: "LETTER", pageMargins: [48, 30, 48, 38], info: { title: `Usage analysis: ${v.name}`, author: "Red Shield Consulting" },
      defaultStyle: { font: "Text", fontSize: 10, color: C.text, lineHeight: 1.05 },
      styles: { h1: { font: "Head", fontSize: 25, bold: true, color: C.ink, lineHeight: 1.12 }, h2: { font: "Head", fontSize: 16, bold: true, color: C.ink, margin: [0, 9, 0, 3] } },
      footer: (p, n) => ({ margin: [48, 10, 48, 0], fontSize: 8, columns: [{ text: `${c.company}  |  ${c.phone}  |  ${c.email}` }, { text: `Page ${p} of ${n}`, alignment: "right", width: 70 }] }),
      content: [
        { columns: [{ image: logo, width: 118 }, { alignment: "right", margin: [0, 8, 0, 0], stack: [{ text: "Usage analysis report", bold: true, color: C.ink, fontSize: 11 }, v.made] }] },
        { ...rule(516, C.ink, 1.2), margin: [0, 12, 0, 14] },
        { text: [{ text: v.name, bold: true, color: C.ink }, v.idText ? ` · ${v.idText}` : "", ` · ${v.zoneText}`, ` · ${v.period}`, v.sample ? " · Made-up usage, actual market prices" : ""], margin: [0, 0, 0, 8] },
        { text: v.headline, style: "h1" }, { text: v.detail + " Average price: " + v.averagePrice + ".", margin: [0, 8, 0, 0], fontSize: 10.5 },
        ...(v.coverage ? [{ margin: [0, 8, 0, 0], table: { widths: ["*"], body: [[{ border: [false, false, false, false], fillColor: "#fbf7ec", margin: [10, 5, 10, 5], text: v.coverage, color: C.ink }]] } }] : []),
        ...(v.years ? [table(v.years.head, v.years.rows, ["*", "auto", "auto", "auto"], v.years.foot)] : []),
        H(v.costTitle), { ...pic(RS.charts.compare(v.before, v.after, v.usd), tight ? 365 : 370), margin: [0, 6, 0, 0] }, { text: v.rangeText, margin: [0, 4, 0, 0] },
        H(v.dayTitle), { text: v.dayText, margin: [0, 0, 0, 8] }, pic(RS.charts.day(v.month), tight ? 400 : 516),
        help,
        { ...H("Upcoming hours to watch"), pageBreak: "before", margin: [0, 0, 0, 3] },
        { text: v.outlookIntro, fontSize: 9 }, { text: v.levelKey, fontSize: 9, margin: [0, 4, 0, 0] },
        table(["Month", "Level", "Hours to watch", "Highest chance of a grid emergency"], v.plan.map((o) => [o.name, o.level, o.avoid, o.chance]), [90, 60, "*", "auto"], null, true),
        ...[...new Set(v.plan.filter(o => o.tier && o.tier !== "NORMAL").map(o => o.level + ": " + o.todo))].map(text => ({ text, fontSize: 9 })),
        ...(v.stress ? [{ text: v.stress, margin: [0, 7, 0, 0] }] : []),
        H("Your peak demand"), { text: v.peakText }, { text: v.peakNote, margin: [0, 3, 0, 0], fontSize: 9 },
        ...(v.meters ? [H("Results by meter"), table(v.meters.head, v.meters.rows, ["*", 65, 65, 66, 60, 54], v.meters.foot), { text: v.meterPeaks, margin: [0, 5, 0, 0], fontSize: 9 }] : []),
        H("Results by month"), table(v.table.head, v.table.rows, ["auto", "*", 52, 54, 63, 53, 46], v.table.foot, false, 9),
        { unbreakable: true, fontSize: 9, stack: [H("Method"), { ol: v.method, margin: [0, 2, 0, 0] }, H("About these estimates"), { text: v.caveat }, ...(v.notes.length ? [{ text: "About your data: " + v.notes.join(" "), margin: [0, 6, 0, 0] }] : [])] },
      ],
    };
    return pdfMake.createPdf(doc, null, face, pdfMake.vfs);
  }
  /** The finished PDF file. pdfmake never calls back when its layout fails, so the wait is limited.
      Rejects on failure, timeout or abort; anything still running is then ignored. */
  async function blob(v, signal) {
    let timer, stop, over = false;
    const ended = new Promise((_, no) => {
      timer = setTimeout(() => no(new Error("The PDF took too long.")), RS.report.timeout);
      stop = () => no(new Error("The PDF was cancelled."));
      if (signal?.aborted) stop(); else signal?.addEventListener("abort", stop);
    });
    const work = async () => { const d = await RS.report.make(v); if (!over) return new Promise((ok) => d.getBlob(ok)); };
    try { return await Promise.race([ended, work()]); }
    finally { over = true; clearTimeout(timer); signal?.removeEventListener("abort", stop); }
  }
  RS.report = { make, blob, timeout: 30000 };
})();
