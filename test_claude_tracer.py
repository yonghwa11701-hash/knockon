"""Check that provider errors cannot displace the latest successful replay."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import claude_tracer


class TracerTests(unittest.TestCase):
    @patch.object(claude_tracer.subprocess, "run")
    def test_failed_request_does_not_create_replay(self, model):
        with tempfile.TemporaryDirectory() as folder, patch.object(claude_tracer, "HERE", Path(folder)):
            runs = Path(folder) / "runs"
            runs.mkdir()
            model.return_value.returncode = 0
            model.return_value.stdout = json.dumps({"is_error": True, "result": "usage limit"})
            with self.assertRaisesRegex(RuntimeError, "usage limit"):
                claude_tracer.run("test")
            for output in ({}, {"findings": [], "verdict": "Unknown", "needs_clarification": False, "not_confirmed": []}):
                model.return_value.stdout = json.dumps({"structured_output": output})
                with self.assertRaisesRegex(RuntimeError, "Incomplete"):
                    claude_tracer.run("test")
            self.assertEqual(list(runs.iterdir()), [])

    @patch.object(claude_tracer.subprocess, "run")
    def test_valid_zero_findings_can_still_be_saved(self, model):
        with tempfile.TemporaryDirectory() as folder, patch.object(claude_tracer, "HERE", Path(folder)):
            (Path(folder) / "runs").mkdir()
            model.return_value.returncode = 0
            model.return_value.stdout = json.dumps({"structured_output": {
                "verdict": "No evidence", "needs_clarification": False, "findings": [], "affected_lot_codes": [], "not_confirmed": ["incident"]}})
            run = json.loads(claude_tracer.run("test").read_text())
            self.assertEqual(run["answer"], "No evidence")
            self.assertEqual(run["findings"], [])

    @patch.object(claude_tracer.subprocess, "run")
    def test_conflicting_incident_never_returns_replacement_lots(self, model):
        with tempfile.TemporaryDirectory() as folder, patch.object(claude_tracer, "HERE", Path(folder)):
            (Path(folder) / "runs").mkdir()
            model.return_value.returncode = 0
            model.return_value.stdout = json.dumps({"structured_output": {
                "verdict": "Did you mean May?", "needs_clarification": True,
                "not_confirmed": ["No matching February event"], "counts": {"lots": 1},
                "findings": [{"summary": "Another incident"}], "affected_lot_codes": ["OTHER"]}})
            run = json.loads(claude_tracer.run("February incident").read_text())
            self.assertTrue(run["needs_clarification"])
            self.assertEqual(run["answer"], "Did you mean May?")
            self.assertEqual(run["findings"], [])
            self.assertEqual(run["affected_lot_codes"], [])
            self.assertIsNone(run["counts"])
