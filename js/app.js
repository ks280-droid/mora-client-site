window.RS = window.RS || {};
(() => {
  const $ = (id) => document.getElementById(id), { charts: Ch, parse: P, savings: S, config } = RS, esc = Ch.esc;
  const usd = (n) => (n < -0.5 ? "-" : "") + "$" + Math.abs(Math.round(n)).toLocaleString("en-US"), num = (n) => Math.round(n).toLocaleString("en-US"), cents = (perKwh) => (perKwh * 100).toFixed(1) + "¢";
  const MN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthName = (m) => `${MN[+m.slice(5) - 1]} ${m.slice(0, 4)}`, dateText = (iso) => `${MN[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}, ${iso.slice(0, 4)}`;

  $("menu").onclick = () => { const o = $("nav").classList.toggle("open"); $("menu").setAttribute("aria-expanded", o); };

  // --- hover/tap label for chart bars ---
  const tip = document.createElement("div"); tip.style.cssText = "position:fixed;pointer-events:none;display:none;background:#1c2b38;color:#fff;font-size:15px;line-height:1.35;padding:6px 10px;border-radius:4px;z-index:20;max-width:280px"; document.body.append(tip);
  const hover = (e) => { const t = e.target.closest && e.target.closest("[data-tip]"); if (!t) { tip.style.display = "none"; return; } tip.textContent = t.dataset.tip; tip.style.display = "block"; tip.style.left = Math.max(6, Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8)) + "px"; tip.style.top = Math.max(6, e.clientY - tip.offsetHeight - 12) + "px"; };
  document.addEventListener("pointermove", hover); document.addEventListener("pointerdown", hover); document.addEventListener("scroll", () => (tip.style.display = "none"), true);

  function save(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }

  // ---------------------------------------------------------------- home
  if ($("homeChart")) fetch("data/typical_day.json").then((r) => r.json()).then((d) => {
    const hi = d.px.indexOf(Math.max(...d.px)), lo = d.px.indexOf(Math.min(...d.px));
    $("homeTitle").textContent = `Power cost ${(d.px[hi] / d.px[lo]).toFixed(1)} times as much from ${Ch.windows([hi + 1])} as from ${Ch.windows([lo + 1])}`;
    $("homeChart").innerHTML = Ch.price(d.px);
    $("homeNote").textContent = `ERCOT real-time price, North load zone, ${d.frm} to ${d.to}. The four most expensive hours are in orange.`;
  });

  // ---------------------------------------------------------------- how it works
  if ($("heat")) S.risk().then((r) => {
    $("through").textContent = dateText(r.prices_through);
    const stops = [[0, 255, 255, 255], [0.1, 253, 243, 223], [0.2, 249, 217, 140], [0.45, 242, 181, 61], [0.7, 224, 108, 108], [1, 158, 42, 42]], ms = Object.keys(r.months).reverse(), max = Math.max(...ms.flatMap((m) => r.months[m].eea));
    const color = (v) => { const t = v / max; let i = 1; while (i < 5 && t > stops[i][0]) i++; const [a, b] = [stops[i - 1], stops[i]], f = (t - a[0]) / (b[0] - a[0]); return `rgb(${[1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * f))})`; };
    $("heat").innerHTML = "<span></span>" + [...Array(24)].map((_, i) => `<span style="text-align:left;white-space:nowrap">${i % 3 ? "" : Ch.clock(i)}</span>`).join("") + ms.map((m) => `<span class="m">${monthName(m)}</span>` + r.months[m].eea.map((v, i) => `<span style="background:${color(v)}${v / max > 0.8 ? ";color:#fff" : ""}" data-tip="${monthName(m)}, ${Ch.windows([i + 1])}: ${(v * 100).toFixed(2)}% chance">${v >= 0.02 ? (v * 100 + 1e-9).toFixed(1) : ""}</span>`).join("")).join("");
  });

  // ---------------------------------------------------------------- contact
  if ($("contactForm") && config.CONTACT_ENDPOINT) {
    const f = $("contactForm"); f.hidden = false;
    f.onsubmit = async (e) => {
      e.preventDefault(); const b = f.querySelector("button"), out = $("formStatus"), data = Object.fromEntries(new FormData(f)); b.disabled = true;
      const say = (t, bad) => (out.innerHTML = `<p class="msg${bad ? " err" : ""}">${t}</p>`);
      try { const r = await fetch(config.CONTACT_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }); if (!r.ok) throw 0; f.reset(); say("Thank you. We'll be in touch."); }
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
<label>Load zone<select data-act="zone"><option value="">Choose your zone</option>${Object.entries(config.zones).map(([k, v]) => `<option value="${k}"${k === s.zone ? " selected" : ""}>${v}</option>`).join("")}</select><span class="hint">${s.guessed ? "Our guess from the meter number. Please check it with your supplier." : "The pricing area your site is in. Your supplier can confirm it."}</span></label></div>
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
      if (!ok.length) { status(`We have prices from January 2024 to ${dateText(state.risk.prices_through)}. Your readings are outside those dates.`, true); return; }
      const none = res.filter((r) => !r.months.length);
      status(none.length ? `${none.map((r) => esc(r.site.name)).join(", ")}: no readings between January 2024 and ${dateText(state.risk.prices_through)}, so not included.` : "");
      state.results = ok; state.view = ok.length > 1 ? "all" : ok[0].site.key; state.month = null; render(true);
    } catch (e) { console.warn(e); status("We couldn't load the ERCOT prices. Please check your connection and try again.", true); }
    finally { $("go").disabled = false; }
  }

  const LEVEL = { NORMAL: ["Normal", "Run as usual."], MONITOR: ["Monitor", "Check that your plan for reducing load is up to date."], WATCH: ["Watch", "Schedule flexible equipment outside these hours."], ELEVATED: ["Elevated", "Get your full load-reduction plan ready."] };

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
      headline: gain ? `You could have saved about ${usd(saved)} by moving ${pct} of your risk-hour usage to cheaper times` : `Moving usage out of the riskiest hours would not have saved you money in this period`,
      detail: `That is ${((100 * saved) / t.cost).toFixed(1)}% of your ${usd(t.cost)} energy cost at ERCOT market prices. The riskiest hours were ${Math.round((100 * t.riskKwh) / t.kwh)}% of your usage and ${Math.round((100 * t.riskCost) / t.cost)}% of that cost.`,
      rangeText: `Moving the same load to one fixed hour every day would have saved ${usd(lo)} to ${usd(hi)}, depending on the hour.`,
      dayTitle: `Your average day in ${monthName(month.month)}`,
      dayText: month.risk.length ? `The riskiest hours, ${Ch.windows(month.risk)}, are in orange. Power cost ${cents(rp / 1000)} per kWh in those hours and ${cents(op / 1000)} in the rest of the day, on average.` : "ERCOT's outlook showed no risk hours in this month.",
      stress: worst ? `If prices reached ERCOT's $5,000/MWh limit in every hour to avoid on one ${worst.name} day, that usage would cost about ${usd(worst.stress)}. This is a stress test, not a forecast. It uses your average load from ${monthName(worst.loadMonth)}.` : "",
      sites: many ? { head: ["Site", "Usage, kWh", "Energy cost", "Cost in risk hours", "Could have saved"], rows: list.map((x) => [x.site.name, num(x.total.kwh), usd(x.total.cost), usd(x.total.riskCost), usd(x.total.saved * p)]) } : null,
      table: { head: ["Month", "Risk hours", "Usage, kWh", "Energy cost", "Cost in risk hours", "Could have saved"], rows: r.months.map((m) => [monthName(m.month), m.risk.length ? cap(Ch.windows(m.risk)) : "None", num(m.kwh), usd(m.cost), usd(m.riskCost), usd(m.saved * p)]), foot: ["Total", "", num(t.kwh), usd(t.cost), usd(t.riskCost), usd(saved)] },
      method: ["We multiplied each 15-minute meter reading by ERCOT's real-time price for the same 15 minutes and load zone.", "We took each month's riskiest hours, up to three, from ERCOT's Monthly Outlook for Resource Adequacy.", `We moved ${pct} of the usage in those hours to the four cheapest 15-minute periods within six hours, on the same day.`, "The saving is the difference between the two costs. The cheapest periods are only known afterwards, so real results will differ."],
      caveat: "This is an estimate from past usage and prices, not a guarantee. It assumes you pay the market price. It covers the energy price only, not delivery, demand or supplier charges.",
      notes: [...outside, ...sites.flatMap((s) => s.notes.map((n) => (many ? `${s.name}: ` : "") + n.text))],
    };
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const tbl = (t) => `<div class="scroll"><table><thead><tr>${t.head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody>${t.foot ? `<tfoot><tr>${t.foot.map((c) => `<td>${c}</td>`).join("")}</tr></tfoot>` : ""}</table></div>`;

  function render(jump) {
    const box = $("results"); box.hidden = false;
    box.innerHTML = `<div id="top"></div>
<div class="tools">${state.results.length > 1 ? `<label>Show<select id="view"><option value="all">All sites together</option>${state.results.map((r) => `<option value="${r.site.key}">${esc(r.site.name)}</option>`).join("")}</select></label>` : ""}
<label>How much of your risk-hour usage could you move? <span id="pct"></span><input type="range" id="share" min="5" max="50" step="5"></label></div>
<div class="actions" style="margin-bottom:48px"><button class="btn" id="pdf">Download PDF report</button><a class="btn line" href="contact.html">Talk to us</a></div>
<div class="block"><h2>What the load you move would have cost</h2><div id="cmp" style="max-width:900px;margin:24px 0 14px"></div><p id="range"></p></div>
<div class="block"><h2 id="dayTitle"></h2><p id="dayText" style="max-width:46em"></p><label style="max-width:240px;margin-bottom:22px">Month<select id="month"></select></label><div class="scroll day" id="day"></div></div>
<div class="block"><h2>Hours to avoid in the coming months</h2><p>From ERCOT's outlook for the busiest day of each month.</p><div class="plan" id="plan"></div><p class="fine" id="stress" style="margin-top:18px;max-width:52em"></p></div>
<div class="block" id="siteBlock"><h2>By site</h2><div id="siteTable"></div></div>
<div class="block"><h2>Month by month</h2><div id="monthTable"></div></div>
<div class="block"><h2>Before you use these numbers</h2><p id="caveat" style="max-width:46em"></p><ul id="notes" class="fine"></ul><p><a href="how-it-works.html">See how we work this out</a></p></div>`;
    if ($("view")) { $("view").value = state.view; $("view").onchange = (e) => { state.view = e.target.value === "all" ? "all" : +e.target.value; state.month = null; fill(); }; }
    $("share").value = state.share * 100; $("share").oninput = (e) => { state.share = +e.target.value / 100; fill(); };
    $("month").onchange = (e) => { state.month = e.target.value; fill(); };
    $("pdf").onclick = async () => { const b = $("pdf"); b.disabled = true; b.textContent = "Preparing your report…"; try { const v = viewModel(), d = await RS.report.make(v); await new Promise((ok, no) => { try { d.getBlob((x) => { save(x, `Energy savings report - ${v.name.replace(/[^\w -]+/g, "").trim() || "site"}.pdf`); ok(); }); } catch (e) { no(e); } }); } catch (e) { console.warn(e); status("We couldn't create the PDF. Please try again.", true); } b.disabled = false; b.textContent = "Download PDF report"; };
    fill();
    if (jump) { box.focus({ preventScroll: true }); box.scrollIntoView(); }
  }
  function fill() {
    const v = viewModel();
    $("top").innerHTML = `<p class="fine" style="margin:0"><strong>${esc(v.name)}</strong> · ${v.period} · ${v.zoneText}${v.sample ? " · <strong>Sample with made-up usage</strong>" : ""}</p><p class="verdict">${esc(v.headline).replace(/(about )(\$[\d,]+)/, "$1<b>$2</b>")}</p><p class="lead" style="max-width:40em">${v.detail}</p>`;
    $("pct").textContent = v.pct; $("cmp").innerHTML = [["In the risk hours, as you used it", v.before, Ch.C.risk], ["Moved to cheaper hours the same day", v.after, Ch.C.blue]].map(([t, n, c]) => `<div class="cmp"><span>${t}</span><div><i style="width:${Math.max(0.5, (74 * Math.max(0, n)) / Math.max(v.before, v.after, 1))}%;background:${c}"></i><b>${usd(n)}</b></div></div>`).join(""); $("range").textContent = v.rangeText;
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
