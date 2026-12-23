window.RS = window.RS || {};
(() => {
  const $ = (id) => document.getElementById(id), { charts: Ch, parse: P, savings: S, config } = RS, esc = Ch.esc;
  const usd = (n) => (n < -0.5 ? "-" : "") + "$" + Math.abs(Math.round(n)).toLocaleString("en-US"), num = (n) => Math.round(n).toLocaleString("en-US");
  const MN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthName = (m) => `${MN[+m.slice(5) - 1]} ${m.slice(0, 4)}`, dateText = (iso) => `${MN[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}, ${iso.slice(0, 4)}`;

  $("menu").onclick = () => { const o = $("nav").classList.toggle("open"); $("menu").setAttribute("aria-expanded", o); };

  // --- hover/tap label for chart bars ---
  const tip = document.createElement("div"); tip.style.cssText = "position:fixed;pointer-events:none;display:none;background:#1c2b38;color:#fff;font-size:15px;line-height:1.35;padding:6px 10px;border-radius:4px;z-index:20;max-width:280px;white-space:pre-line"; document.body.append(tip);
  const hover = (e) => { const t = e.target.closest && e.target.closest("[data-tip]"); if (!t) { tip.style.display = "none"; return; } tip.textContent = t.dataset.tip; tip.style.display = "block"; tip.style.left = Math.max(6, Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8)) + "px"; tip.style.top = Math.max(6, e.clientY - tip.offsetHeight - 12) + "px"; };
  document.addEventListener("pointermove", hover); document.addEventListener("pointerdown", hover); document.addEventListener("scroll", () => (tip.style.display = "none"), true);

  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const tbl = (t) => `<div class="scroll"><table><thead><tr>${t.head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody>${t.foot ? `<tfoot><tr>${t.foot.map((c) => `<td>${c}</td>`).join("")}</tr></tfoot>` : ""}</table></div>`;

  function save(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }

  // ---------------------------------------------------------------- market data (home and market pages)
  const Z = config.zoneShort, zones = Object.keys(Z), d2 = (n) => "$" + n.toFixed(2), short = (m) => `${MN[+m.slice(5) - 1].slice(0, 3)} ${m.slice(0, 4)}`, dayShort = (d) => `${MN[+d.slice(5, 7) - 1].slice(0, 3)} ${+d.slice(8)}`;
  if ($("through")) S.risk().then((r) => ($("through").textContent = dateText(r.prices_through)));

  // parts of the day, by hour-ending
  const PARTS = [["morning", 6, 12], ["afternoon", 13, 17], ["evening", 18, 24], ["overnight", 1, 5]], partOf = (he) => PARTS.find(([, a, b]) => he >= a && he <= b)[0];
  /** "winter" when all the outlook months fall in one season, else "". */
  const season = (list) => { const s = new Set(list.map((o) => ["winter", "spring", "summer", "fall"][Math.floor((+o.month.slice(5) % 12) / 3)])); return s.size === 1 ? [...s][0] : ""; };

  if ($("heat")) S.risk().then((r) => {
    const all = Object.keys(r.months).sort().reverse(), max = Math.max(...all.flatMap((m) => r.months[m].eea)), t = new Date(), now = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
    const from = all.filter((m) => m >= now), ahead = from.length ? from : all.slice(0, 3), range = (ms) => (ms.length > 1 ? `${monthName(ms[ms.length - 1])} to ${monthName(ms[0])}` : monthName(ms[0]));
    $("heatSpan").innerHTML = `<option value="ahead">${range(ahead)}</option><option value="all">All months, ${range(all)}</option>`;
    const top = (m) => { const e = r.months[m].eea, v = Math.max(...e); return { v, h: e.indexOf(v) + 1 }; };
    // the same hours as "Upcoming hours to watch" on the usage analysis page
    const watch = S.outlook(r.months, t, null).filter((o) => o.tier), parts = PARTS.filter(([, a, b]) => watch.some((o) => o.flags.some((h) => h >= a && h <= b))).map((x) => x[0]), names = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0]);
    const when = season(watch) ? `this ${season(watch)}` : "in the coming months";
    const title = !watch.length ? `ERCOT’s latest published outlook, ${range(ahead)}` : parts.length ? `Hours to watch ${when}: ${names(parts.map((p) => (p === "overnight" ? p : p + "s")))}` : `No hours at 1% or more ${when}`;
    $("heatHours").innerHTML = watch.map((o) => `<li><strong>${MN[+o.month.slice(5) - 1]}:</strong> ${o.flags.length ? Ch.windows(o.flags) : "none at 1% or more"}</li>`).join("");
    $("heatTip").textContent = `Can’t adjust ${parts.length > 2 ? "them all" : "both"}? Changing just one window may still help.`;
    const draw = () => {
      const next = $("heatSpan").value === "ahead", ms = next ? ahead : all, tops = ms.map(top).filter((x) => x.v > 0), count = {}; for (const x of tops) count[x.h] = (count[x.h] || 0) + 1;
      const [h, k] = Object.entries(count).sort((a, b) => b[1] - a[1])[0] || [20, 0];
      // the near view has few rows, so they are taller and print smaller values; the colours keep one scale in both views
      $("heat").innerHTML = Ch.heat(r.months, next ? [...ms].reverse() : ms, max, short, monthName, next ? 0.005 : 0.02); $("heat").classList.toggle("near", next);
      $("heatTitle").textContent = next ? title : `Grid risk peaked most often from ${Ch.windows([+h])}, in ${k} of ${tops.length} monthly outlooks`;
      $("heatHours").hidden = !next || !watch.length; $("heatTip").hidden = !next || parts.length < 2;
      $("heatSource").textContent = `Source: ERCOT Monthly Outlook for Resource Adequacy (MORA), ${range(ms)}. Times are Central.`;
      const box = $("heat").querySelector(".scroll"), cell = box.querySelectorAll(".h")[h - 1]; if (box.scrollWidth > box.clientWidth) box.scrollLeft = cell.offsetLeft - box.offsetLeft - 78 - (box.clientWidth - 78) / 2; // on a phone, open on that hour
    };
    $("heatText").textContent = "ERCOT estimates the chance of a grid emergency for each hour of the month’s highest-demand day. Real-time prices can rise sharply when supply is tight, so index customers may want to plan flexible usage around these hours.";
    $("heatSpan").onchange = draw; draw();
  });

  if ($("ticker") || $("daChart")) fetch("data/market.json").then((r) => r.json()).then((d) => {
    const last = d.days[d.days.length - 1], year = `${monthName(d.year[0])} to ${monthName(d.year[1])}`;
    if ($("ticker")) { $("ticker").innerHTML = `<span>${d.id} real-time price, $ per MWh, average for ${dateText(last)}</span>${zones.map((z) => `<span>${Z[z][0]}<b>${d2(d.zones[z].rt.daily.at(-1))}</b></span>`).join("")}<a href="market.html?202612231200">Market data</a>`; return; }
    $("mktName").textContent = d.name; $("mktDate").textContent = dateText(last);
    $("daZone").innerHTML = zones.map((z) => `<option value="${z}">${Z[z][0]}</option>`).join("");
    const width = (id) => Math.max(300, $(id).clientWidth), every = (n, k) => [...Array(n).keys()].filter((i) => i % k === 0 && i + k * 0.4 < n);
    function dayAhead() {
      const z = $("daZone").value, span = $("daSpan").value, daily = span === "daily", x = daily ? d.days : d.months, { rt, da } = d.zones[z], W = width("daChart"), name = daily ? dateText : monthName, over = rt[span].filter((v, i) => v > da[span][i]).length;
      $("daTake").textContent = `In ${Z[z][0]}, the real-time price averaged higher than day-ahead ${daily ? `on ${over} of the last ${x.length} days` : `in ${over} of ${x.length} months`}.`;
      $("daChart").innerHTML = Ch.lines({ W, label: `Day-ahead and real-time price, ${Z[z][0]} load zone`, series: [{ name: "Day-ahead", color: "#b8860b", vals: da[span] }, { name: "Real-time", color: "#26485f", vals: rt[span] }], ticks: every(x.length, Math.ceil(x.length / (W < 600 ? 4 : 8))).map((i) => [i, daily ? dayShort(x[i]) : short(x[i])]), tips: (i) => `${name(x[i])}\nDay-ahead ${d2(da[span][i])}\nReal-time ${d2(rt[span][i])}` });
      $("daNote").textContent = `Prices in $ per MWh. From ${year}, ${Z[z][0]} averaged ${d2(rt.year)} real-time and ${d2(da.year)} day-ahead, a difference of ${d2(Math.abs(da.year - rt.year))}.${!daily && d.partial ? ` ${monthName(d.months.at(-1))} is a partial month.` : ""} Source: ERCOT load zone prices, through ${dateText(last)}.`;
    }
    function byZone() {
      const W = width("zoneChart"), ser = (k) => zones.map((z) => ({ name: Z[z][0], color: Z[z][1], vals: d.zones[z].rt[k] })), tips = (k, name) => (i) => `${name(i)}\n` + zones.map((z) => `${Z[z][0]} ${d2(d.zones[z].rt[k][i])}`).join("\n");
      $("zoneChart").innerHTML = Ch.lines({ W, label: "Monthly average real-time price by load zone", series: ser("monthly"), ticks: every(d.months.length, W < 600 ? 12 : 6).map((i) => [i, short(d.months[i])]), tips: tips("monthly", (i) => monthName(d.months[i])) });
      $("hourChart").innerHTML = Ch.lines({ W, label: "Average real-time price by hour of day and load zone", series: ser("hourly"), ticks: [0, 6, 12, 18].map((i) => [i, Ch.clock(i)]), tips: tips("hourly", (i) => cap(Ch.windows([i + 1]))) });
    }
    const rank = [...zones].sort((a, b) => d.zones[b].rt.year - d.zones[a].rt.year), at = (f) => zones.map((z) => { const v = d.zones[z].rt.hourly; return v.indexOf(f(...v)) + 1; }), top = at(Math.max);
    /** The span that holds every zone's peak (or low) hour: "7 and 9 p.m." */
    const across = (hes) => { const a = Math.min(...hes), b = Math.max(...hes); return Ch.windows([...Array(b - a + 1)].map((_, i) => a + i)).replace(" to ", " and "); };
    $("zoneTake").textContent = `${Z[rank[0]][0]} had the highest average real-time price from ${year}, at ${d2(d.zones[rank[0]].rt.year)} per MWh.`;
    $("hourTake").textContent = `Prices peaked between ${across(top)} in every zone and were lowest between ${across(at(Math.min))}.`;
    // shown only while the outlook and the price data still point to different parts of the day
    S.risk().then((r) => {
      const ahead = S.outlook(r.months, new Date(), null).filter((o) => o.tier && o.peak > 0), risk = new Set(ahead.map((o) => partOf(o.peakHe))), price = new Set(top.map(partOf)), [x] = risk, [y] = price, say = (p) => (p === "overnight" ? p : `in the ${p}`);
      if (risk.size !== 1 || price.size !== 1 || x === y) return;
      $("riskPrice").textContent = `High-risk hours and high-price hours aren’t always the same. ${season(ahead) ? `This ${season(ahead)}’s highest grid risk` : "The highest grid risk in the coming months"} is ${say(x)}, while prices over the past year peaked ${say(y)}.`; $("riskPrice").hidden = false;
    });
    $("zoneNote").textContent = `Prices in $ per MWh. Hourly averages and the zone comparison cover ${year}.${d.partial ? ` In the monthly chart, ${monthName(d.months.at(-1))} is a partial month.` : ""} Source: ERCOT real-time load zone prices, through ${dateText(last)}.`;
    $("zoneTable").innerHTML = tbl({ head: ["Month", ...["real-time", "day-ahead"].flatMap((k) => zones.map((z) => `${Z[z][0]}, ${k}`))], rows: d.months.map((m, i) => [monthName(m), ...["rt", "da"].flatMap((k) => zones.map((z) => d2(d.zones[z][k].monthly[i])))]).reverse() });
    const draw = () => { dayAhead(); byZone(); }; $("daZone").onchange = $("daSpan").onchange = dayAhead; draw();
    let w = innerWidth, t; addEventListener("resize", () => { if (innerWidth === w) return; w = innerWidth; clearTimeout(t); t = setTimeout(draw, 150); });
  });

  // ---------------------------------------------------------------- contact
  if ($("contactForm") && config.CONTACT_ENDPOINT) {
    const f = $("contactForm"); f.hidden = false;
    f.onsubmit = async (e) => {
      e.preventDefault(); const b = f.querySelector("button"), out = $("formStatus"), data = Object.fromEntries(new FormData(f)); b.disabled = true;
      const say = (t, bad) => (out.innerHTML = `<p class="msg${bad ? " err" : ""}">${t}</p>`);
      try { const r = await fetch(config.CONTACT_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }); if (!r.ok) throw 0; f.reset(); say("Your message has been sent."); }
      catch { say(`Your message didn't send. Please email ${config.contact.email} or call ${config.contact.phone}.`, true); }
      b.disabled = false;
    };
  }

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
  function changed() { state.job++; state.results = null; $("results").hidden = true; $("go").disabled = false; status(""); return state.job; }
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
    if (job === state.job && !state.meters.length) pickLabel(false);
    $("pick").disabled = false; $("file").value = "";
  }

  /** The file button: once a file is in, it says so and leads down to Run analysis. */
  function pickLabel(added) { $("pick").textContent = added ? "✓ File added. Next: Run analysis ↓" : "Choose a file"; $("pick").classList.toggle("done", !!added); $("other").hidden = !added; }
  function showProperty() {
    const ms = state.meters, many = ms.length > 1, whole = ms.flatMap((m) => m.notes).filter((n, i, a) => n.whole && a.findIndex((x) => x.text === n.text) === i);
    $("goRow").hidden = !ms.length; pickLabel(ms.length && !state.sample);
    const list = (notes) => notes.filter((n) => n.warn).map((n) => `<div class="msg">${esc(n.text)}</div>`).join("") + (notes.some((n) => !n.warn) ? `<ul>${notes.filter((n) => !n.warn).map((n) => `<li>${esc(n.text)}</li>`).join("")}</ul>` : "");
    const about = (m) => (m.unusable ? `No usable readings. ${esc(m.unusable)}` : `${dateText(day1(m))} to ${dateText(day2(m))} · ${num(m.readings.reduce((a, r) => a + r.kwh, 0))} kWh`);
    $("property").innerHTML = !ms.length ? "" : `<div class="property"><h3>${esc(state.file)}</h3>${many ? "" : `<div class="fine">${[state.sample ? "Made-up usage, actual market prices" : ms[0].label, about(ms[0])].filter(Boolean).join(" · ")}</div>`}${list(whole)}
${many ? `<fieldset class="meters"><legend>This file has ${ms.length} meters. Ticked meters are analyzed together as one property. Untick any that belong elsewhere.</legend>${ms.map((m) => `<div><label><input type="checkbox" data-key="${m.key}"${m.on ? " checked" : ""}${m.unusable ? " disabled" : ""}><span>${esc(m.label)}</span><span class="fine">${about(m)}</span></label>${list(m.notes.filter((n) => !n.whole))}</div>`).join("")}</fieldset><p class="fine" id="dates"></p>` : list(ms[0].notes.filter((n) => !n.whole))}
<div class="grid"><label>Property name<input type="text" id="name" maxlength="60" value="${esc(state.name)}"></label>
<label>Load zone<select id="zone"><option value="">Choose your zone</option>${Object.entries(config.zones).map(([k, v]) => `<option value="${k}"${k === state.zone ? " selected" : ""}>${v}</option>`).join("")}</select><span class="hint">${state.guessed ? "Suggested from the meter number. Please confirm it with your supplier." : 'The ERCOT pricing area for your site. Not sure which is yours? Ask your supplier or <a href="contact.html?202612231200" target="_blank">contact us</a>.'}</span></label></div></div>`;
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
      const risk = await S.risk(), res = [];
      for (const m of meters) { const price = await S.prices(state.zone, m.readings[0].utc, m.readings[m.readings.length - 1].utc); if (job !== state.job) return; res.push({ meter: m, ...S.analyse(m, price, risk.months), peak: S.peaks([m]) }); }
      const ok = res.filter((r) => r.months.length), none = res.filter((r) => !r.months.length); state.risk = risk;
      if (!ok.length) { status(`Prices are available from January 2024 to ${dateText(risk.prices_through)}. Your readings are outside those dates.`, true); return; }
      state.left = none.map((r) => `${r.meter.label}: no readings between January 2024 and ${dateText(risk.prices_through)}, so not included.`);
      status(state.left.map(esc).join("<br>"));
      state.results = ok; state.all = ok.length > 1 ? { ...S.combine(ok), peak: S.peaks(ok.map((r) => r.meter)) } : null;
      state.view = ok.length > 1 ? "all" : ok[0].meter.key; state.month = null; render(true);
    } catch (e) { console.warn(e); if (job === state.job) status("We couldn't load the ERCOT prices. Please check your connection and try again.", true); }
    finally { if (job === state.job) $("go").disabled = false; }
  }

  const outlookIntro = "Based on ERCOT’s outlook for each month’s highest-demand day. Depending on your operation, you may be able to adjust mornings, evenings or both.", levelKey = "Monitor: 0.5% to 2% chance. Watch: 2% to 10%. Elevated: 10% or more.";
  const LEVEL = { NORMAL: ["Normal", "No change to operations."], MONITOR: ["Monitor", "Make sure your plan for reducing usage is up to date."], WATCH: ["Watch", "Run flexible equipment outside these hours where you can."], ELEVATED: ["Elevated", "Prepare your full plan for reducing usage."] };

  /** 13:00 -> "1:00 to 1:15 p.m." */
  const span = (wall) => { const t = (w) => { const m = ((w % 1440) + 1440) % 1440, h = Math.floor(m / 60); return [`${h % 12 || 12}:${String(m % 60).padStart(2, "0")}`, h < 12 ? "a.m." : "p.m."]; }, [a, x] = t(wall), [b, y] = t(wall + 15); return `${a}${x === y ? "" : " " + x} to ${b} ${y}`; };

  /** All the words and numbers for the current view, used by both the page and the PDF. */
  function viewModel() {
    const many = state.view === "all", list = many ? state.results : [state.results.find((r) => r.meter.key === state.view)], r = many ? state.all : list[0], t = r.total, p = state.share, pct = Math.round(p * 100) + "%";
    const saved = t.saved * p, before = t.riskCost * p, fixed = (h) => r.fixed[h] * p, meters = list.map((x) => x.meter);
    const part = (a, b) => Math.round(b > 0 ? (100 * a) / b : 0), perMwh = (cost, kwh) => (kwh > 0 ? `$${(1000 * cost / kwh).toFixed(2)} per MWh` : "No usage");
    const sumPeaks = list.reduce((a, x) => a + x.peak.top.kw, 0), top = r.peak.top;
    const usable = (s) => { const a = s.readings, m = state.risk.months; return a.filter((x) => m[P.wallDate(x.wall).slice(0, 7)] && P.wallDate(x.wall) <= state.risk.prices_through); };
    const walls = meters.map((s) => { const u = usable(s); return [u[0].wall, u[u.length - 1].wall]; }), from = P.wallDate(Math.min(...walls.map((w) => w[0]))), to = P.wallDate(Math.max(...walls.map((w) => w[1])));
    const best = r.months.reduce((a, b) => (b.saved > a.saved ? b : a)), month = r.months.find((m) => m.month === state.month) || best;
    const mean = (f) => { const a = month.px.filter((_, i) => month.n[i] && f(i + 1)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }, rp = mean((h) => month.risk.includes(h)), op = mean((h) => !month.risk.includes(h));
    const plan = S.outlook(state.risk.months, new Date(), r).map((o) => o.tier ? { ...o, name: monthName(o.month), level: LEVEL[o.tier][0], todo: LEVEL[o.tier][1], avoid: o.flags.length ? cap(Ch.windows(o.flags)) : "None at 1% or more", chance: `${(o.peak * 100).toFixed(2)}%, ${Ch.windows([o.peakHe])}` } : { ...o, name: monthName(o.month), level: "Not out yet", todo: "ERCOT publishes each outlook about two months ahead.", avoid: "", chance: "" });
    const annual = S.yearly(list), share = (a, b) => (b > 0 ? `${((100 * a) / b).toFixed(1)}%` : "–"), md = (iso) => dateText(iso).split(",")[0], years = [...new Set(r.months.map((m) => m.month.slice(0, 4)))].map((y) => {
      const ms = r.months.filter((m) => m.month.startsWith(y)), cost = ms.reduce((a, m) => a + m.cost, 0), save = ms.reduce((a, m) => a + m.saved, 0) * p, a = from > `${y}-01-01` ? from : `${y}-01-01`, b = to < `${y}-12-31` ? to : `${y}-12-31`;
      return [a.endsWith("-01-01") && b.endsWith("-12-31") ? `${y}, full year` : `${y}, ${md(a)} to ${md(b)}`, usd(cost), usd(save), share(save, cost)];
    });
    const worst = plan.filter((o) => o.stress > 0).sort((a, b) => b.stress - a.stress)[0], gain = saved >= 1;
    const outside = r.noPrice ? [`${num(r.noPrice)} readings are outside the dates we have prices for (January 2024 to ${dateText(state.risk.prices_through)}) and are not included.`] : [];
    const averagePrice = perMwh(t.cost, t.kwh);
    return {
      averagePrice, outlookIntro, levelKey, many, r, pct, usd, saved, gain, before, after: before - saved, month, best, plan, from, to,
      name: state.name, idText: state.sample ? "" : many ? `${list.length} meters` : meters[0].label, sample: state.sample, zoneText: zoneName(state.zone) + " load zone", period: `${dateText(from)} to ${dateText(to)}`,
      made: `Prepared ${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`,
      headline: t.kwh <= 0 ? "There was no usage in this period" : gain ? `Moving ${pct} of your high-risk-hour usage could have saved about ${annual ? `${usd(annual.saved * p)} a year` : usd(saved)}` : `Shifting usage out of the high-risk hours would not have reduced cost in this period`,
      detail: `${gain && annual && usd(saved) !== usd(annual.saved * p) ? `The total from ${dateText(from)} to ${dateText(to)} is ${usd(saved)}. ` : ""}${gain && t.cost > 0 ? `That’s ${((100 * saved) / t.cost).toFixed(1)}% of your energy cost at ERCOT real-time prices. ` : ""}High-risk hours were ${part(t.riskKwh, t.kwh)}% of your usage but ${part(t.riskCost, t.cost)}% of your energy cost.`,
      summary: [["Usage", `${num(t.kwh)} kWh`], ["Energy cost at market prices", usd(t.cost)], ["Average price", averagePrice], ["Energy cost in high-risk hours", usd(t.riskCost)], [`Estimated savings, ${pct} shifted`, usd(saved)], ["Peak demand", top ? Ch.load(top.kw) : "Not available"]],
      costTitle: "What the moved usage would have cost",
      years: annual ? { head: ["Year", "Energy cost", "Estimated savings", "Savings as % of energy cost"], rows: years, foot: ["Average per year", usd(annual.cost), usd(annual.saved * p), share(annual.saved * p, annual.cost)] } : null,
      rangeText: fixed(11) >= 0 && fixed(14) >= 0
        ? `Prefer a set schedule? Moving it to the same window every day would have saved ${usd(fixed(11))} from 10 a.m. to 1 p.m. or ${usd(fixed(14))} from 1 to 4 p.m.`
        : `Prefer a set schedule? Estimated savingss from 10 a.m. to 1 p.m.: ${usd(fixed(11))}. From 1 to 4 p.m.: ${usd(fixed(14))}. Negative savings mean higher costs.`,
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
      notes: [...new Set([...outside, ...(many ? state.left : []), ...(many && mixedDates(meters) ? ["The meters cover different dates. Totals add up whatever each meter has."] : []), ...meters.flatMap((m) => m.notes.map((n) => (many && !n.whole ? `${m.label}: ` : "") + n.text))])],
    };
  }

  function render(jump) {
    const box = $("results"); box.hidden = false;
    box.innerHTML = `<div id="top"></div>
<div class="tools">${state.results.length > 1 ? `<label>Show<select id="view"><option value="all">Whole property</option>${state.results.map((r) => `<option value="${r.meter.key}">${esc(r.meter.label)}</option>`).join("")}</select></label>` : ""}
<label>How much of your high-risk-hour usage could you move? <span id="pct"></span><input type="range" id="share" min="5" max="50" step="5"></label></div>
<div class="actions" style="margin-bottom:44px"><button class="btn" id="pdf">Download PDF report</button><a href="contact.html?202612231200">Review these results with us</a></div>
<div class="block"><h2 id="costTitle"></h2><div id="cmp" style="max-width:820px;margin:20px 0 12px"></div><p id="range"></p></div>
<div class="block"><h2 id="dayTitle"></h2><p id="dayText" style="max-width:46em"></p><label style="max-width:240px;margin-bottom:22px">Month<select id="month"></select></label><div class="scroll day" id="day"></div></div>
<div class="block"><h2>Upcoming hours to watch</h2><p>${outlookIntro}</p><p class="fine">${levelKey}</p><div class="plan" id="plan"></div><p class="fine" id="stress" style="margin-top:18px;max-width:52em"></p></div>
<div class="block"><h2>Your peak demand</h2><p id="peak" style="max-width:46em"></p><p class="fine" id="peakNote" style="max-width:52em;margin:0"></p></div>
<div class="block" id="meterBlock"><h2>Results by meter</h2><div id="meterTable"></div><p class="fine" id="meterPeaks" style="margin-top:14px"></p></div>
<div class="block"><h2>Results by month</h2><div id="monthTable"></div></div>
<div class="block"><h2>About these estimates</h2><p id="caveat" style="max-width:46em"></p><ul id="notes" class="fine"></ul><p><a href="methodology.html?202612231200">Read the methodology</a></p></div>`;
    if ($("view")) { $("view").value = state.view; $("view").onchange = (e) => { state.view = e.target.value === "all" ? "all" : +e.target.value; state.month = null; fill(); }; }
    $("share").value = state.share * 100; $("share").oninput = (e) => { state.share = +e.target.value / 100; fill(); };
    $("month").onchange = (e) => { state.month = e.target.value; fill(); };
    $("pdf").onclick = async () => { const b = $("pdf"); b.disabled = true; b.textContent = "Preparing your report…"; try { const v = viewModel(), d = await RS.report.make(v); await new Promise((ok, no) => { try { d.getBlob((x) => { save(x, `Usage analysis - ${v.name.replace(/[^\w -]+/g, "").trim() || "property"}${v.many || state.results.length < 2 ? "" : " - " + v.idText}.pdf`); ok(); }); } catch (e) { no(e); } }); } catch (e) { console.warn(e); status("We couldn't create the PDF. Please try again.", true); } b.disabled = false; b.textContent = "Download PDF report"; };
    fill();
    if (jump) { box.focus({ preventScroll: true }); box.scrollIntoView(); }
  }
  function fill() {
    const v = viewModel();
    $("top").innerHTML = `<p class="fine" style="margin:0"><strong>${esc(v.name)}</strong> · ${v.idText ? esc(v.idText) + " · " : ""}${v.zoneText} · ${v.period}${v.sample ? " · Made-up usage, actual market prices" : ""}</p><div class="result"><div><p class="verdict">${esc(v.headline).replace(/(\$[\d,]+)/, "<b>$1</b>")}</p><p class="lead">${v.detail}</p>${v.years ? `<div id="years">${tbl(v.years)}</div>` : ""}</div><table class="sumtab"><tbody>${v.summary.map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join("")}</tbody></table></div>`;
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
