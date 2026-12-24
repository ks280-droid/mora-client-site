// The usage analysis page.
(() => {
  const $ = (id) => document.getElementById(id), { charts: Ch, parse: P, savings: S, config } = RS, { esc } = Ch, { usd, num, monthName, dateText, cap, tbl, save } = RS.ui;

  // ---------------------------------------------------------------- analyze
  if (!$("drop")) return;
  const state = { file: "", meters: [], name: "", zone: "", guessed: false, results: null, share: 0.2, view: "all", month: null, risk: null, job: 0 };
  // A starting suggestion only: some utilities cover more than one zone, so the visitor confirms it.
  const PREFIX = { 1008901: "LZ_HOUSTON", 1044372: "LZ_NORTH", 1017699: "LZ_NORTH", 1003278: "LZ_SOUTH", 1020404: "LZ_WEST" };
  const zoneOf = (m) => PREFIX[m.id.slice(0, 7)] || "", zoneName = (z) => config.zones[z].split(" (")[0];
  const status = (html, err) => ($("status").innerHTML = html ? `<div class="msg${err ? " err" : ""}">${html}</div>` : "");
  const ticked = () => state.meters.filter((m) => m.on), day1 = (m) => P.wallDate(m.first), day2 = (m) => P.wallDate(m.last - 15);
  const mixedDates = (ms) => ms.some((m) => m.first !== ms[0].first || m.last !== ms[0].last);

  /** Any change to the file, meters or zone: drop the old results and any analysis still running. */
  function changed() { state.job++; state.pdf?.abort(); state.pdf = null; state.results = state.all = null; $("results").replaceChildren(); $("results").hidden = true; $("go").disabled = false; status(""); return state.job; }
  function open(meters, more) {
    let k = 4; const ids = meters.map((m) => m.id).filter(Boolean); // enough last digits to tell the meters apart
    while (k < 12 && new Set(ids.map((x) => x.slice(-k))).size < new Set(ids).size) k++;
    state.meters = meters.map((m, i) => ({ ...m, key: i + 1, on: !m.unusable, label: m.id ? `Meter ending ${m.id.slice(-k)}` : meters.length > 1 ? `Meter ${i + 1}` : "" }));
    const zones = new Set(ticked().map(zoneOf));
    Object.assign(state, { file: meters.length ? meters[0].file : "", name: "Property", zone: zones.size === 1 ? [...zones][0] : "", sample: false, view: "all", month: null }, more);
    state.guessed = !!state.zone && !state.sample; showProperty();
  }

  /** One file at a time: a new file replaces the one before it, and the sample. */
  async function add(files) {
    if (!files.length) return;
    if (files.length > 1) { status("Please upload one property at a time, as one file. The file can hold several meters.", true); return; }
    const f = files[0], job = changed(); open([]); $("pick").disabled = true; $("pick").textContent = "Reading the file…";
    status(`Reading ${esc(f.name)}…`); await new Promise((r) => setTimeout(r, 30));
    try { const meters = await P.readFile(f); if (job === state.job) { open(meters); status(""); } }
    catch (e) { if (!(e instanceof P.FileError)) console.warn(e); if (job === state.job) status(`<strong>${esc(f.name)}</strong>: ${esc(e instanceof P.FileError ? e.message : "We couldn't read this file. Please try saving it as CSV.")}`, true); }
    if (job !== state.job) return;
    if (!state.meters.length) { $("pick").disabled = false; pickLabel(false); }
    $("file").value = "";
  }

  /** The file button: once a file is in, it says so and leads down to Run analysis. */
  function pickLabel(added) { $("pick").textContent = added ? "✓ File added. Next: Run analysis ↓" : "Choose a file"; $("pick").classList.toggle("done", !!added); $("other").hidden = !added; }
  function showProperty() {
    const ms = state.meters, many = ms.length > 1, whole = ms.flatMap((m) => m.notes).filter((n, i, a) => n.whole && a.findIndex((x) => x.text === n.text) === i);
    $("pick").disabled = false; $("goRow").hidden = !ms.length; pickLabel(ms.length && !state.sample);
    const list = (notes) => notes.filter((n) => n.warn).map((n) => `<div class="msg">${esc(n.text)}</div>`).join("") + (notes.some((n) => !n.warn) ? `<ul>${notes.filter((n) => !n.warn).map((n) => `<li>${esc(n.text)}</li>`).join("")}</ul>` : "");
    const about = (m) => (m.unusable ? `No usable readings. ${esc(m.unusable)}` : `${dateText(day1(m))} to ${dateText(day2(m))} · ${num(m.readings.reduce((a, r) => a + r.kwh, 0))} kWh`);
    $("property").innerHTML = !ms.length ? "" : `<div class="property"><h3>${esc(state.file)}</h3>${many ? "" : `<div class="fine">${[state.sample ? "Made-up usage, actual market prices" : esc(ms[0].label), about(ms[0])].filter(Boolean).join(" · ")}</div>`}${list(whole)}
${many ? `<fieldset class="meters"><legend>This file has ${ms.length} meters. Ticked meters are analyzed together as one property. Untick any that belong elsewhere.</legend>${ms.map((m) => `<div><label><input type="checkbox" data-key="${m.key}"${m.on ? " checked" : ""}${m.unusable ? " disabled" : ""}><span>${esc(m.label)}</span><span class="fine">${about(m)}</span></label>${list(m.notes.filter((n) => !n.whole))}</div>`).join("")}</fieldset><p class="fine" id="dates"></p>` : list(ms[0].notes.filter((n) => !n.whole))}
<div class="grid"><label>Property name<input type="text" id="name" maxlength="60" value="${esc(state.name)}"></label>
<label>Load zone<select id="zone"><option value="">Choose your zone</option>${Object.entries(config.zones).map(([k, v]) => `<option value="${k}"${k === state.zone ? " selected" : ""}>${v}</option>`).join("")}</select><span class="hint">${state.guessed ? "Suggested from the meter number. Please confirm it with your supplier." : 'The ERCOT pricing area for your site. Not sure which is yours? Ask your supplier or <a href="contact.html?202612241230" target="_blank">contact us</a>.'}</span></label></div></div>`;
    datesNote();
  }
  function datesNote() { if ($("dates")) $("dates").textContent = ticked().length > 1 && mixedDates(ticked()) ? "The ticked meters cover different dates. Totals add up whatever each meter has." : ""; }
  $("property").addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "name") { state.name = t.value.trim() || "Property"; if (state.results) fill(); }
    if (t.id === "zone") { changed(); state.zone = t.value; }
    if (t.dataset.key) { changed(); state.meters.find((m) => m.key === +t.dataset.key).on = t.checked; datesNote(); }
  });

  async function run() {
    const job = changed(), meters = ticked(), zones = [...new Set(meters.map(zoneOf).filter(Boolean))];
    if (!meters.length) { status("Please tick at least one meter.", true); return; }
    if (zones.length > 1) { status(`These meters look like they are in different load zones (${zones.map(zoneName).join(" and ")}). Please tick only the meters in one zone, and run the others separately.`, true); return; }
    if (!state.zone) { status("Please choose a load zone.", true); $("zone").focus(); return; }
    $("go").disabled = true; status("Matching your readings to ERCOT prices…"); await new Promise((r) => setTimeout(r, 30));
    try {
      if (job !== state.job) return;
      const first = Math.min(...meters.map(m => m.readings[0].utc));
      const last = Math.max(...meters.map(m => m.readings.at(-1).utc));
      const price = await S.prices(state.zone, first, last);
      const risk = await S.risk();
      if (job !== state.job) return;
      const ok = [], none = [];
      for (const meter of meters) {
        const result = S.analyse(meter, price, risk.months);
        if (!result.readings.length) { none.push(meter); continue; }
        // Peak demand and the report period must cover the same readings as cost.
        ok.push({ ...result, meter, peak: S.peaks([result]) });
      }
      state.risk = risk;
      if (!ok.length) { status(`Prices are available from January 2024 to ${dateText(risk.prices_through)}. Your readings are outside those dates.`, true); return; }
      state.left = none.map((m) => `${m.label}: no readings between January 2024 and ${dateText(risk.prices_through)}, so not included.`);
      status(state.left.map(esc).join("<br>"));
      state.results = ok; state.all = ok.length > 1 ? { ...S.combine(ok), peak: S.peaks(ok) } : null;
      state.view = ok.length > 1 ? "all" : ok[0].meter.key; state.month = null; render(true);
    } catch (e) { console.warn(e); if (job === state.job) status("We couldn't load the ERCOT prices. Please check your connection and try again.", true); }
    finally { if (job === state.job) $("go").disabled = false; }
  }

  const outlookIntro = "We show up to three hours with the highest grid emergency risk above zero on each month’s forecast peak day.", levelKey = "Normal below 0.5% · Monitor 0.5% to under 2% · Watch 2% to under 10% · Elevated 10% or more";
  const LEVEL = { NORMAL: ["Normal", "The chance is low, even in the highest-ranked hours. No change to operations."], MONITOR: ["Monitor", "Make sure your plan for reducing usage is up to date."], WATCH: ["Watch", "Run flexible equipment outside these hours where you can."], ELEVATED: ["Elevated", "Prepare your full plan for reducing usage."] };

  /** 13:00 -> "1:00 to 1:15 p.m." */
  const span = (wall) => { const t = (w) => { const m = ((w % 1440) + 1440) % 1440, h = Math.floor(m / 60); return [`${h % 12 || 12}:${String(m % 60).padStart(2, "0")}`, h < 12 ? "a.m." : "p.m."]; }, [a, x] = t(wall), [b, y] = t(wall + 15); return `${a}${x === y ? "" : " " + x} to ${b} ${y}`; };

  /** Says why there is no yearly figure, or "" when the readings support one. */
  function coverageText(list, why, dropped) {
    const missing = list.reduce((a, r) => a + (r.coverage?.missing || 0), 0), out = [];
    if (why.includes("gaps")) out.push(`${num(missing)} fifteen-minute ${missing === 1 ? "interval has" : "intervals have"} no matched reading and price, counting full days from midnight to midnight.`);
    if (why.includes("short")) out.push(list.length > 1 ? "At least one meter covers less than 12 full months." : "The readings cover less than 12 full months.");
    if (why.includes("dates")) out.push("The meters cover different dates.");
    if (dropped) out.push("At least one ticked meter has no readings we can price.");
    return out.length ? `Incomplete coverage: ${out.join(" ")} Savings cover only the matched readings. We can’t estimate annual savings.` : "";
  }

  /** All the words and numbers for the current view, used by both the page and the PDF. */
  function viewModel() {
    const many = state.view === "all", list = many ? state.results : [state.results.find((r) => r.meter.key === state.view)], r = many ? state.all : list[0], t = r.total, p = state.share, pct = Math.round(p * 100) + "%";
    const saved = t.saved * p, before = t.riskCost * p, fixed = (h) => r.fixed[h] * p, meters = list.map((x) => x.meter);
    const part = (a, b) => Math.round(b > 0 ? (100 * a) / b : 0), perMwh = (cost, kwh) => (kwh > 0 ? `$${(1000 * cost / kwh).toFixed(2)} per MWh` : "No usage");
    const sumPeaks = list.reduce((a, x) => a + x.peak.top.kw, 0), top = r.peak.top;
    const from = P.wallDate(Math.min(...list.map(x => x.readings[0].wall)));
    const to = P.wallDate(Math.max(...list.map(x => x.readings.at(-1).wall)));
    const best = r.months.reduce((a, b) => (b.saved > a.saved ? b : a)), month = r.months.find((m) => m.month === state.month) || best;
    const mean = (f) => { const a = month.px.filter((_, i) => month.n[i] && f(i + 1)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }, rp = mean((h) => month.risk.includes(h)), op = mean((h) => !month.risk.includes(h));
    const plan = S.outlook(state.risk.months, new Date(), r).map((o) => o.tier ? { ...o, name: monthName(o.month), level: LEVEL[o.tier][0], todo: o.flags.length ? LEVEL[o.tier][1] : "ERCOT’s outlook shows no hour above zero. No change to operations.", avoid: o.flags.length ? cap(Ch.windows(o.flags)) : "No hours above zero", chance: o.flags.length ? `${(o.peak * 100).toFixed(2)}%, ${Ch.windows([o.peakHe])}` : "0% in every hour" } : { ...o, name: monthName(o.month), level: "Not out yet", todo: "ERCOT publishes each outlook about two months ahead.", avoid: "", chance: "" });
    const coverage = coverageText(list, S.shortfalls(list), (many || state.results.length === 1) && state.left.length > 0), annual = coverage ? null : S.yearly(list), share = (a, b) => (b > 0 ? `${((100 * a) / b).toFixed(1)}%` : "–"), md = (iso) => dateText(iso).split(",")[0], years = [...new Set(r.months.map((m) => m.month.slice(0, 4)))].map((y) => {
      const ms = r.months.filter((m) => m.month.startsWith(y)), cost = ms.reduce((a, m) => a + m.cost, 0), save = ms.reduce((a, m) => a + m.saved, 0) * p, a = from > `${y}-01-01` ? from : `${y}-01-01`, b = to < `${y}-12-31` ? to : `${y}-12-31`;
      return [a.endsWith("-01-01") && b.endsWith("-12-31") ? `${y}, full year` : `${y}, ${md(a)} to ${md(b)}`, usd(cost), usd(save), share(save, cost)];
    });
    const worst = plan.filter((o) => o.stress > 0).sort((a, b) => b.stress - a.stress)[0], gain = saved >= 1;
    const gapNote = (n) => coverage && / missing between the first and last date/.test(n.text); // the coverage warning already counts these
    const outside = r.noPrice ? [`${num(r.noPrice)} readings are outside the dates we have prices for (January 2024 to ${dateText(state.risk.prices_through)}) and are not included.`] : [];
    const averagePrice = perMwh(t.cost, t.kwh);
    return {
      coverage, averagePrice, outlookIntro, levelKey, many, r, pct, usd, before, after: before - saved, month, plan,
      name: state.name, idText: state.sample ? "" : many ? `${list.length} meters` : meters[0].label, sample: state.sample, zoneText: zoneName(state.zone) + " load zone", period: `${dateText(from)} to ${dateText(to)}`,
      made: `Prepared ${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`,
      headline: t.kwh <= 0 ? "There was no usage in this period" : gain ? `Moving ${pct} of your high-risk-hour usage could have saved about ${annual ? `${usd(annual.saved * p)} a year` : `${usd(saved)} across the readings analyzed`}` : `Shifting usage out of the high-risk hours would not have reduced cost in this period`,
      detail: `${gain && annual && usd(saved) !== usd(annual.saved * p) ? `The total from ${dateText(from)} to ${dateText(to)} is ${usd(saved)}. ` : ""}${gain && t.cost > 0 ? `That’s ${((100 * saved) / t.cost).toFixed(1)}% of your energy cost at ERCOT real-time prices. ` : ""}High-risk hours were ${part(t.riskKwh, t.kwh)}% of your usage but ${part(t.riskCost, t.cost)}% of your energy cost.`,
      summary: [["Usage", `${num(t.kwh)} kWh`], ["Energy cost at market prices", usd(t.cost)], ["Average price", averagePrice], ["Energy cost in high-risk hours", usd(t.riskCost)], [`Estimated savings, ${pct} shifted`, usd(saved)], ["Peak demand", top ? Ch.load(top.kw) : "Not available"]],
      costTitle: "What the moved usage would have cost",
      years: annual ? { head: ["Year", "Energy cost", "Estimated savings", "Savings as % of energy cost"], rows: years, foot: ["Average per year", usd(annual.cost), usd(annual.saved * p), share(annual.saved * p, annual.cost)] } : null,
      rangeText: fixed(11) >= 0 && fixed(14) >= 0
        ? `Prefer a set schedule? Moving it to the same window every day would have saved ${usd(fixed(11))} from 10 a.m. to 1 p.m. or ${usd(fixed(14))} from 1 to 4 p.m.`
        : `Prefer a set schedule? Estimated savings from 10 a.m. to 1 p.m.: ${usd(fixed(11))}. From 1 to 4 p.m.: ${usd(fixed(14))}. Negative savings mean higher costs.`,
      dayTitle: `Your average usage and the ERCOT real-time price by hour, ${monthName(month.month)}`,
      dayText: month.risk.length ? `High-risk hours, ${Ch.windows(month.risk)}, are in orange. ${rp == null || op == null ? "There are too few readings to compare prices." : `Prices averaged about ${usd(rp)} per MWh in those hours and ${usd(op)} the rest of the day.`}` : "ERCOT's outlook showed no high-risk hours in this month.",
      stress: worst ? `Worst-case example: If prices hit ERCOT’s $5,000 per MWh cap in every ${worst.name.split(" ")[0]} hour listed above, your usage in those hours would cost about ${usd(worst.stress)} for one day. This is a stress test, not a forecast. It uses your average usage from ${monthName(worst.loadMonth)}.` : "",
      peakText: !top ? "The ticked meters have no readings at the same times, so a combined figure isn't available. Each meter's own peak demand is in the table by meter." : top.kw <= 0 ? "The readings show no usage." : `Your highest 15-minute average was ${Ch.load(top.kw)}, on ${dateText(P.wallDate(top.wall))}, ${span(top.wall)}${many && sumPeaks - top.kw >= 1 ? ` The meters peak at different times, so this is lower than the ${Ch.load(sumPeaks)} you get by adding their separate peaks.` : ""}${many && r.peak.partial ? " It uses only the times when every meter has a reading." : ""}`,
      peakNote: `${many ? " Utilities usually bill each meter ID separately, so the combined figure may not appear on any bill." : ""} Compare it with the demand on your bill, which can affect your delivery charges.`,
      meters: many ? { head: ["Meter", "Usage, kWh", "Energy cost", "Cost in high-risk hours", "Estimated savings", "Peak demand"], rows: list.map((x) => [x.meter.label, num(x.total.kwh), usd(x.total.cost), usd(x.total.riskCost), usd(x.total.saved * p), Ch.load(x.peak.top.kw)]), foot: ["Property", num(t.kwh), usd(t.cost), usd(t.riskCost), usd(saved), top ? Ch.load(top.kw) : "–"] } : null,
      meterPeaks: many ? "Each meter's peak demand: " + list.map((x) => `${x.meter.label.replace("Meter ending ", "")}, ${x.peak.top.kw > 0 ? `${dateText(P.wallDate(x.peak.top.wall))}, ${span(x.peak.top.wall)}` : "no usage."}`).join("; ") : "",
      table: { head: ["Month", "High-risk hours", "Usage, kWh", "Energy cost", "Cost in high-risk hours", "Estimated savings", "Peak demand"], rows: r.months.map((m) => [monthName(m.month), m.risk.length ? cap(Ch.windows(m.risk)) : "None", num(m.kwh), usd(m.cost), usd(m.riskCost), usd(m.saved * p), r.peak.months[m.month] ? Ch.load(r.peak.months[m.month].kw) : "–"]), foot: ["Total", "", num(t.kwh), usd(t.cost), usd(t.riskCost), usd(saved), top ? Ch.load(top.kw) : "–"] },
      method: ["Each 15-minute reading is multiplied by ERCOT's real-time price for the same interval and load zone.", "High-risk hours are the highest-probability hours in ERCOT's Monthly Outlook for Resource Adequacy, up to three per month.", `${pct} of each reading in those hours is spread equally over that day's 12 cheapest 15-minute intervals within six hours.`, "The savings are the difference in cost. The cheapest intervals are known only afterwards, so actual results will differ."],
      caveat: "These figures are based on past usage and prices and are not a guarantee. They assume you pay the ERCOT real-time price, and they exclude delivery, demand and supplier charges. Moving usage can raise your peak demand and the charges tied to it.",
      notes: [...new Set([...outside, ...state.left, ...(many && mixedDates(meters) ? ["The meters cover different dates. Totals add up whatever each meter has."] : []), ...meters.flatMap((m) => m.notes.filter((n) => !gapNote(n)).map((n) => (many && !n.whole ? `${m.label}: ` : "") + n.text))])],
    };
  }

  /** Clearing or replacing the file aborts this, and a late result is never saved or shown. */
  async function downloadPdf() {
    const job = state.job, b = $("pdf"), note = $("pdfStatus"), pdf = (state.pdf = new AbortController());
    b.disabled = true; b.textContent = "Preparing your report…"; note.hidden = true; note.replaceChildren();
    try {
      const v = viewModel(), name = `Usage analysis - ${v.name.replace(/[^\w -]+/g, "").trim() || "property"}${v.many || state.results.length < 2 ? "" : " - " + v.idText}.pdf`;
      const file = await RS.report.blob(v, pdf.signal);
      if (job === state.job) save(file, name);
    } catch (e) {
      if (job !== state.job) return;
      console.warn(e); note.innerHTML = '<div class="msg err">We couldn\'t create the PDF. Please try again.</div>'; note.hidden = false;
    } finally {
      if (state.pdf === pdf) state.pdf = null;
      if (job === state.job) { b.disabled = false; b.textContent = "Download PDF report"; }
    }
  }

  function render(jump) {
    const box = $("results"); box.hidden = false;
    box.innerHTML = `<div id="top"></div>
<div class="tools">${state.results.length > 1 ? `<label>Show<select id="view"><option value="all">Whole property</option>${state.results.map((r) => `<option value="${r.meter.key}">${esc(r.meter.label)}</option>`).join("")}</select></label>` : ""}
<label>How much of your high-risk-hour usage could you move? <span id="pct"></span><input type="range" id="share" min="5" max="50" step="5"></label></div>
<div class="actions" style="margin-bottom:44px"><button class="btn" id="pdf">Download PDF report</button><a href="contact.html?202612241230">Review these results with us</a></div><div id="pdfStatus" role="status" style="margin:-20px 0 44px" hidden></div>
<div class="block"><h2 id="costTitle"></h2><div id="cmp" style="max-width:820px;margin:20px 0 12px"></div><p id="range"></p></div>
<div class="block"><h2 id="dayTitle"></h2><p id="dayText" style="max-width:46em"></p><label style="max-width:240px;margin-bottom:22px">Month<select id="month"></select></label><div class="scroll day" id="day"></div></div>
<div class="block"><h2>Upcoming hours to watch</h2><p>${outlookIntro}</p><p class="fine">${levelKey}</p><div class="plan" id="plan"></div><p class="fine" id="stress" style="margin-top:18px;max-width:52em"></p></div>
<div class="block"><h2>Your peak demand</h2><p id="peak" style="max-width:46em"></p><p class="fine" id="peakNote" style="max-width:52em;margin:0"></p></div>
<div class="block" id="meterBlock"><h2>Results by meter</h2><div id="meterTable"></div><p class="fine" id="meterPeaks" style="margin-top:14px"></p></div>
<div class="block"><h2>Results by month</h2><div id="monthTable"></div></div>
<div class="block"><h2>About these estimates</h2><p id="caveat" style="max-width:46em"></p><ul id="notes" class="fine"></ul><p><a href="methodology.html?202612241230">Read the methodology</a></p></div>`;
    if ($("view")) { $("view").value = state.view; $("view").onchange = (e) => { state.view = e.target.value === "all" ? "all" : +e.target.value; state.month = null; fill(); }; }
    $("share").value = state.share * 100; $("share").oninput = (e) => { state.share = +e.target.value / 100; fill(); };
    $("month").onchange = (e) => { state.month = e.target.value; fill(); };
    $("pdf").onclick = downloadPdf;
    fill();
    if (jump) { box.focus({ preventScroll: true }); box.scrollIntoView(); }
  }
  function fill() {
    const v = viewModel();
    $("top").innerHTML = `<p class="fine" style="margin:0"><strong>${esc(v.name)}</strong> · ${v.idText ? esc(v.idText) + " · " : ""}${v.zoneText} · ${v.period}${v.sample ? " · Made-up usage, actual market prices" : ""}</p><div class="result"><div><p class="verdict">${esc(v.headline).replace(/(\$[\d,]+)/, "<b>$1</b>")}</p><p class="lead">${v.detail}</p>${v.coverage ? `<div class="msg" id="coverage">${esc(v.coverage)}</div>` : ""}${v.years ? `<div id="years">${tbl(v.years)}</div>` : ""}</div><table class="sumtab"><tbody>${v.summary.map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join("")}</tbody></table></div>`;
    $("pct").textContent = v.pct; $("costTitle").textContent = v.costTitle; $("cmp").innerHTML = [["During high-risk hours", v.before, Ch.C.risk], ["At cheaper times the same day", v.after, Ch.C.blue]].map(([t, n, c]) => `<div class="cmp"><span>${t}</span><div><i style="width:${Math.max(0.5, (74 * Math.max(0, n)) / Math.max(v.before, v.after, 1))}%;background:${c}"></i><b>${usd(n)}</b></div></div>`).join(""); $("range").textContent = v.rangeText;
    $("month").innerHTML = v.r.months.map((m) => `<option value="${m.month}"${m === v.month ? " selected" : ""}>${monthName(m.month)}</option>`).join("");
    $("dayTitle").textContent = v.dayTitle; $("dayText").textContent = v.dayText; const d = $("day"); d.innerHTML = Ch.day(v.month); if (d.scrollWidth > d.clientWidth && v.month.risk.length) d.scrollLeft = (d.scrollWidth * (v.month.risk[v.month.risk.length - 1] + 2)) / 24 - d.clientWidth; // on a phone, open on the high-risk hours
    $("plan").innerHTML = v.plan.map((o) => `<div><div><h3>${o.name}</h3><span class="level ${o.tier || ""}">${o.level}</span></div><div>${o.avoid ? `<div class="avoid">${o.avoid}</div><span class="fine">Highest chance of a grid emergency: ${o.chance}</span>` : ""}</div><p>${o.todo}</p></div>`).join("");
    $("stress").textContent = v.stress; $("peak").textContent = v.peakText; $("peakNote").textContent = v.peakNote; $("meterBlock").hidden = !v.many; if (v.many) { $("meterTable").innerHTML = tbl(v.meters); $("meterPeaks").textContent = v.meterPeaks; }
    $("monthTable").innerHTML = tbl(v.table); $("caveat").textContent = v.caveat; $("notes").innerHTML = v.notes.map((n) => `<li>${esc(n)}</li>`).join("");
  }

  function sample() {
    changed(); open(P.readRows(P.parseCsv(RS.sample.csv()), "Sample business"), { name: "Sample business", zone: "LZ_NORTH", sample: true }); run();
  }
  $("pick").onclick = () => { if (!$("pick").classList.contains("done")) { $("file").click(); return; } $("go").focus({ preventScroll: true }); $("go").scrollIntoView({ block: "center" }); };
  $("other").onclick = () => $("file").click(); $("file").onchange = (e) => add([...e.target.files]);
  $("sample").onclick = () => { status("Preparing the sample…"); setTimeout(sample, 30); };
  $("template").onclick = () => save(new Blob([RS.sample.csv("2025-12-01", "2025-12-02")], { type: "text/csv" }), "interval-usage-template.csv");
  $("go").onclick = run; $("clear").onclick = () => { changed(); open([]); };
  let depth = 0; const D = $("drop");
  D.ondragenter = (e) => { e.preventDefault(); depth++; D.classList.add("over"); }; D.ondragleave = () => { if (--depth <= 0) { depth = 0; D.classList.remove("over"); } }; D.ondragover = (e) => e.preventDefault();
  D.ondrop = (e) => { e.preventDefault(); depth = 0; D.classList.remove("over"); add([...e.dataTransfer.files]); };
  for (const ev of ["dragover", "drop"]) window.addEventListener(ev, (e) => e.preventDefault()); // a missed drop must not open the file
  const fromHash = () => { if (location.hash === "#sample") sample(); };
  addEventListener("hashchange", fromHash); fromHash();
})();
