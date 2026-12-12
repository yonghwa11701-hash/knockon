"""Write a recorded agent run into the graph, then record the person's decision on it. Two commits, so replay.py
can show the trail: commit 1 = the agent's findings (pending review), commit 2 = a person approved or rejected them.

    python writeback.py                                   # commit 1: write the run (newest runs/run-*.json, else web/recorded-run.json)
    python writeback.py --run runs/run-144106-123.json    # commit 1 from a given run file
    python writeback.py --decision approve --by Hein      # commit 2: approve (or reject) every pending finding of that run

Each step is one change and one CHANGE SUBMIT (see orchestra-datasets docs/building-agents.md, "Keep the history small").
The only extra commit is registering the agent the very first time, as tracer.write_pending() does.
After each commit it writes web/trail.json (commit hash, what changed, who, when) for the page's Decision trail.
query.py, tracer.py and replay.py are not changed; replay.py stays the read-only audit view.
"""
import argparse
import json
import sys
import time
from pathlib import Path

from turingdb import TuringDB

HERE = Path(__file__).resolve().parent
TRAIL = HERE / "web" / "trail.json"
AGENT, STEP = "knockon_tracer", "cc_trace"
RULE_PREFIXES = ("reg:", "req:", "sop:", "ctrl:", "control:", "spec:", "policy:")


def newest_run() -> Path:
    runs = sorted((HERE / "runs").glob("run-*.json"))
    return runs[-1] if runs else HERE / "web" / "recorded-run.json"


def one(db, q, params=None):
    df = db.query(q, params or {})
    return None if df is None or len(df) == 0 else df.iloc[0, 0]


def exists(db, q, params=None) -> bool:
    return int(one(db, q, params) or 0) > 0


def label_of(db, sid):
    """The node's label, or None if no node has this sid. Patterns with a label are fast; unlabeled ones in a
    multi-node MATCH make TuringDB scan every node (a 13-cite write never finished)."""
    df = db.query("MATCH (n {sid: $s}) RETURN labels(n) AS l", {"s": sid})
    return list(df["l"].iloc[0])[0] if df is not None and len(df) else None


def head(db) -> str:
    return str(db.query("CALL db.history()").to_dict("records")[0]["commit"]).replace("(HEAD)", "")


def run_tag(run) -> str:  # "act:knockon-1797086303-0" -> "act:knockon-1797086303-"
    return run["findings"][0]["sid"].rsplit("-", 1)[0] + "-"


def add_trail(entry):
    trail = json.loads(TRAIL.read_text()) if TRAIL.exists() else {"graph": "petrochem_ops", "commits": []}
    trail["commits"].append(entry)
    TRAIL.write_text(json.dumps(trail, indent=1, default=str))
    print(f"Trail: {TRAIL.relative_to(HERE)} ({len(trail['commits'])} entries)")


