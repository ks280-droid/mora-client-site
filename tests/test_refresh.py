"""Offline release checks. Run from the project root with unittest discovery."""
import json
import unittest
from datetime import date, datetime, timedelta
from unittest.mock import patch

import pandas as pd

from scripts import refresh as r


class OutlookTests(unittest.TestCase):
    def test_reporting_month_can_move_columns(self):
        for padding in (3, 4):
            cover = pd.DataFrame([["Reporting Month: "] + [None] * padding + [datetime(2027, 1, 1, 8)]])
            with patch.object(pd, "read_excel", return_value=cover):
                r.check_cover(b"", "2027-01")
                with self.assertRaisesRegex(ValueError, "cover mismatch"):
                    r.outlook(b"", "2026-12")

    def test_missing_or_ambiguous_cover_fails(self):
        row = ["Reporting Month:", datetime(2027, 1, 1)]
        for rows in ([["Other date", row[1]]], [row, row], [["Reporting Month:", None]]):
            with patch.object(pd, "read_excel", return_value=pd.DataFrame(rows)):
                with self.assertRaisesRegex(ValueError, "cover mismatch"):
                    r.check_cover(b"", "2027-01")

    def test_retained_history_is_checked_before_updates_are_applied(self):
        page = b'href="https://www.ercot.com/files/docs/test.xlsx" title="(MORA) February 2024"'
        valid = dict(eea=[0] * 24, tier="NORMAL")
        for invalid in ([], [0] * 23, [True] * 24, [1.1] * 24, [-.01] * 24,
                        [float("nan")] * 24, [.12] * 24):
            months = {"2024-01": dict(valid, eea=invalid)}
            with patch.object(r, "fetch", side_effect=[page, b"book"]), patch.object(r, "outlook", return_value=valid):
                with self.assertRaises(ValueError):
                    r.refresh_outlook(months, date(2024, 2, 1))
                self.assertNotIn("2024-02", months)

    def test_month_sequence(self):
        valid = dict(eea=[0] * 24, tier="NORMAL")
        for key in ("2024-03", "2024-13", "2024-2"):
            with self.assertRaises(ValueError):
                r.validate_months({"2024-01": valid, key: valid})

    def test_tier_boundaries(self):
        for value, tier in [(0, "NORMAL"), (.005, "MONITOR"), (.02, "WATCH"), (.1, "ELEVATED")]:
            self.assertEqual(r.risk_tier(value), tier)


class SnapshotTests(unittest.TestCase):
    def test_published_snapshot(self):
        risk = json.loads((r.DATA / "risk.json").read_text())
        market = json.loads((r.DATA / "market.json").read_text())
        r.validate_months(risk["months"])
        through = date.fromisoformat(risk["prices_through"])
        self.assertIn(through.strftime("%Y-%m"), risk["months"])
        self.assertEqual(market["days"][-1], through.isoformat())
        self.assertEqual(set(market["zones"]), set(r.ZONES))
        self.assertEqual(risk["price_years"], list(range(2024, through.year + 1)))
        for year in risk["price_years"]:
            first = datetime(year, 1, 1, tzinfo=r.TZ)
            last = min(date(year, 12, 31), through)
            end = datetime.combine(last + timedelta(days=1), datetime.min.time(), tzinfo=r.TZ)
            expected = int((end.timestamp() - first.timestamp()) / 900)
            for zone in r.ZONES:
                with self.subTest(zone=zone, year=year):
                    data = json.loads((r.DATA / "prices" / f"{zone}_{year}.json").read_text())
                    self.assertEqual(data["start"], first.timestamp() // 60)
                    self.assertEqual(len(data["p"]), expected)
                    self.assertTrue(all(type(p) is int for p in data["p"]))
