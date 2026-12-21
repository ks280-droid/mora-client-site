window.RS = window.RS || {};
(() => {
  const $ = (id) => document.getElementById(id), { charts: Ch, parse: P, savings: S, config } = RS, esc = Ch.esc;
  const usd = (n) => (n < -0.5 ? "-" : "") + "$" + Math.abs(Math.round(n)).toLocaleString("en-US"), num = (n) => Math.round(n).toLocaleString("en-US"), cents = (perKwh) => (perKwh * 100).toFixed(1) + "¢";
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

  if ($("heat")) S.risk().then((r) => {
    const all = Object.keys(r.months).sort().reverse(), max = Math.max(...all.flatMap((m) => r.months[m].eea)), t = new Date(), now = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
    const from = all.filter((m) => m >= now), ahead = from.length ? from : all.slice(0, 3), range = (ms) => (ms.length > 1 ? `${monthName(ms[ms.length - 1])} to ${monthName(ms[0])}` : monthName(ms[0]));
    $("heatSpan").innerHTML = `<option value="ahead">${range(ahead)}</option><option value="all">All months, ${range(all)}</option>`;
    const top = (m) => { const e = r.months[m].eea, v = Math.max(...e); return { m, v, h: e.indexOf(v) + 1 }; }, names = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0]);
    const draw = () => {
      const next = $("heatSpan").value === "ahead", ms = next ? ahead : all, tops = ms.map(top).filter((x) => x.v > 0), count = {}; for (const x of tops) count[x.h] = (count[x.h] || 0) + 1;
      const [h, k] = Object.entries(count).sort((a, b) => b[1] - a[1])[0] || [20, 0], high = tops.reduce((a, b) => (b.v > a.v ? b : a), { v: 0 });
      // the near view has few rows, so they are taller and print smaller values; the colours keep one scale in both views
      $("heat").innerHTML = Ch.heat(r.months, next ? [...ms].reverse() : ms, max, short, monthName, next ? 0.005 : 0.02); $("heat").classList.toggle("near", next);
      $("heatTitle").textContent = !tops.length ? "No hour shows a risk of a grid emergency" : !next ? `Grid risk peaked most often from ${Ch.windows([+h])}, in ${k} of ${tops.length} monthly outlooks` : k === ms.length ? `Grid risk peaks from ${Ch.windows([+h])} in ${names([...ms].reverse().map((m) => MN[+m.slice(5) - 1]))}` : `Grid risk ahead is highest from ${Ch.windows([high.h])} in ${monthName(high.m)}, at ${(high.v * 100).toFixed(1)}%`;
      $("heatSource").textContent = `Source: ERCOT Monthly Outlook for Resource Adequacy, ${range(ms)}. Local time.`;
      const box = $("heat").querySelector(".scroll"), cell = box.querySelectorAll(".h")[h - 1]; if (box.scrollWidth > box.clientWidth) box.scrollLeft = cell.offsetLeft - box.offsetLeft - 78 - (box.clientWidth - 78) / 2; // on a phone, open on that hour
    };
    $("heatText").textContent = "Each cell is the grid operator's estimated chance of an energy emergency in that hour of the month's peak-load day. Businesses with flexible load can plan around these hours.";
    $("heatSpan").onchange = draw; draw();
  });

  if ($("ticker") || $("daChart")) fetch("data/market.json").then((r) => r.json()).then((d) => {
    const last = d.days[d.days.length - 1], year = `${monthName(d.year[0])} to ${monthName(d.year[1])}`;
    if ($("ticker")) { $("ticker").innerHTML = `<span>${d.id} real-time price, $ per MWh, average for ${dateText(last)}</span>${zones.map((z) => `<span>${Z[z][0]}<b>${d2(d.zones[z].rt.daily.at(-1))}</b></span>`).join("")}<a href="market.html?202612212151">Market data</a>`; return; }
    $("mktName").textContent = d.name; $("mktDate").textContent = dateText(last);
    $("daZone").innerHTML = zones.map((z) => `<option value="${z}">${Z[z][0]}</option>`).join("");
    const width = (id) => Math.max(300, $(id).clientWidth), every = (n, k) => [...Array(n).keys()].filter((i) => i % k === 0 && i + k * 0.4 < n);
    function dayAhead() {
      const z = $("daZone").value, span = $("daSpan").value, daily = span === "daily", x = daily ? d.days : d.months, { rt, da } = d.zones[z], W = width("daChart"), name = daily ? dateText : monthName, over = rt[span].filter((v, i) => v > da[span][i]).length;
      $("daTitle").textContent = `Real-time averaged above day-ahead ${daily ? `on ${over} of the last ${x.length} days` : `in ${over} of ${x.length} months`} in ${Z[z][0]}`;
      $("daChart").innerHTML = Ch.lines({ W, label: `Day-ahead and real-time price, ${Z[z][0]} load zone`, series: [{ name: "Day-ahead", color: "#b8860b", vals: da[span] }, { name: "Real-time", color: "#26485f", vals: rt[span] }], ticks: every(x.length, Math.ceil(x.length / (W < 600 ? 4 : 8))).map((i) => [i, daily ? dayShort(x[i]) : short(x[i])]), tips: (i) => `${name(x[i])}\nDay-ahead ${d2(da[span][i])}\nReal-time ${d2(rt[span][i])}` });
      $("daNote").textContent = `$ per MWh. Over the last 12 full months (${year}), ${Z[z][0]} averaged ${d2(da.year)} day-ahead and ${d2(rt.year)} real-time.${!daily && d.partial ? ` ${monthName(d.months.at(-1))} is to date.` : ""} Source: ERCOT load zone prices, through ${dateText(last)}.`;
    }
    function byZone() {
      const W = width("zoneChart"), ser = (k) => zones.map((z) => ({ name: Z[z][0], color: Z[z][1], vals: d.zones[z].rt[k] })), tips = (k, name) => (i) => `${name(i)}\n` + zones.map((z) => `${Z[z][0]} ${d2(d.zones[z].rt[k][i])}`).join("\n");
      $("zoneChart").innerHTML = Ch.lines({ W, label: "Monthly average real-time price by load zone", series: ser("monthly"), ticks: every(d.months.length, W < 600 ? 12 : 6).map((i) => [i, short(d.months[i])]), tips: tips("monthly", (i) => monthName(d.months[i])) });
      $("hourChart").innerHTML = Ch.lines({ W, label: "Average real-time price by hour of day and load zone", series: ser("hourly"), ticks: [0, 6, 12, 18].map((i) => [i, Ch.clock(i)]), tips: tips("hourly", (i) => cap(Ch.windows([i + 1]))) });
    }
    const rank = [...zones].sort((a, b) => d.zones[b].rt.year - d.zones[a].rt.year), top = zones.map((z) => { const v = d.zones[z].rt.hourly; return v.indexOf(Math.max(...v)); }), a = Math.min(...top), b = Math.max(...top);
    $("zoneTitle").textContent = `${Z[rank[0]][0]} was the highest-priced zone over the last 12 months, at ${d2(d.zones[rank[0]].rt.year)} per MWh`;
    $("hourTitle").textContent = `Average real-time price by hour of day: every zone peaks between ${Ch.clock(a)} and ${Ch.clock(b + 1)}`;
    $("zoneNote").textContent = `$ per MWh. Hourly averages and the ranking cover ${year}.${d.partial ? ` ${monthName(d.months.at(-1))} is to date in the monthly chart.` : ""} Source: ERCOT real-time load zone prices, through ${dateText(last)}.`;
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
  const state = { sites: [], results: null, share: 0.2, view: "all", month: null, risk: null, next: 1 };
  // A starting suggestion only: some utilities cover more than one zone, so the visitor confirms it.
  const PREFIX = { 1008901: "LZ_HOUSTON", 1044372: "LZ_NORTH", 1017699: "LZ_NORTH", 1003278: "LZ_SOUTH", 1020404: "LZ_WEST" };
  const idText = (s) => (s.sample ? "Made-up data" : s.id ? `Meter ending ${s.id.slice(-4)}` : "");
  const status = (html, err) => ($("status").innerHTML = html ? `<div class="msg${err ? " err" : ""}">${html}</div>` : "");

  async function add(files) {
    const errors = []; $("pick").disabled = true;
    for (const f of files) {
      status(`Reading ${esc(f.name)}…`); await new Promise((r) => setTimeout(r, 30));
      try {
        for (const m of await P.readFile(f)) {
          const same = m.id && state.sites.find((s) => s.id === m.id);
          if (same) { // a second file for the same meter: join the two periods, keep one reading per interval
            const all = new Map([...same.readings, ...m.readings].map((r) => [r.utc, r])), over = same.readings.length + m.readings.length - all.size;
            same.readings = [...all.values()].sort((a, b) => a.utc - b.utc); same.first = Math.min(same.first, m.first); same.last = Math.max(same.last, m.last);
            same.notes = [...same.notes, ...m.notes, { text: `Joined with ${m.file}${over ? `; ${num(over)} readings were in both files and are counted once` : ""}.` }];
          } else state.sites.push({ ...m, key: state.next, name: `Site ${state.next++}`, zone: PREFIX[m.id.slice(0, 7)] || "", guessed: !!PREFIX[m.id.slice(0, 7)] });
        }
      } catch (e) { if (!(e instanceof P.FileError)) console.warn(e); errors.push(`<strong>${esc(f.name)}</strong>: ${esc(e instanceof P.FileError ? e.message : "We couldn't read this file. Please try saving it as CSV.")}`); }
    }
    $("pick").disabled = false; $("file").value = ""; status(errors.join("<br>"), true); listSites(); hideResults();
  }
  const hideResults = () => { state.results = null; $("results").hidden = true; };

  function listSites() {
    $("goRow").hidden = !state.sites.length;
    $("sites").innerHTML = state.sites.map((s) => `<div class="site" data-key="${s.key}"><header><div><h3>${esc(s.file)}</h3><div class="fine">${[idText(s), `${dateText(P.wallDate(s.first))} to ${dateText(P.wallDate(s.last - 15))}`, `${num(s.readings.reduce((a, r) => a + r.kwh, 0))} kWh`].filter(Boolean).join(" · ")}</div></div><button class="quiet" data-act="remove" aria-label="Remove ${esc(s.file)}">Remove</button></header>
<div class="grid"><label>Site name<input type="text" data-act="name" maxlength="60" value="${esc(s.name)}"></label>
<label>Load zone<select data-act="zone"><option value="">Choose your zone</option>${Object.entries(config.zones).map(([k, v]) => `<option value="${k}"${k === s.zone ? " selected" : ""}>${v}</option>`).join("")}</select><span class="hint">${s.guessed ? "Suggested from the meter number. Please confirm it with your supplier." : "The pricing area your site is in. Your supplier can confirm it."}</span></label></div>
${s.notes.filter((n) => n.warn).map((n) => `<div class="msg">${esc(n.text)}</div>`).join("")}${s.notes.some((n) => !n.warn) ? `<ul>${s.notes.filter((n) => !n.warn).map((n) => `<li>${esc(n.text)}</li>`).join("")}</ul>` : ""}</div>`).join("");
  }
  $("sites").addEventListener("input", (e) => { const s = state.sites.find((x) => x.key === +e.target.closest(".site").dataset.key), a = e.target.dataset.act; if (a === "name") { s.name = e.target.value.trim() || `Site ${s.key}`; if (state.results) render(); } if (a === "zone") { s.zone = e.target.value; hideResults(); } });
  $("sites").addEventListener("click", (e) => { if (e.target.dataset.act !== "remove") return; state.sites = state.sites.filter((x) => x.key !== +e.target.closest(".site").dataset.key); listSites(); hideResults(); status(""); });

  async function run() {
    const missing = state.sites.filter((s) => !s.zone);
    if (missing.length) { status(`Please choose a load zone for ${missing.map((s) => esc(s.name)).join(", ")}.`, true); document.querySelector(`.site[data-key="${missing[0].key}"] select`).focus(); return; }
    $("go").disabled = true; status("Matching your readings to ERCOT prices…"); await new Promise((r) => setTimeout(r, 30));
    try {
      state.risk = await S.risk();
      const res = [];
      for (const s of state.sites) res.push({ site: s, ...S.analyse(s, await S.prices(s.zone, s.readings[0].utc, s.readings[s.readings.length - 1].utc), state.risk.months) });
      const ok = res.filter((r) => r.months.length);
      if (!ok.length) { status(`Prices are available from January 2024 to ${dateText(state.risk.prices_through)}. Your readings are outside those dates.`, true); return; }
      const none = res.filter((r) => !r.months.length);
      status(none.length ? `${none.map((r) => esc(r.site.name)).join(", ")}: no readings between January 2024 and ${dateText(state.risk.prices_through)}, so not included.` : "");
      state.results = ok; state.view = ok.length > 1 ? "all" : ok[0].site.key; state.month = null; render(true);
    } catch (e) { console.warn(e); status("We couldn't load the ERCOT prices. Please check your connection and try again.", true); }
    finally { $("go").disabled = false; }
  }

  const LEVEL = { NORMAL: ["Normal", "No change to operations."], MONITOR: ["Monitor", "Confirm the load-reduction plan is current."], WATCH: ["Watch", "Schedule flexible equipment outside these hours."], ELEVATED: ["Elevated", "Prepare the full load-reduction plan."] };

  /** All the words and numbers for the current view, used by both the page and the PDF. */
  function viewModel() {
    const many = state.view === "all", list = many ? state.results : [state.results.find((r) => r.site.key === state.view)], r = many ? S.combine(list) : list[0], t = r.total, p = state.share, pct = Math.round(p * 100) + "%";
    const saved = t.saved * p, before = t.riskCost * p, fx = S.FIXED.map((h) => r.fixed[h] * p), lo = Math.min(...fx), hi = Math.max(...fx), sites = list.map((x) => x.site);
    const usable = (s) => { const a = s.readings, m = state.risk.months; return a.filter((x) => m[P.wallDate(x.wall).slice(0, 7)] && P.wallDate(x.wall) <= state.risk.prices_through); };
    const walls = sites.map((s) => { const u = usable(s); return [u[0].wall, u[u.length - 1].wall]; }), from = P.wallDate(Math.min(...walls.map((w) => w[0]))), to = P.wallDate(Math.max(...walls.map((w) => w[1])));
    const best = r.months.reduce((a, b) => (b.saved > a.saved ? b : a)), month = r.months.find((m) => m.month === state.month) || best, on = (f) => { const a = f(month.risk.map((h) => month.px[h - 1])); return a; };
    const rp = on((a) => a.reduce((x, y) => x + y, 0) / a.length), rest = month.px.filter((_, i) => !month.risk.includes(i + 1) && month.kw[i] > 0), op = rest.reduce((x, y) => x + y, 0) / rest.length;
    const plan = S.outlook(state.risk.months, new Date(), r).map((o) => o.tier ? { ...o, name: monthName(o.month), level: LEVEL[o.tier][0], todo: LEVEL[o.tier][1], avoid: o.flags.length ? cap(Ch.windows(o.flags)) : "None at 1% or more", chance: `${(o.peak * 100).toFixed(2)}%, ${Ch.windows([o.peakHe])}` } : { ...o, name: monthName(o.month), level: "Not out yet", todo: "ERCOT publishes each outlook about two months ahead.", avoid: "", chance: "" });
    const worst = plan.filter((o) => o.stress > 0).sort((a, b) => b.stress - a.stress)[0], gain = saved >= 1;
    const outside = r.noPrice ? [`${num(r.noPrice)} readings are outside the dates we have prices for (January 2024 to ${dateText(state.risk.prices_through)}) and are not included.`] : [];
    return {
      many, r, pct, usd, saved, gain, before, after: before - saved, month, best, plan, from, to,
      name: many ? `All ${list.length} sites` : sites[0].name, idText: many ? "" : idText(sites[0]), sample: sites.some((s) => s.sample),
      zoneText: [...new Set(sites.map((s) => config.zones[s.zone].split(" (")[0]))].join(", ") + (new Set(sites.map((s) => s.zone)).size > 1 ? " load zones" : " load zone"), period: `${dateText(from)} to ${dateText(to)}`,
      made: `Prepared ${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`,
      headline: gain ? `Shifting ${pct} of risk-hour usage would have saved about ${usd(saved)}` : `Shifting usage out of the risk hours would not have reduced cost in this period`,
      detail: `${gain ? `That is ${((100 * saved) / t.cost).toFixed(1)}% of the energy cost at ERCOT real-time prices. ` : ""}The risk hours held ${Math.round((100 * t.riskKwh) / t.kwh)}% of usage and ${Math.round((100 * t.riskCost) / t.cost)}% of energy cost.`,
      summary: [["Usage", `${num(t.kwh)} kWh`], ["Energy cost at market prices", usd(t.cost)], ["Average price", `${cents(t.cost / t.kwh)} per kWh`], ["Energy cost in risk hours", usd(t.riskCost)], [`Estimated saving, ${pct} shifted`, usd(saved)]],
      rangeText: `Shifting the same load to one fixed hour every day would have saved ${usd(lo)} to ${usd(hi)}, depending on the hour.`,
      dayTitle: `Average load and price by hour, ${monthName(month.month)}`,
      dayText: month.risk.length ? `Risk hours, ${Ch.windows(month.risk)}, are in orange. The average price was ${cents(rp / 1000)} per kWh in those hours and ${cents(op / 1000)} in the rest of the day.` : "ERCOT's outlook showed no risk hours in this month.",
      stress: worst ? `If prices reached ERCOT's $5,000/MWh limit in every hour to avoid on one ${worst.name} day, that usage would cost about ${usd(worst.stress)}. This is a stress test, not a forecast. It uses your average load from ${monthName(worst.loadMonth)}.` : "",
      sites: many ? { head: ["Site", "Usage, kWh", "Energy cost", "Cost in risk hours", "Estimated saving"], rows: list.map((x) => [x.site.name, num(x.total.kwh), usd(x.total.cost), usd(x.total.riskCost), usd(x.total.saved * p)]) } : null,
      table: { head: ["Month", "Risk hours", "Usage, kWh", "Energy cost", "Cost in risk hours", "Estimated saving"], rows: r.months.map((m) => [monthName(m.month), m.risk.length ? cap(Ch.windows(m.risk)) : "None", num(m.kwh), usd(m.cost), usd(m.riskCost), usd(m.saved * p)]), foot: ["Total", "", num(t.kwh), usd(t.cost), usd(t.riskCost), usd(saved)] },
      method: ["Each 15-minute reading is multiplied by ERCOT's real-time price for the same interval and load zone.", "Risk hours are the highest-probability hours in ERCOT's Monthly Outlook for Resource Adequacy, up to three per month.", `${pct} of the usage in those hours is shifted to the four cheapest 15-minute intervals within six hours, on the same day.`, "The saving is the difference in cost. The cheapest intervals are known only afterwards, so actual results will differ."],
      caveat: "This is an estimate from past usage and prices, not a guarantee. It assumes the site pays the market price. It covers the energy price only and excludes delivery, demand and supplier charges.",
      notes: [...outside, ...sites.flatMap((s) => s.notes.map((n) => (many ? `${s.name}: ` : "") + n.text))],
    };
  }

  function render(jump) {
    const box = $("results"); box.hidden = false;
    box.innerHTML = `<div id="top"></div>
<div class="tools">${state.results.length > 1 ? `<label>Site<select id="view"><option value="all">All sites</option>${state.results.map((r) => `<option value="${r.site.key}">${esc(r.site.name)}</option>`).join("")}</select></label>` : ""}
<label>Share of risk-hour usage shifted: <span id="pct"></span><input type="range" id="share" min="5" max="50" step="5"></label></div>
<div class="actions" style="margin-bottom:44px"><button class="btn" id="pdf">Download PDF report</button><a href="contact.html?202612212151">Discuss these results</a></div>
<div class="block"><h2>Cost of the shifted load</h2><div id="cmp" style="max-width:820px;margin:20px 0 12px"></div><p id="range"></p></div>
<div class="block"><h2 id="dayTitle"></h2><p id="dayText" style="max-width:46em"></p><label style="max-width:240px;margin-bottom:22px">Month<select id="month"></select></label><div class="scroll day" id="day"></div></div>
<div class="block"><h2>Hours to avoid in the coming months</h2><p>From ERCOT's outlook for the peak-load day of each month.</p><div class="plan" id="plan"></div><p class="fine" id="stress" style="margin-top:18px;max-width:52em"></p></div>
<div class="block" id="siteBlock"><h2>Results by site</h2><div id="siteTable"></div></div>
<div class="block"><h2>Results by month</h2><div id="monthTable"></div></div>
<div class="block"><h2>Basis of the estimate</h2><p id="caveat" style="max-width:46em"></p><ul id="notes" class="fine"></ul><p><a href="methodology.html?202612212151">Read the methodology</a></p></div>`;
    if ($("view")) { $("view").value = state.view; $("view").onchange = (e) => { state.view = e.target.value === "all" ? "all" : +e.target.value; state.month = null; fill(); }; }
    $("share").value = state.share * 100; $("share").oninput = (e) => { state.share = +e.target.value / 100; fill(); };
    $("month").onchange = (e) => { state.month = e.target.value; fill(); };
    $("pdf").onclick = async () => { const b = $("pdf"); b.disabled = true; b.textContent = "Preparing your report…"; try { const v = viewModel(), d = await RS.report.make(v); await new Promise((ok, no) => { try { d.getBlob((x) => { save(x, `Usage analysis - ${v.name.replace(/[^\w -]+/g, "").trim() || "site"}.pdf`); ok(); }); } catch (e) { no(e); } }); } catch (e) { console.warn(e); status("We couldn't create the PDF. Please try again.", true); } b.disabled = false; b.textContent = "Download PDF report"; };
    fill();
    if (jump) { box.focus({ preventScroll: true }); box.scrollIntoView(); }
  }
  function fill() {
    const v = viewModel();
$("top").innerHTML = `<p class="fine" style="margin:0"><strong>${esc(v.name)}</strong>, ${v.zoneText}, ${v.period}${v.sample ? ". <strong>Sample with made-up usage.</strong>" : ""}</p><div class="result"><div><p class="verdict">${esc(v.headline).replace(/(\$[\d,]+)/, "<b>$1</b>")}</p><p class="lead">${v.detail}</p></div><table class="sumtab"><tbody>${v.summary.map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join("")}</tbody></table></div>`;
    $("pct").textContent = v.pct; $("cmp").innerHTML = [["In the risk hours, as used", v.before, Ch.C.risk], ["Shifted to cheaper intervals the same day", v.after, Ch.C.blue]].map(([t, n, c]) => `<div class="cmp"><span>${t}</span><div><i style="width:${Math.max(0.5, (74 * Math.max(0, n)) / Math.max(v.before, v.after, 1))}%;background:${c}"></i><b>${usd(n)}</b></div></div>`).join(""); $("range").textContent = v.rangeText;
    $("month").innerHTML = v.r.months.map((m) => `<option value="${m.month}"${m === v.month ? " selected" : ""}>${monthName(m.month)}</option>`).join("");
    $("dayTitle").textContent = v.dayTitle; $("dayText").textContent = v.dayText; const d = $("day"); d.innerHTML = Ch.day(v.month); if (d.scrollWidth > d.clientWidth && v.month.risk.length) d.scrollLeft = (d.scrollWidth * (v.month.risk[v.month.risk.length - 1] + 2)) / 24 - d.clientWidth; // on a phone, open on the risk hours
    $("plan").innerHTML = v.plan.map((o) => `<div><div><h3>${o.name}</h3><span class="level ${o.tier || ""}">${o.level}</span></div><div>${o.avoid ? `<div class="avoid">${o.avoid}</div><span class="fine">Highest chance of a grid emergency: ${o.chance}</span>` : ""}</div><p>${o.todo}</p></div>`).join("");
    $("stress").textContent = v.stress; $("siteBlock").hidden = !v.many; if (v.many) $("siteTable").innerHTML = tbl(v.sites);
    $("monthTable").innerHTML = tbl(v.table); $("caveat").textContent = v.caveat; $("notes").innerHTML = v.notes.map((n) => `<li>${esc(n)}</li>`).join("");
  }

  function sample() {
    const m = P.readRows(P.parseCsv(RS.sample.csv()), "Sample factory (made-up data)")[0];
    state.sites = [{ ...m, key: 1, name: "Sample factory", zone: "LZ_NORTH", sample: true }]; state.next = 2; listSites(); run();
  }
  $("pick").onclick = () => $("file").click(); $("file").onchange = (e) => add([...e.target.files]);
  $("sample").onclick = () => { status("Preparing the sample…"); setTimeout(sample, 30); };
  $("template").onclick = () => save(new Blob([RS.sample.csv("2025-12-01", "2025-12-02")], { type: "text/csv" }), "interval-usage-template.csv");
  $("go").onclick = run; $("clear").onclick = () => { state.sites = []; listSites(); hideResults(); status(""); };
  let depth = 0; const D = $("drop");
  D.ondragenter = (e) => { e.preventDefault(); depth++; D.classList.add("over"); }; D.ondragleave = () => { if (--depth <= 0) { depth = 0; D.classList.remove("over"); } }; D.ondragover = (e) => e.preventDefault();
  D.ondrop = (e) => { e.preventDefault(); depth = 0; D.classList.remove("over"); add([...e.dataTransfer.files]); };
  for (const ev of ["dragover", "drop"]) window.addEventListener(ev, (e) => e.preventDefault()); // a missed drop must not open the file
  const fromHash = () => { if (location.hash === "#sample") sample(); };
  addEventListener("hashchange", fromHash); fromHash();
})();
