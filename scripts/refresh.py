"""Rebuild only public ERCOT data, without changing the website or using client files."""
import io
import json
import math
import re
import struct
import time
import zipfile
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.request import urlopen
from zoneinfo import ZoneInfo

import pandas as pd

DATA = Path(__file__).resolve().parents[1] / "data"
BASE = "https://www.ercot.com"
TZ = ZoneInfo("America/Chicago")
ZONES = ("LZ_NORTH", "LZ_HOUSTON", "LZ_SOUTH", "LZ_WEST")


def fetch(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=120) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(5 * (attempt + 1))


def documents(report, prefix):
    listing = json.loads(fetch(f"{BASE}/misapp/servlets/IceDocListJsonWS?reportTypeId={report}"))
    docs = {}
    for entry in listing["ListDocsByRptTypeRes"]["DocumentList"]:
        doc = entry["Document"]
        match = re.fullmatch(prefix + r"_(\d{4})", doc["FriendlyName"], re.I)
        if match:
            year = int(match[1])
            docs[year] = max(docs.get(year, doc), doc, key=lambda x: x["PublishDate"])
    return docs


def workbook(doc, rt):
    print("Reading", doc["FriendlyName"], doc["PublishDate"], flush=True)
    raw = fetch(f"{BASE}/misdownload/servlets/mirDownload?doclookupId={int(doc['DocID'])}")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        name, = [n for n in archive.namelist() if n.lower().endswith(".xlsx")]
        sheets = pd.read_excel(io.BytesIO(archive.read(name)), sheet_name=None, engine="calamine")
    key = "Settlement Point Name" if rt else "Settlement Point"
    parts = []
    for sheet in sheets.values():
        if sheet.empty:
            continue
        sheet = sheet.rename(columns=str.strip)
        keep = sheet[key].isin(ZONES)
        if rt:
            keep &= sheet["Settlement Point Type"] == "LZ"
        parts.append(sheet[keep])
    frame = pd.concat(parts, ignore_index=True)
    if rt:
        mins = (frame["Delivery Hour"] - 1) * 60 + (frame["Delivery Interval"] - 1) * 15
    else:
        mins = (frame["Hour Ending"].astype(str).str[:2].astype(int) - 1) * 60
    local = pd.to_datetime(frame["Delivery Date"], format="%m/%d/%Y") + pd.to_timedelta(mins, unit="min")
    first = frame["Repeated Hour Flag"].eq("N").values
    frame["utc"] = local.dt.tz_localize("America/Chicago", ambiguous=first).dt.tz_convert("UTC")
    return {z: group.set_index("utc")["Settlement Point Price"].astype(float).sort_index()
            for z, group in frame.groupby(key)}


def check_year(series, year, minutes):
    start = pd.Timestamp(year=year, month=1, day=1, tz=TZ).tz_convert("UTC")
    end = series.index[-1] + pd.Timedelta(minutes=minutes)
    local_end = end.tz_convert(TZ)
    if local_end != local_end.normalize() or local_end.date() > date(year + 1, 1, 1):
        raise ValueError(f"Incomplete or invalid trading day: {local_end}")
    expected = pd.date_range(start, end, freq=f"{minutes}min", inclusive="left")
    if not series.index.equals(expected) or not all(map(math.isfinite, series)):
        raise ValueError(f"Missing, duplicate or invalid price in {year}")
    return local_end.date() - timedelta(days=1)


