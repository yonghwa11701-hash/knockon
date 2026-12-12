"""Replay the decision trail: what had the agents decided, and what was awaiting review, at each commit.

Read-only. It only checks out commits and runs MATCH queries; it never writes to the graph.

    python replay.py                    # every commit, newest first, as JSON
    python replay.py --commit 7568940   # one commit (a hash or its unique start)
    python replay.py --diff             # per commit, only what changed since the commit before (new actions, review changes)

Notes on TuringDB history (checked 12 Dec 2026):
- `CALL db.history()` lists commits NEWEST FIRST. The newest is marked "<hash>(HEAD)", and that suffix has to be
  stripped before `checkout(commit=...)`, or the server answers "Invalid commit hash".
- The last row is the graph's empty first commit, so it replays with nothing in it. That is expected.
- nodeCount and edgeCount in the history are what that commit added, not the graph's size.
- History has no timestamp, so each action's time comes from its own `at` property.
"""
import argparse
import json
import sys

from turingdb import TuringDB

ACTIONS = ("MATCH (a:AgentAction)-[:TAKEN_BY]->(g:Agent) "
           "RETURN a.sid AS sid, a.name AS name, a.kind AS kind, a.summary AS summary, a.outcome AS outcome, "
           "a.at AS at, a.confidence AS confidence, a.severity AS severity, a.review_status AS review_status, "
           "g.code AS agent")
RECORDS = "MATCH (a:AgentAction)-[:ON]->(r) RETURN a.sid AS sid, r.sid AS record"
CITES = "MATCH (a:AgentAction)-[:CITES]->(c) RETURN a.sid AS sid, c.sid AS cited"


def rows(db, q):
    try:
        df = db.query(q)
    except Exception:  # a label the graph does not have yet, for example before any agent has written
        return []
    if df is None or len(df) == 0:
        return []
    return json.loads(df.to_json(orient="records"))


def history(db):
    h = db.query("CALL db.history()")
    out = []
    for i, r in enumerate(h.to_dict("records")):
        raw = str(r["commit"])
        out.append({"commit": raw.replace("(HEAD)", ""), "head": raw.endswith("(HEAD)"), "order": i,
                    "added_nodes": int(r["nodeCount"]), "added_edges": int(r["edgeCount"])})
    return out


def state_at(db, commit):
    db.checkout(commit=commit)
    try:
        acts = rows(db, ACTIONS)
        recs, cites = rows(db, RECORDS), rows(db, CITES)
    finally:
        db.checkout()  # back to main HEAD
    by = {a["sid"]: {**a, "records": [], "cites": []} for a in acts}
    for r in recs:
        if r["sid"] in by:
            by[r["sid"]]["records"].append(r["record"])
    for c in cites:
        if c["sid"] in by:
            by[c["sid"]]["cites"].append(c["cited"])
    actions = sorted(by.values(), key=lambda a: (a.get("at") or "", a["sid"]))
    pending = sum(1 for a in actions if a.get("review_status") == "pending_review")
    return {"actions": actions, "n_actions": len(actions), "pending_review": pending,
            "agents": sorted({a["agent"] for a in actions if a.get("agent")})}


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--graph", default="petrochem_ops")
    ap.add_argument("--commit", help="replay one commit (full hash or a unique prefix)")
    ap.add_argument("--diff", action="store_true", help="only actions new since the previous commit")
    ap.add_argument("--port", type=int, default=6666)
    a = ap.parse_args()

    db = TuringDB(host="localhost", port=a.port)
    db.set_graph(a.graph)
    commits = history(db)
    if a.commit:
        commits = [c for c in commits if c["commit"].startswith(a.commit)]
        if len(commits) != 1:
            sys.exit(f"No unique commit starts with {a.commit!r} ({len(commits)} matches).")

    out = []
    for c in commits:
        out.append({**c, **state_at(db, c["commit"])})
    if a.diff:  # newest first, so the commit before is the next item
        for i, c in enumerate(out):
            before = {x["sid"]: x.get("review_status") for x in out[i + 1]["actions"]} if i + 1 < len(out) else {}
            changed = []
            for x in c["actions"]:
                if x["sid"] not in before:
                    changed.append({**x, "change": "new"})
                elif before[x["sid"]] != x.get("review_status"):
                    changed.append({**x, "change": f"review {before[x['sid']]} -> {x.get('review_status')}"})
            c["actions"] = changed
            c["n_new"] = sum(1 for x in changed if x["change"] == "new")
    print(json.dumps({"graph": a.graph, "commits": out}, indent=2, default=str))


if __name__ == "__main__":
    main()
