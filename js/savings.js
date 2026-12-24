// ERCOT interval pricing, savings and demand calculations.
window.RS = window.RS || {};
(() => {
  const TOP_HOURS = 3, WINDOW = 360, CAP = 5000, SPREAD = 12, FIXED = [11, 14]; // SPREAD: 15-minute intervals the moved load is shared over. FIXED: first hour of each three-hour block
  const cache = {};
  const get = (u) => cache[u] || (cache[u] = fetch(u).then((r) => { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }).catch((e) => { delete cache[u]; throw e; }));
  const risk = () => get("data/risk.json");

  /** price(utcMinute) for one zone, loading only the years needed. File: {start: UTC minute, p: $/MWh x 100}. */
  async function prices(zone, fromUtc, toUtc) {
    const have = (await risk()).price_years, y = (u) => new Date((u - 360) * 60000).getUTCFullYear(), years = have.filter(k => k >= y(fromUtc) && k <= y(toUtc));
    const files = await Promise.all(years.map(k => get(`data/prices/${zone}_${k}.json`)));
    return (u) => { for (const f of files) { const i = (u - f.start) / 15; if (i >= 0 && i < f.p.length) return f.p[i] == null ? null : f.p[i] / 100; } return null; };
  }

  /** The month's riskiest hours: up to three hour-endings with the highest emergency chance above zero.
      Ties go to the earlier hour. Used for past months and the outlook alike. */
  const topHours = (eea) => eea.map((v, i) => [v, i + 1]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, TOP_HOURS).map((x) => x[1]).sort((a, b) => a - b);

  /** Everything is worked out for moving 100% of risk-hour usage; the page multiplies by the chosen share. */
  function analyse(meter, price, months) {
    const by = {}, days = {}, readings = []; let noPrice = 0;
    for (const r of meter.readings) {
      const p = price(r.utc), date = RS.parse.wallDate(r.wall), month = date.slice(0, 7);
      if (p == null || !months[month]) { noPrice++; continue; }
      readings.push(r);
      const he = Math.floor((r.wall % 1440) / 60) + 1;
      const m = by[month] || (by[month] = { month, risk: topHours(months[month].eea), kwh: 0, cost: 0, riskKwh: 0, riskCost: 0, saved: 0, days: new Set(), kw: Array(24).fill(0), px: Array(24).fill(0), n: Array(24).fill(0) });
      m.days.add(date); m.kwh += r.kwh; m.cost += (r.kwh * p) / 1000;
      m.kw[he - 1] += r.kwh * 4; m.px[he - 1] += p; m.n[he - 1]++;
      if (!m.risk.includes(he)) continue;
      m.riskKwh += r.kwh;
      m.riskCost += (r.kwh * p) / 1000;
      const midnight = r.wall - r.wall % 1440;
      (days[date] ||= { month, midnight, src: [] }).src.push({ utc: r.utc, kwh: r.kwh, p });
    }
    const fixed = Object.fromEntries(FIXED.map((h) => [h, 0]));
    // A destination needs a market price, even if its meter reading is missing.
    // Use the same Central clock conversion as the file parser, including both fall hours.
    for (const { month, midnight, src } of Object.values(days)) {
      const rows = [], risk = by[month].risk;
      for (let hour = 0; hour < 24; hour++) {
        const wall = midnight + hour * 60;
        const first = RS.parse.toUtc(wall, false);
        if (first.kind === "skipped") continue;
        const starts = first.kind === "repeated" ? [first.utc, RS.parse.toUtc(wall, true).utc] : [first.utc];
        for (const start of starts) for (let utc = start; utc < start + 60; utc += 15) {
          const p = price(utc);
          if (p != null) rows.push({ utc, p, he: hour + 1 });
        }
      }
      const dst = rows.filter(x => !risk.includes(x.he));
      for (const s of src) {
        const near = dst.filter((x) => Math.abs(x.utc - s.utc) <= WINDOW).map((x) => x.p).sort((a, b) => a - b).slice(0, SPREAD);
        if (near.length) by[month].saved += (s.kwh * (s.p - near.reduce((a, b) => a + b, 0) / near.length)) / 1000;
      }
      for (const h of FIXED) { const t = rows.filter((x) => x.he >= h && x.he < h + 3); if (t.length) { const a = t.reduce((q, x) => q + x.p, 0) / t.length; for (const s of src) fixed[h] += (s.kwh * (s.p - a)) / 1000; } }
    }
    const list = Object.values(by).sort((a, b) => (a.month < b.month ? -1 : 1));
    for (const m of list) { m.days = m.days.size; m.kw = m.kw.map((v, i) => (m.n[i] ? v / m.n[i] : 0)); m.px = m.px.map((v, i) => (m.n[i] ? v / m.n[i] : 0)); }
    return { months: list, fixed, noPrice, total: sum(list), readings, coverage: cover(readings) };
  }
  const sum = (list) => list.reduce((t, m) => { for (const k of ["kwh", "cost", "riskKwh", "riskCost", "saved"]) t[k] += m[k]; return t; }, { kwh: 0, cost: 0, riskKwh: 0, riskCost: 0, saved: 0 });

  /** Several meters as one property. Each hour's price is averaged over the readings that exist. */
  function combine(results) {
    const by = {};
    for (const r of results) for (const m of r.months) {
      const t = by[m.month] || (by[m.month] = { month: m.month, risk: m.risk, kwh: 0, cost: 0, riskKwh: 0, riskCost: 0, saved: 0, days: 0, kw: Array(24).fill(0), px: Array(24).fill(0), n: Array(24).fill(0) });
      for (const k of ["kwh", "cost", "riskKwh", "riskCost", "saved"]) t[k] += m[k];
      t.days = Math.max(t.days, m.days);
      m.kw.forEach((v, i) => { t.kw[i] += v; t.px[i] += m.px[i] * m.n[i]; t.n[i] += m.n[i]; });
    }
    const list = Object.values(by).sort((a, b) => (a.month < b.month ? -1 : 1));
    for (const m of list) m.px = m.px.map((v, i) => (m.n[i] ? v / m.n[i] : 0));
    return { months: list, total: sum(list), noPrice: results.reduce((a, r) => a + r.noPrice, 0), fixed: Object.fromEntries(FIXED.map((h) => [h, results.reduce((a, r) => a + r.fixed[h], 0)])) };
  }

  /** Whole Central dates spanned by the priced readings, and how many quarter hours are absent from them.
      Clock-change days have 92 or 100 quarter hours, so days are measured in UTC. */
  function cover(readings) {
    if (!readings.length) return null;
    const seen = new Set(readings.map((r) => r.utc)), midnight = (w) => w - (((w % 1440) + 1440) % 1440);
    let lo = Infinity, hi = -Infinity;
    for (const r of readings) { lo = Math.min(lo, r.wall); hi = Math.max(hi, r.wall); }
    const from = midnight(lo), to = midnight(hi) + 1440; // to is not included
    let missing = 0;
    for (let u = RS.parse.toUtc(from, false).utc, end = RS.parse.toUtc(to, false).utc; u < end; u += 15) if (!seen.has(u)) missing++;
    const d = new Date(from * 60000), year = Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate()) / 60000;
    return { from, to, missing, days: (to - from) / 1440, fullYear: to >= year };
  }

  /** Why the readings can't support a yearly figure: "gaps", "short" or "dates". Empty when every meter has
      complete, priced readings for the same dates, covering at least 12 full months. */
  function shortfalls(results) {
    const c = results.map((r) => r.coverage), out = [];
    if (!c.length || c.some((x) => !x || x.missing)) out.push("gaps");
    if (c.some((x) => x && !x.fullYear)) out.push("short");
    if (c.some((x) => x && c[0] && (x.from !== c[0].from || x.to !== c[0].to))) out.push("dates");
    return out;
  }

  /** Average cost and saving per 365 days. Null unless the readings are complete: see shortfalls. */
  function yearly(results) {
    if (shortfalls(results).length) return null;
    const out = { cost: 0, saved: 0 };
    for (const r of results) for (const k in out) out[k] += (r.total[k] * 365) / r.coverage.days;
    return out;
  }

  /** Highest 15-minute load of the meters added together, overall and by month: {top: {kw, wall}, months, partial}.
      Needs no prices. Only intervals where every meter has a reading count; partial says some were left out. */
  function peaks(meters) {
    const all = new Map(), months = {}; let top = null, partial = false;
    for (const m of meters) for (const r of m.readings) { const x = all.get(r.utc); if (x) { x.kwh += r.kwh; x.n++; } else all.set(r.utc, { kwh: r.kwh, n: 1, wall: r.wall }); }
    for (const [, x] of [...all].sort((a, b) => a[0] - b[0])) {
      if (x.n < meters.length) { partial = true; continue; }
      const p = { kw: x.kwh * 4, wall: x.wall }, k = RS.parse.wallDate(x.wall).slice(0, 7);
      if (!months[k] || p.kw > months[k].kw + 1e-9) months[k] = p;
      if (!top || p.kw > top.kw + 1e-9) top = p;
    }
    return { top, months, partial };
  }

  /** This month and the next two, from the newest ERCOT outlook. Load for the stress case: same calendar month, else the latest month. */
  function outlook(months, now, result) {
    const y = now.getFullYear(), m = now.getMonth(), out = [];
    for (let i = 0; i < 3; i++) {
      const d = new Date(y, m + i, 1), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, r = months[key];
      if (!r) { out.push({ month: key }); continue; }
      const peak = Math.max(...r.eea), flags = topHours(r.eea), o = { month: key, tier: r.tier, peak, peakHe: r.eea.indexOf(peak) + 1, flags };
      if (result && result.months.length) {
        const same = result.months.filter((x) => x.month.slice(5) === key.slice(5)).pop(), use = same || result.months[result.months.length - 1];
        o.loadMonth = use.month; o.stress = flags.reduce((a, h) => a + (use.kw[h - 1] / 1000) * CAP, 0);
      }
      out.push(o);
    }
    return out;
  }
  RS.savings = { risk, prices, analyse, combine, peaks, shortfalls, yearly, outlook, topHours, FIXED };
})();
