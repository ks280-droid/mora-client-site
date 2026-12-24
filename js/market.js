// Market data: the price ticker and grid-risk heatmap on the home page, and every chart on the market page.
(() => {
  const $ = (id) => document.getElementById(id), { charts: Ch, savings: S, config } = RS, { MN, monthName, dateText, cap, tbl } = RS.ui;

  const Z = config.zoneShort, zones = Object.keys(Z), d2 = (n) => "$" + n.toFixed(2), short = (m) => `${MN[+m.slice(5) - 1].slice(0, 3)} ${m.slice(0, 4)}`, dayShort = (d) => `${MN[+d.slice(5, 7) - 1].slice(0, 3)} ${+d.slice(8)}`;

  // parts of the day, by hour-ending
  const PARTS = [["morning", 6, 12], ["afternoon", 13, 17], ["evening", 18, 24], ["overnight", 1, 5]], partOf = (he) => PARTS.find(([, a, b]) => he >= a && he <= b)[0];
  /** "winter" when all the outlook months fall in one season, else "". */
  const season = (list) => { const s = new Set(list.map((o) => ["winter", "spring", "summer", "fall"][Math.floor((+o.month.slice(5) % 12) / 3)])); return s.size === 1 ? [...s][0] : ""; };

  const outlook = S.risk().then((r) => {
    const all = Object.keys(r.months).sort().reverse(), max = Math.max(...all.flatMap((m) => r.months[m].eea)), t = new Date(), now = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
    const from = all.filter((m) => m >= now), ahead = from.length ? from : all.slice(0, 3), range = (ms) => (ms.length > 1 ? `${monthName(ms[ms.length - 1])} to ${monthName(ms[0])}` : monthName(ms[0]));
    $("heatSpan").innerHTML = `<option value="ahead">${range(ahead)}</option><option value="all">All months, ${range(all)}</option>`;
    const top = (m) => { const e = r.months[m].eea, v = Math.max(...e); return { v, h: e.indexOf(v) + 1 }; };
    // the same hours as "Upcoming hours to watch" on the usage analysis page
    const watch = S.outlook(r.months, t, null).filter((o) => o.tier), parts = PARTS.filter(([, a, b]) => watch.some((o) => o.flags.some((h) => h >= a && h <= b))).map((x) => x[0]), names = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0]);
    const when = season(watch) ? `this ${season(watch)}` : "in the coming months";
    const title = !watch.length ? `ERCOT’s latest published outlook, ${range(ahead)}` : parts.length ? `Hours to watch ${when}: ${names(parts.map((p) => (p === "overnight" ? p : p + "s")))}` : `No hours above zero in ERCOT’s outlook ${when}`;
    $("heatHours").innerHTML = watch.map((o) => `<li><strong>${MN[+o.month.slice(5) - 1]}:</strong> ${o.flags.length ? Ch.windows(o.flags) : "no hours above zero"}</li>`).join("");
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
    $("heatText").textContent = "ERCOT estimates the chance of a grid emergency for each hour of the month’s highest-demand day. Real-time prices can rise sharply when supply is tight, so index customers may want to plan flexible usage around the highest-ranked hours. We list up to three per month, with the highest chance above zero. Other hours can still carry risk.";
    $("heatSpan").onchange = draw; draw();
    return watch;
  }).catch(() => {
    $("heatSpan").disabled = true;
    $("heatText").textContent = "Grid outlook unavailable. Refresh the page to try again.";
    return [];
  });

  fetch("data/market.json").then(r => {
    if (!r.ok) throw new Error("Market data unavailable");
    return r.json();
  }).then((d) => {
    const last = d.days[d.days.length - 1], year = `${monthName(d.year[0])} to ${monthName(d.year[1])}`;
    if ($("ticker")) { $("ticker").innerHTML = `<span>${d.id} real-time price, $ per MWh, average for ${dateText(last)}</span>${zones.map((z) => `<span>${Z[z][0]}<b>${d2(d.zones[z].rt.daily.at(-1))}</b></span>`).join("")}<a href="market.html?202612241230">Market data</a>`; return; }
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
    outlook.then(watch => {
      const ahead = watch.filter(o => o.peak > 0), risk = new Set(ahead.map((o) => partOf(o.peakHe))), price = new Set(top.map(partOf)), [x] = risk, [y] = price, say = (p) => (p === "overnight" ? p : `in the ${p}`);
      if (risk.size !== 1 || price.size !== 1 || x === y) return;
      $("riskPrice").textContent = `High-risk hours and high-price hours aren’t always the same. ${season(ahead) ? `This ${season(ahead)}’s highest grid risk` : "The highest grid risk in the coming months"} is ${say(x)}, while prices over the past year peaked ${say(y)}.`; $("riskPrice").hidden = false;
    });
    $("zoneNote").textContent = `Prices in $ per MWh. Hourly averages and the zone comparison cover ${year}.${d.partial ? ` In the monthly chart, ${monthName(d.months.at(-1))} is a partial month.` : ""} Source: ERCOT real-time load zone prices, through ${dateText(last)}.`;
    $("zoneTable").innerHTML = tbl({ head: ["Month", ...["real-time", "day-ahead"].flatMap((k) => zones.map((z) => `${Z[z][0]}, ${k}`))], rows: d.months.map((m, i) => [monthName(m), ...["rt", "da"].flatMap((k) => zones.map((z) => d2(d.zones[z][k].monthly[i])))]).reverse() });
    const draw = () => { dayAhead(); byZone(); }; $("daZone").onchange = $("daSpan").onchange = dayAhead; draw();
    let w = innerWidth, t; addEventListener("resize", () => { if (innerWidth === w) return; w = innerWidth; clearTimeout(t); t = setTimeout(draw, 150); });
  }).catch(() => {
    const message = "Market prices unavailable. Refresh the page to try again.";
    if ($("ticker")) { $("ticker").textContent = message; return; }
    $("mktName").parentElement.textContent = message;
    $("daZone").disabled = $("daSpan").disabled = true;
    $("zoneTable").closest("details").hidden = true;
  });
})();
