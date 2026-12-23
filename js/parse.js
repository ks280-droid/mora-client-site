// Reads interval meter files in the visitor's browser. Nothing here sends data anywhere.
window.RS = window.RS || {};
(() => {
  const DAY = 86400000;
  const p2 = (n) => String(n).padStart(2, "0");
  class FileError extends Error {}

  // --- US Central clock: DST from the second Sunday of March 2:00 to the first Sunday of November 2:00 ---
  const nthSunday = (y, m, n) => { const d = new Date(Date.UTC(y, m, 1)); return 1 + ((7 - d.getUTCDay()) % 7) + 7 * (n - 1); };
  const dstDays = {};
  const dst = (y) => dstDays[y] || (dstDays[y] = { spring: Date.UTC(y, 2, nthSunday(y, 2, 2)) / 60000, fall: Date.UTC(y, 10, nthSunday(y, 10, 1)) / 60000 });
  /** Local wall time (minutes since 1970, as if UTC) -> {utc, kind}; second=true picks the repeated (standard) hour. */
  function toUtc(wall, second) {
    const { spring, fall } = dst(new Date(wall * 60000).getUTCFullYear());
    if (wall >= spring + 120 && wall < spring + 180) return { utc: null, kind: "skipped" };
    if (wall >= fall + 60 && wall < fall + 120) return { utc: wall + (second ? 360 : 300), kind: "repeated" };
    return { utc: wall + (wall >= spring + 180 && wall < fall + 60 ? 300 : 360), kind: "" };
  }

  // --- cells ---
  function parseCsv(text) {
    const rows = []; let row = [], cell = "", q = false;
    const head = text.slice(0, 2000).split(/\r?\n/)[0];
    const sep = [",", "\t", ";"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
    for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === sep) { row.push(cell); cell = ""; }
      else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (c !== "\r") cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  /** -> whole days since 1970, or null */
  function day(v) {
    if (typeof v === "number") return v > 20000 && v < 80000 ? Math.floor(v) - 25569 : null;
    const s = String(v ?? "").trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return check(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/))) return check(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
    return /^\d{5}(\.\d+)?$/.test(s) ? day(+s) : null;
  }
  const check = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t / DAY : null; };
  /** -> minutes after midnight, or null */
  function minute(v) {
    if (typeof v === "number") return Math.round((v % 1) * 1440) % 1440;
    const m = String(v ?? "").trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp])?/);
    if (!m) return null;
    let h = +m[1]; if (m[3]) h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0);
    return h < 24 && +m[2] < 60 ? h * 60 + +m[2] : null;
  }
  const COLS = {
    esiid: ["esiid", "esi_id", "esi"], date: ["usage_date", "date"], rev: ["revision_date"],
    start: ["usage_start_time", "start_time"], kwh: ["usage_kwh", "kwh"], est: ["estimated_actual"],
    type: ["consumption_surplusgeneration", "consumption_generation", "type"],
  };
  function columns(row) {
    const names = row.map((c) => String(c ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""));
    const out = {}; for (const k in COLS) out[k] = names.findIndex((n) => COLS[k].includes(n)); return out;
  }

  /** Raw rows of one sheet (header included) -> one meter object per ESIID. */
  const readRows = (rows, fileName) => readSheets([{ rows }], fileName);
  const SHORT = /^\d(\.\d+)?e\+?\d+$/i; // a meter number Excel shortened, such as 1.04437E+16
  /** Every sheet of one file -> [{id, readings:[{utc, wall, kwh}], notes, first, last}], or {id, unusable} for a meter that can't be used. */
  function readSheets(sheets, fileName) {
    const meters = new Map(), skippedSheets = []; let bad = 0, cut = 0, used = 0, empty = 0;
    for (const { name, rows: all } of sheets) {
      const rows = all.filter((r) => r && r.some((c) => c !== "" && c != null));
      if (rows.length < 2) { empty++; continue; }
      let h = -1, col;
      for (let i = 0; i < Math.min(rows.length, 15) && h < 0; i++) { col = columns(rows[i]); if (col.date >= 0 && col.start >= 0 && col.kwh >= 0) h = i; }
      if (h < 0) { skippedSheets.push(name); continue; }
      used++; bad += collect(rows, h, col, meters);
      if ([16384, 65536, 1048576].includes(rows.length)) cut = rows.length;
    }
    if (!used) throw new FileError(empty === sheets.length ? "This file is empty." : "We couldn't find the usage date, start time and kWh columns. Please use the 15-minute interval export from Smart Meter Texas, or our template.");
    return finish(meters, { bad, cut, skippedSheets }, fileName);
  }
  /** Adds one sheet's readings to the meters. Returns the number of rows with no readable date or time. */
  function collect(rows, h, col, meters) {
    let bad = 0;
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i], d = day(r[col.date]), mi = minute(r[col.start]);
      if (d == null || mi == null) { bad++; continue; }
      const raw = col.esiid < 0 ? "" : r[col.esiid];
      const id = String(raw ?? "").trim().replace(/^'/, "");
      if (!meters.has(id)) meters.set(id, { rounded: (typeof raw === "number" && raw > Number.MAX_SAFE_INTEGER) || SHORT.test(id), slots: new Map(), surplus: 0, blank: 0, revised: 0, skipped: 0 });
      const m = meters.get(id);
      if (col.type >= 0 && /surplus|generation/i.test(r[col.type] ?? "")) { m.surplus++; continue; }
      const kv = r[col.kwh], kwh = typeof kv === "number" ? kv : String(kv ?? "").trim() === "" ? NaN : +String(kv).replace(/,/g, "");
      if (!Number.isFinite(kwh)) { m.blank++; continue; }
      const wall = d * 1440 + mi, rev = col.rev < 0 ? 0 : day(r[col.rev]) ?? 0, est = col.est >= 0 && /^e/i.test(String(r[col.est] ?? "").trim());
      const slot = m.slots.get(wall);
      // Without a full meter number, two readings for one time may be two meters. Never guess: ask for the original.
      if (slot && (m.rounded || (!id && rev === slot.rev))) {
        const twice = toUtc(wall, false).kind === "repeated";
        if (twice ? slot.v.length > 1 && !slot.v.some((x) => x.kwh === kwh) : slot.v[0].kwh !== kwh) throw new FileError(m.rounded
          ? "Excel shortened the meter numbers in this file, and it has different readings for the same times. We can't tell the meters apart. Please use the original CSV export, without opening it in Excel first."
          : "This file has different readings for the same times and no meter numbers. Please fill in the meter number column, or use one file per meter.");
      }
      if (!slot || rev > slot.rev) { if (slot) m.revised++; m.slots.set(wall, { rev, v: [{ kwh, est }] }); }
      else if (rev < slot.rev) m.revised++;
      else slot.v.push({ kwh, est });
    }
    return bad;
  }
  function finish(meters, { bad, cut, skippedSheets }, fileName) {
    if (!meters.size) throw new FileError("We couldn't read any dates and times in this file.");
    const out = [];
    for (const [id, m] of meters) {
      const readings = [], minutes = new Set(), unusable = (why) => out.push({ id: m.rounded ? "" : id, file: fileName, unusable: meters.size > 1 ? why.replace("This file", "This meter").replace("in this file", "for this meter") : why, readings: [], notes: [] }); let dup = 0;
      for (const [wall, s] of m.slots) {
        minutes.add(wall % 60);
        const a = toUtc(wall, false);
        if (a.kind === "skipped") { m.skipped++; continue; }
        if (a.kind === "repeated" && s.v.length > 1) {
          readings.push({ utc: a.utc, wall, ...s.v[0] }, { utc: toUtc(wall, true).utc, wall, ...s.v[1] }); dup += s.v.length - 2;
        } else { readings.push({ utc: a.utc, wall, ...s.v[s.v.length - 1] }); dup += s.v.length - 1; }
      }
      if (!readings.length) { unusable(m.surplus ? "This file only has solar surplus readings. We need the consumption readings." : "We couldn't find any usage readings in this file."); continue; }
      if ([...minutes].some((x) => x % 15) || (readings.length > 1 && minutes.size === 1) || (readings.length > 8 && minutes.size !== 4)) {
        unusable(minutes.size === 1 && minutes.has(0) ? "This file has hourly readings. We need 15-minute readings." : "These readings aren't on a 15-minute schedule. We need 15-minute readings."); continue;
      }
      readings.sort((a, b) => a.utc - b.utc);
      const first = readings[0], last = readings[readings.length - 1];
      const gaps = (last.utc - first.utc) / 15 + 1 - readings.length, est = readings.filter((r) => r.est).length, notes = [];
      const n = (x, one, many) => `${x.toLocaleString("en-US")} ${x === 1 ? one : many}`;
      if (cut) notes.push({ whole: true, warn: true, text: `This file stops at exactly ${cut.toLocaleString("en-US")} rows, so Excel probably cut it off. For the full period, please use the CSV export.` });
      if (skippedSheets.length) notes.push({ whole: true, text: `We couldn't use ${skippedSheets.length === 1 ? "this sheet" : "these sheets"}: ${skippedSheets.join(", ")}. The usage date, start time or kWh column is missing.` });
      if (gaps > 0) notes.push({ text: `${n(gaps, "reading is", "readings are")} missing between the first and last date. We left them out.` });
      if (m.blank) notes.push({ text: `${n(m.blank, "reading was", "readings were")} blank and left out.` });
      if (est) notes.push({ text: `${n(est, "reading is", "readings are")} marked as an estimate by the utility.` });
      if (m.revised || dup) notes.push({ text: `${n(m.revised + dup, "older or repeated reading was", "older or repeated readings were")} replaced by the latest one.` });
      if (m.surplus) notes.push({ text: `${n(m.surplus, "solar surplus reading was", "solar surplus readings were")} left out.` });
      if (m.skipped) notes.push({ text: `${n(m.skipped, "reading falls", "readings fall")} in the hour skipped when clocks go forward. We left ${m.skipped === 1 ? "it" : "them"} out.` });
      if (bad) notes.push({ whole: true, text: `${n(bad, "row", "rows")} had no readable date or time.` });
      if (m.rounded) notes.push({ text: "Excel rounded the meter number, so we don't show it." });
      out.push({ id: m.rounded ? "" : id, file: fileName, readings, notes, first: first.wall, last: last.wall + 15 });
    }
    if (out.every((m) => m.unusable)) throw new FileError(out[0].unusable);
    return out;
  }

  const load = {};
  function script(src) { return load[src] || (load[src] = new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { delete load[src]; no(new FileError("Part of the page didn't load. Please check your connection and try again.")); }; document.head.append(s); })); }

  async function readFile(file) {
    if (!/\.(csv|txt|xls|xlsx)$/i.test(file.name)) throw new FileError("Please choose a CSV, XLS or XLSX file.");
    if (file.size > 80e6) throw new FileError("This file is larger than 80 MB. Please split it by year.");
    if (/\.(csv|txt)$/i.test(file.name)) return readRows(parseCsv(await file.text()), file.name);
    await script("vendor/xlsx.full.min.js");
    let book;
    try { book = XLSX.read(await file.arrayBuffer(), { dense: true }); } catch (e) { throw new FileError("We couldn't open this Excel file. If it has a password, please remove it, or save it as CSV."); }
    return readSheets(book.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, raw: true, defval: "" }) })), file.name);
  }

  const wallDate = (wall) => { const d = new Date(wall * 60000); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`; };
  RS.parse = { readFile, readRows, parseCsv, toUtc, dst, wallDate, FileError, script };
})();
