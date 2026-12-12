"""Offline write-back checks. No live graph: a small in-memory fake stands in for TuringDB, and the trail goes to a temp file."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd

import writeback


def df(v):
    return pd.DataFrame({"x": [v]})


class FakeDB:
    """Understands only the queries writeback.py sends. drop_lot_sets simulates a commit that loses the lot updates."""

    def __init__(self, lots, records=("incident:1",), drop_lot_sets=False):
        self.lots = {sid: {"code": code} for sid, code in lots.items()}
        self.records, self.actions, self.agent, self.drop = set(records), {}, False, drop_lot_sets
        self.commits = ["c0"]

    def checkout(self, *a, **k): pass
    def new_change(self): pass
    def set_graph(self, g): pass

    def query(self, q, p=None):
        p = p or {}
        if q == "CHANGE SUBMIT" or q == "COMMIT":
            self.commits.insert(0, f"c{len(self.commits)}")
            return None
        if q == "CALL db.history()":
            return pd.DataFrame({"commit": [self.commits[0] + "(HEAD)"] + self.commits[1:]})
        if q.startswith("MATCH (n {sid: $s}) RETURN labels(n)"):
            s = p["s"]
            lab = "Incident" if s in self.records else "Lot" if s in self.lots else None
            return pd.DataFrame({"l": [[lab]]}) if lab else pd.DataFrame({"l": []})
        if q.startswith("MATCH (g:Agent {code: $c})"):
            return df(int(self.agent))
        if "CREATE (g:Agent" in q:
            self.agent = True
            return None
        if "CREATE (a:AgentAction" in q:
            self.actions[p["sid"]] = {"sid": p["sid"], "review_status": p["review_status"], "written_at": p["written_at"]}
            return None
        if q.startswith("MATCH (a:AgentAction {sid: $s}) WHERE a.review_status = 'pending_review' RETURN"):
            a = self.actions.get(p["s"])
            return df(int(bool(a and a["review_status"] == "pending_review")))
        if q.startswith("MATCH (a:AgentAction {sid: $s}) RETURN count(a)"):
            return df(int(p["s"] in self.actions))
        if q.startswith("MATCH (a:AgentAction {sid: $s}) WHERE a.review_status = 'pending_review' SET"):
            a = self.actions.get(p["s"])
            if a and a["review_status"] == "pending_review":
                a.update(review_status=p["st"], reviewed_at=p["at"])
            return None
        if q.startswith("MATCH (l:Lot {sid: $s}) RETURN"):
            return df(p["s"]) if p["s"] in self.lots else pd.DataFrame({"x": []})
        if q.startswith("MATCH (l:Lot {code: $s}) RETURN"):
            hit = [sid for sid, l in self.lots.items() if l["code"] == p["s"]]
            return df(hit[0]) if hit else pd.DataFrame({"x": []})
        if q.startswith("MATCH (l:Lot {sid: $s}) SET"):
            if not self.drop and p["s"] in self.lots:
                if "flagged_by_run" in q:
                    self.lots[p["s"]].update(flagged_by_run=p["run"], flagged_at=p["at"])
                else:
                    self.lots[p["s"]].update(recall_status=p["st"], recall_decided_at=p["at"])
            return None
        if "WHERE l.flagged_by_run" in q:
            return df(sum(l.get("flagged_by_run") == p["r"] and l.get("flagged_at") == p["t"] for l in self.lots.values()))
        if "WHERE l.recall_decided_at" in q:
            return df(sum(l.get("recall_decided_at") == p["t"] and l.get("recall_status") == p["st"] for l in self.lots.values()))
        if "WHERE a.written_at" in q:
            return df(sum(a["written_at"] == p["t"] and a["sid"].startswith(p["r"]) for a in self.actions.values()))
        if "WHERE a.reviewed_at" in q:
            return df(sum(a.get("reviewed_at") == p["t"] and a["review_status"] == p["st"] and a["sid"].startswith(p["r"])
                          for a in self.actions.values()))
        raise AssertionError(f"FakeDB got an unexpected query: {q}")


def finding(i):
    props = {"sid": f"act:knockon-42-{i}", "name": f"f{i}", "kind": "trace", "summary": "s", "outcome": "o",
             "at": "2026-12-12T00:00:00", "severity": "high", "confidence": 0.9}
    return {"sid": props["sid"], "props": props, "record": "incident:1", "cites": [], "step": "cc_trace"}


class WritebackTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.trail = self.tmp / "trail.json"
        patch.object(writeback, "TRAIL", self.trail).start()
        patch.object(writeback, "HERE", self.tmp).start()
        self.addCleanup(patch.stopall)
        # three real lots; the run lists one by sid, one by code, one twice, plus a shipment that is not a lot
        self.lots = {"lot:A": "A-CODE", "lot:B": "B-CODE", "lot:C": "C-CODE"}
        self.run = self.tmp / "run.json"
        self.run.write_text(json.dumps({"findings": [finding(0), finding(1)],
                                        "affected_lot_codes": ["lot:A", "B-CODE", "lot:A", "lot:C", "ship:9"]}))

    def trail_entries(self):
        return json.loads(self.trail.read_text())["commits"]

    def test_write_then_decide_counts_unique_lots(self):
        db = FakeDB(self.lots)
        writeback.write_run(db, self.run)
        self.assertEqual(len(db.actions), 2)
        self.assertTrue(all(l.get("flagged_by_run") for l in db.lots.values()))
        e = self.trail_entries()
        self.assertEqual([c["step"] for c in e], [1])
        self.assertIn("3 lots flagged", e[0]["title"])  # 5 entries -> 3 unique lots, shipment skipped
        writeback.decide(db, self.run, "approve", "Hein")
        e = self.trail_entries()
        self.assertEqual([c["step"] for c in e], [1, 2])
        self.assertIn("3 lots", e[1]["detail"])

    def test_count_mismatch_exits_1_without_trail(self):
        db = FakeDB(self.lots, drop_lot_sets=True)
        with self.assertRaises(SystemExit) as cm:
            writeback.write_run(db, self.run)
        self.assertRegex(str(cm.exception), r"ERROR: commit .*\(lots: graph has 0, run file expects 3")
        self.assertFalse(self.trail.exists())

    def test_rerun_is_refused(self):
        db = FakeDB(self.lots)
        writeback.write_run(db, self.run)
        with self.assertRaises(SystemExit) as cm:
            writeback.write_run(db, self.run)
        self.assertIn("already in the graph", str(cm.exception))
        writeback.decide(db, self.run, "approve", "Hein")
        with self.assertRaises(SystemExit) as cm:
            writeback.decide(db, self.run, "approve", "Hein")
        self.assertIn("No pending findings", str(cm.exception))
        self.assertEqual(len(self.trail_entries()), 2)

    def test_partly_written_run_is_refused(self):
        db = FakeDB(self.lots)
        db.actions["act:knockon-42-1"] = {"sid": "act:knockon-42-1", "review_status": "pending_review", "written_at": "x"}
        with self.assertRaises(SystemExit) as cm:
            writeback.write_run(db, self.run)
        self.assertIn("partly in the graph (1/2", str(cm.exception))
        self.assertEqual(len(db.actions), 1)

    def test_repeated_finding_sid_is_refused(self):
        self.run.write_text(json.dumps({"findings": [finding(0), finding(0)], "affected_lot_codes": []}))
        with self.assertRaises(SystemExit) as cm:
            writeback.write_run(FakeDB(self.lots), self.run)
        self.assertIn("repeats finding sids", str(cm.exception))

    def test_merge_trail_replaces_same_run_and_step(self):
        old = [{"run": "r1", "step": 1, "commit": "a"}, {"run": "r1", "step": 2, "commit": "b"},
               {"run": "r2", "step": 1, "commit": "c"}]
        out = writeback.merge_trail(old, {"run": "r1", "step": 1, "commit": "d"})
        self.assertEqual([(c["run"], c["step"], c["commit"]) for c in out], [("r2", 1, "c"), ("r1", 1, "d")])
        out = writeback.merge_trail(out, {"run": "r1", "step": 2, "commit": "e"})
        out = writeback.merge_trail(out, {"run": "r1", "step": 2, "commit": "f"})
        self.assertEqual([c["commit"] for c in out], ["c", "d", "f"])


if __name__ == "__main__":
    unittest.main()