def prices(previous, today):
    rt = documents(13061, "RTMLZHBSPP")
    da = documents(13060, "DAMLZHBSPP")
    years = list(range(2024, min(max(rt), max(da), today.year) + 1))
    if not set(previous["price_years"]).issubset(years):
        raise ValueError("ERCOT listing would remove an existing year")
    rows = {z: {"rt": [], "da": []} for z in ZONES}
    files = {}
    for year in years:
        real, ahead = workbook(rt[year], True), workbook(da[year], False)
        ends = {check_year(real[z], year, 15) for z in ZONES}
        da_ends = {check_year(ahead[z], year, 60) for z in ZONES}
        if len(ends) != 1 or len(da_ends) != 1:
            raise ValueError("Zones have different end dates")
        cut = min(ends.pop(), da_ends.pop(), today - timedelta(days=1))
        if year != years[-1] and cut != date(year, 12, 31):
            raise ValueError("Incomplete historical year")
        until = pd.Timestamp(cut + timedelta(days=1), tz=TZ)
        for z in ZONES:
            for kind, frame in (("rt", real), ("da", ahead)):
                values = frame[z][frame[z].index < until]
                rows[z][kind].extend(zip(values.index.to_pydatetime(), values.tolist()))
                if kind == "rt":
                    files[f"prices/{z}_{year}.json"] = dict(start=int(values.index[0].timestamp() // 60),
                                                           p=[round(v*100) for v in values])
    if cut.isoformat() < previous["prices_through"] or (today - cut).days > 10:
        raise ValueError(f"Stale or regressing ERCOT coverage: {cut}")
    return rows, files, years, cut.isoformat()


def market(rows, cut):
    last = date.fromisoformat(cut)
    whole = (last + timedelta(days=1)).day == 1
    days = [(last - timedelta(days=n)).isoformat() for n in reversed(range(90))]
    months = [str(m) for m in pd.period_range("2024-01", cut[:7], freq="M")]
    year = (months if whole else months[:-1])[-12:]

    def avg(values):
        # ERCOT prices are in cents. Round exact half-cent averages away from zero.
        cents = sum(round(v * 100) for v in values)
        rounded = (2 * abs(cents) + len(values)) // (2 * len(values))
        return (-rounded if cents < 0 else rounded) / 100

    def summary(points):
        monthly, daily, hourly = {}, {}, [[] for _ in range(24)]
        for stamp, value in points:
            local = stamp.astimezone(TZ)
            day = local.date().isoformat()
            monthly.setdefault(day[:7], []).append(value)
            daily.setdefault(day, []).append(value)
            if day[:7] in year:
                hourly[local.hour].append(value)
        return dict(monthly=[avg(monthly[m]) for m in months], daily=[avg(daily[d]) for d in days],
                    hourly=list(map(avg, hourly)), year=avg([v for m in year for v in monthly[m]]))

    zones = {z: {k: summary(points) for k, points in feeds.items()} for z, feeds in rows.items()}
    return dict(id="ERCOT", name="ERCOT (Texas)", months=months, partial=not whole, days=days,
                year=[year[0], year[-1]], zones=zones)


def risk_tier(peak):
    return "ELEVATED" if peak >= .1 else "WATCH" if peak >= .02 else "MONITOR" if peak >= .005 else "NORMAL"


def validate_months(months):
    if not isinstance(months, dict) or not months:
        raise ValueError("Missing MORA history")
    for month, entry in months.items():
        if not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", month):
            raise ValueError(f"Invalid MORA month: {month}")
        values = entry.get("eea") if isinstance(entry, dict) else None
        if not isinstance(values, list) or len(values) != 24 or not all(
            type(v) in (int, float) and 0 <= v <= 1 for v in values
        ):
            raise ValueError(f"Invalid MORA probabilities: {month}")
        if entry.get("tier") != risk_tier(max(values)):
            raise ValueError(f"Incorrect MORA tier: {month}")
    if sorted(months) != list(map(str, pd.period_range("2024-01", max(months), freq="M"))):
        raise ValueError("Missing or unexpected MORA month")


def check_cover(raw, expected_month):
    # The date column moves between editions. Only trust the labeled cover row.
    cover = pd.read_excel(io.BytesIO(raw), sheet_name="Cover", header=None, engine="calamine")
    dates = []
    for row in cover.itertuples(index=False, name=None):
        if any(str(cell).strip().rstrip(":").casefold() == "reporting month" for cell in row):
            dates.extend(cell.strftime("%Y-%m") for cell in row if isinstance(cell, date) and pd.notna(cell))
    if dates != [expected_month]:
        raise ValueError(f"MORA cover mismatch: expected {expected_month}, found {dates}")


def outlook(raw, expected_month):
    check_cover(raw, expected_month)
    # ERCOT embeds the hourly table as an enhanced metafile in the Excel workbook.
    # Read its Unicode text runs in line order. Reject ambiguous or changed formats.
    with zipfile.ZipFile(io.BytesIO(raw)) as book:
        picture, = [n for n in book.namelist() if n.lower().endswith(".emf")]
        data = book.read(picture)
    lines = {}
    pos = 0
    while pos < len(data):
        record, size = struct.unpack_from("<II", data, pos)
        if size < 8 or pos + size > len(data):
            raise ValueError("Invalid MORA picture")
        if record == 84:  # EMR_EXTTEXTOUTW
            x, y, count, offset = struct.unpack_from("<iiII", data, pos + 36)
            start = pos + offset
            lines.setdefault(y, []).append((x, data[start:start+count*2].decode("utf-16-le")))
        pos += size
    headings = " ".join(" ".join(s.split()) for y in sorted(lines)
                        for _, s in sorted(lines[y])).casefold()
    if not all(label in headings for label in ("hour ending", "chance of an energy", "emergency alert", "controlled outages")):
        raise ValueError("Unexpected MORA table headings")
    eea = {}
    for runs in lines.values():
        text = " ".join(value for _, value in sorted(runs))
        match = re.match(r"\s*(\d{1,2})\s*([ap])\.?\s*m\.?\s+([\d.]+)\s*%\s+([\d.]+)\s*%\s+([\d.]+)\s*%", text, re.I)
        if not match:
            continue
        hour = int(match[1])
        ending = (hour % 12 + (12 if match[2].lower() == "p" else 0)) or 24
        normal, risk, outage = map(float, match.groups()[2:])
        if not 1 <= hour <= 12 or ending in eea or not 0 <= outage <= risk <= 100 or not 0 <= normal <= 100:
            raise ValueError("Invalid MORA hourly probabilities")
        eea[ending] = round(risk / 100, 4)
    if len(eea) != 24:
        raise ValueError("Incomplete MORA table")
    return dict(tier=risk_tier(max(eea.values())), eea=[eea[i] for i in range(1, 25)])


def refresh_outlook(months, today):
    page = fetch(BASE + "/gridinfo/resource").decode()
    links = re.findall(r'href="(https://www\.ercot\.com/files/docs/[^"]+\.xlsx)"[^>]*title="[^"]*\(MORA\)\s+(\w+ \d{4})', page, re.I)
    latest = {}
    for url, title in links:
        month = datetime.strptime(title, "%B %Y").strftime("%Y-%m")
        if month >= today.strftime("%Y-%m"):
            latest[month] = max(latest.get(month, ""), url)
    if today.strftime("%Y-%m") not in latest:
        raise ValueError("No current MORA workbooks found")
    updated = months.copy()
    for key, url in sorted(latest.items()):
        print("Checking", key, url, flush=True)
        updated[key] = outlook(fetch(url), key)
    validate_months(updated)
    months.update(updated)


def main():
    today = datetime.now(TZ).date()
    risk = json.loads((DATA / "risk.json").read_text())
    refresh_outlook(risk["months"], today)
    rows, files, years, cut = prices(risk, today)
    risk.update(price_years=years, prices_through=cut)
    files.update({"market.json": market(rows, cut), "risk.json": risk})
    for name, values in files.items():
        path = DATA / name
        if not path.exists() or json.loads(path.read_text()) != values:
            print("Updating", name)
            path.write_text(json.dumps(values, separators=(",", ":"), allow_nan=False))
    print(f"Validated four zones through {cut}, MORA through {max(risk['months'])}")


if __name__ == "__main__":
    main()