def write_run(db, run_file: Path):
    run = json.loads(run_file.read_text())
    findings, lots = run["findings"], run.get("affected_lot_codes", [])
    tag, at = run_tag(run), time.strftime("%Y-%m-%dT%H:%M:%S")
    db.checkout("main")
    if exists(db, "MATCH (a:AgentAction) WHERE a.sid = $s RETURN count(a)", {"s": findings[0]["sid"]}):
        sys.exit(f"Run {tag}* is already in the graph; nothing written. Use --decision to record the review.")
    labels = {s: label_of(db, s) for x in findings for s in [x["record"], *x.get("cites", [])]}
    missing = [x["record"] for x in findings if not labels[x["record"]]]
    if missing:
        sys.exit(f"Records not found in the graph, nothing written: {missing}")

    db.new_change()
    try:
        if not exists(db, "MATCH (g:Agent {code: $c}) RETURN count(g)", {"c": AGENT}):
            db.query("MATCH (s:ProcessStep {code: $step})-[:PERFORMED_BY]->(r:Role) "
                     "CREATE (g:Agent {sid: $sid, code: $code, name: $name, purpose: $purpose, autonomy: 'propose'})"
                     "-[:CAN_PERFORM]->(s), (g)-[:SUPERVISED_BY]->(r)",
                     {"step": STEP, "sid": f"agent:{AGENT}", "code": AGENT, "name": "Knock-on tracer",
                      "purpose": "Trace an incident through the graph to every affected lot, shipment, customer and duty"})
            db.query("COMMIT")  # the actions below MATCH the agent; this extra commit happens once per graph
            print("Registered agent knockon_tracer (one-time extra commit).")
        for x in findings:
            p, rv = x["props"], x.get("review") or {}
            cites = [c for c in dict.fromkeys(x.get("cites", [])) if labels.get(c)]
            params = {**{k: p[k] for k in ("sid", "name", "kind", "summary", "outcome", "at", "severity")},
                      "confidence": float(p.get("confidence") or 0), "review_status": "pending_review",
                      "evidence_query": x.get("evidence_query") or "", "rules": ", ".join(c for c in cites if c.startswith(RULE_PREFIXES)),
                      "reviewer_verdict": ("supported" if rv.get("supported") else "not supported") if rv else "not reviewed",
                      "reviewer_reason": rv.get("reason") or "", "written_at": at,
                      "agent": AGENT, "step": x["step"], "record": x["record"]}
            match = ["(g:Agent {code: $agent})", "(s:ProcessStep {code: $step})", f"(r:{labels[x['record']]} {{sid: $record}})"]
            create = ["(a:AgentAction {sid: $sid, name: $name, kind: $kind, summary: $summary, outcome: $outcome, at: $at, "
                      "confidence: $confidence, review_status: $review_status, severity: $severity, evidence_query: $evidence_query, "
                      "rules: $rules, reviewer_verdict: $reviewer_verdict, reviewer_reason: $reviewer_reason, written_at: $written_at})"
                      "-[:TAKEN_BY]->(g)", "(a)-[:FOR_STEP]->(s)", "(a)-[:ON]->(r)"]
            for i, c in enumerate(cites):
                params[f"c{i}"] = c
                match.append(f"(c{i}:{labels[c]} {{sid: $c{i}}})")
                create.append(f"(a)-[:CITES]->(c{i})")
            db.query(f"MATCH {', '.join(match)} CREATE {', '.join(create)}", params)
        for sid in lots:  # mark each affected lot; same change, so still one commit
            db.query("MATCH (l:Lot {sid: $s}) SET l.recall_status = 'flagged_by_agent', l.flagged_at = $at, l.flagged_by_run = $run",
                     {"s": sid, "at": at, "run": tag})
        db.query("CHANGE SUBMIT")
    finally:
        db.checkout("main")
    flagged = int(one(db, "MATCH (l:Lot) WHERE l.flagged_by_run = $r RETURN count(l)", {"r": tag}) or 0)
    n_act = int(one(db, "MATCH (a:AgentAction) WHERE a.written_at = $t RETURN count(a)", {"t": at}) or 0)
    commit = head(db)
    print(f"Commit {commit}: Agent run: {flagged} lots flagged, {n_act} findings pending review.")
    add_trail({"commit": commit, "step": 1, "title": f"Agent run: {flagged} lots flagged",
               "detail": f"{n_act} findings written as pending_review; {flagged} lots marked flagged_by_agent",
               "by": f"agent {AGENT}", "at": at, "run": tag, "source": run_file.name})


def decide(db, run_file: Path, decision: str, by: str):
    run = json.loads(run_file.read_text())
    tag, at = run_tag(run), time.strftime("%Y-%m-%dT%H:%M:%S")
    status = {"approve": "approved", "reject": "rejected"}[decision]
    db.checkout("main")
    pending = int(one(db, "MATCH (a:AgentAction) WHERE a.review_status = 'pending_review' AND a.sid STARTS WITH $t RETURN count(a)", {"t": tag}) or 0)
    if not pending:
        sys.exit(f"No pending findings for run {tag}* in the graph. Write the run first: python writeback.py")
    sids = [x["sid"] for x in run["findings"]]
    db.new_change()
    try:
        for sid in sids:  # one review session = one change = one commit
            db.query("MATCH (a:AgentAction {sid: $s}) WHERE a.review_status = 'pending_review' "
                     "SET a.review_status = $st, a.reviewed_by = $by, a.reviewed_at = $at", {"s": sid, "st": status, "by": by, "at": at})
        lot_status = "recall_approved" if status == "approved" else "recall_rejected"
        for sid in run.get("affected_lot_codes", []):
            db.query("MATCH (l:Lot {sid: $s}) SET l.recall_status = $st, l.recall_decided_by = $by, l.recall_decided_at = $at",
                     {"s": sid, "st": lot_status, "by": by, "at": at})
        db.query("CHANGE SUBMIT")
    finally:
        db.checkout("main")
    done = int(one(db, "MATCH (a:AgentAction) WHERE a.reviewed_at = $t AND a.review_status = $st RETURN count(a)", {"t": at, "st": status}) or 0)
    commit = head(db)
    title = f"{by} {status} the recall plan"
    print(f"Commit {commit}: {title} ({done} findings pending_review -> {status}).")
    add_trail({"commit": commit, "step": 2, "title": title,
               "detail": f"{done} findings pending_review → {status}; {len(run.get('affected_lot_codes', []))} lots → {lot_status}",
               "by": by, "at": at, "run": tag, "source": run_file.name})


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--run", type=Path, help="run file (default: newest runs/run-*.json, else web/recorded-run.json)")
    ap.add_argument("--decision", choices=["approve", "reject"])
    ap.add_argument("--by", default="", help="who decided (required with --decision)")
    ap.add_argument("--graph", default="petrochem_ops")
    ap.add_argument("--port", type=int, default=6666)
    a = ap.parse_args()
    if a.decision and not a.by:
        ap.error("--decision needs --by NAME")
    db = TuringDB(host="localhost", port=a.port)
    db.set_graph(a.graph)
    run_file = a.run or newest_run()
    print(f"Run file: {run_file}")
    decide(db, run_file, a.decision, a.by) if a.decision else write_run(db, run_file)


if __name__ == "__main__":
    main()
