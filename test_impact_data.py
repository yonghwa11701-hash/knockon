"""Regression checks for the static dashboard without any external services."""
import json
from pathlib import Path
import unittest

from export_impacts import counts

WEB = Path(__file__).parent / "web"
MAPS = json.loads((WEB / "impacts.json").read_text())


class ImpactDataTests(unittest.TestCase):
    def test_saved_examples_have_complete_paths(self):
        self.assertEqual(set(MAPS), set(json.loads((WEB / "examples.json").read_text())))
        for key, rows in MAPS.items():
            with self.subTest(key=key):
                for row in rows:
                    self.assertTrue(all(row[field] for field in ("site", "country", "item", "ship", "grade")))
                    self.assertIsInstance(row["selected"], bool)

    def test_vacuum_complaint_is_one_of_three_lots(self):
        rows = MAPS["vacuum"]
        self.assertEqual(counts(rows), (3, 26, 24, 15))
        self.assertEqual({r["item"] for r in rows if r["selected"]}, {"DEGTG-WH-2608-0252"})
        self.assertTrue(any(r["ship"] == "DL-810749" and r["selected"] for r in rows))

    def test_pending_certificates_cover_three_countries(self):
        rows = MAPS["exports"]
        self.assertEqual(counts(rows), (5, 5, 3, 3))
        self.assertEqual({r["country"] for r in rows}, {"TR", "CH", "DK"})
        self.assertEqual(sum(r["selected"] for r in rows), 2)

    def test_eu_dates_count_distinct_lots_and_shipments(self):
        rows = MAPS["eudr"]
        self.assertEqual(counts(rows), (548, 919, 164, 13))
        self.assertEqual(counts([r for r in rows if r["selected"]]), (427, 727, 156, 13))

    def test_order_penalties_count_once_per_order(self):
        rows = MAPS["outage"]
        self.assertEqual(counts(rows), (51, 65, 35, 16))
        self.assertEqual(sum({r["item"]: r["penalty"] for r in rows}.values()), 575000)
        self.assertEqual(len({r["ship"] for r in rows if r["selected"]}), 54)
