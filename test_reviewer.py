"""Offline reviewer checks. No live graph or model required."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd

import reviewer


class CitationTests(unittest.TestCase):
    def test_full_result_and_collected_ids(self):
        rows = [["lot:10"]] * reviewer.SAMPLE_ROWS + [[["lot:2", "lot:3"]]]
        self.assertEqual(reviewer.unreturned_cites(
            ["lot:1", "lot:2", "lot:3", "lot:10"], pd.DataFrame(rows)), ["lot:1"])

    def test_missing_result(self):
        self.assertEqual(reviewer.unreturned_cites(["lot:1"], None), ["lot:1"])

    @patch.object(reviewer.subprocess, "run")
    @patch.object(reviewer, "exists", return_value=True)
    @patch.object(reviewer, "evidence")
    def test_graph_existence_and_model_support_are_insufficient(self, evidence, exists, model):
        evidence.return_value = (1, "sid\nlot:10", pd.DataFrame({"sid": ["lot:10"]}))
        reviews = [{"id": sid, "supported": True, "reason": "ok"} for sid in ("a", "b")]
        model.return_value.returncode = 0
        model.return_value.stdout = json.dumps({"structured_output": {"reviews": reviews}})
        findings = [{"sid": sid, "cites": [cite], "record": "incident:1", "expected": "1 row",
                     "props": {"summary": "test", "severity": "high"}}
                    for sid, cite in (("a", "lot:1"), ("b", "lot:10"))]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "run.json"
            path.write_text(json.dumps({"findings": findings}))
            reviewer.review(path)
            bad, good = [f["review"] for f in json.loads(path.read_text())["findings"]]
        self.assertFalse(bad["supported"])
        self.assertIn("lot:1", bad["reason"])
        self.assertTrue(good["supported"])

    @patch.object(reviewer.subprocess, "run")
    @patch.object(reviewer, "prepare_review", return_value="check")
    def test_failed_or_incomplete_review_preserves_existing_file(self, prepare, model):
        original = json.dumps({"findings": [{"sid": "a", "review": {"supported": True}}]})
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "run.json"
            path.write_text(original)
            model.return_value.returncode = 0
            model.return_value.stdout = json.dumps({"is_error": True, "result": "usage limit"})
            with self.assertRaisesRegex(RuntimeError, "usage limit"):
                reviewer.review(path)
            model.return_value.stdout = json.dumps({"structured_output": {"reviews": []}})
            with self.assertRaisesRegex(ValueError, "Incomplete"):
                reviewer.review(path)
            self.assertEqual(path.read_text(), original)

    def test_duplicate_verdicts_are_invalid(self):
        verdict = {"id": "a", "supported": True, "reason": "ok"}
        with self.assertRaises(ValueError):
            reviewer.apply_reviews({"findings": [{"sid": "a"}]}, {"reviews": [verdict, verdict]})
