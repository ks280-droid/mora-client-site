// A made-up factory for "Try a sample". Same file layout as Smart Meter Texas; no real customer data.
// The meter number is left blank, so a filled-in template never carries an invented one.
window.RS = window.RS || {};
RS.sample = {
  header: "ESIID,USAGE_DATE,REVISION_DATE,USAGE_START_TIME,USAGE_END_TIME,USAGE_KWH,ESTIMATED_ACTUAL,CONSUMPTION_SURPLUSGENERATION",
  /** CSV text from one date to another (YYYY-MM-DD, end not included). */
  csv(from = "2025-12-01", to = "2026-12-01") {
    const out = [this.header], p2 = (n) => String(n).padStart(2, "0"), us = (d) => `${p2(d.getUTCMonth() + 1)}/${p2(d.getUTCDate())}/${d.getUTCFullYear()}`;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = Date.parse(from); t < Date.parse(to); t += 86400000) {
      const d = new Date(t), next = us(new Date(t + 86400000)), wd = d.getUTCDay(), hot = Math.max(0, Math.sin(((d.getUTCMonth() + d.getUTCDate() / 31 - 3) / 12) * 2 * Math.PI));
      const row = (q) => {
        const h = q / 4, shift = wd === 0 ? 0 : wd === 6 ? (h >= 7 && h < 14 ? 0.5 : 0) : h >= 6 && h < 22 ? 1 : 0;
        const cooling = 95 * hot * (0.55 + 0.45 * Math.max(0, Math.sin(((h - 9) / 24) * 2 * Math.PI))), kw = 120 + 230 * shift + cooling * (0.4 + 0.6 * shift) + (rnd() - 0.5) * 36;
        out.push(`,${us(d)},${next},${p2(Math.floor(h))}:${p2((q % 4) * 15)},${p2(Math.floor((q + 1) / 4) % 24)}:${p2(((q + 1) % 4) * 15)},${(kw / 4).toFixed(2)},A,Consumption`);
      };
      const { spring, fall } = RS.parse.dst(d.getUTCFullYear()), m = t / 60000;
      for (let q = 0; q < 96; q++) { if (m === spring && q >= 8 && q < 12) continue; row(q); if (m === fall && q === 7) for (let r = 4; r < 8; r++) row(r); }
    }
    return out.join("\n") + "\n";
  },
};
