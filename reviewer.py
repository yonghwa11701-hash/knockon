"""Reviewer agent: checks each finding of a run before a person sees it.

1. Re-runs the finding's evidence query (read-only) and checks every cited sid exists in the graph.
2. Asks Claude (headless `claude -p`, no tools) whether the evidence supports the finding and the rule it cites.
Adds review = {supported, reason, evidence_rows, missing_cites} to each finding, in place.

  python reviewer.py runs/run-HHMMSS.json
"""
import json, re, subprocess, sys
from pathlib import Path
from turingdb import TuringDB

WRITE = re.compile(r"\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|LOAD|COMMIT|CHANGE|DROP)\b", re.I)
db = TuringDB(host="localhost", port=6666); db.set_graph("petrochem_ops")

def evidence(q: str):
    if not q or WRITE.search(q):
        return None, "no read-only evidence query"
    try:
        df = db.query(q)
        return len(df), df.head(15).to_csv(index=False, sep="|")
    except Exception as e:
        return None, f"query error: {e}"

def exists(sid: str) -> bool:
    return int(db.query("MATCH (n {sid: $s}) RETURN count(n) AS k", {"s": sid})["k"].iloc[0]) > 0

def review(path: Path) -> None:
    run = json.loads(path.read_text())
    packs = []
    for f in run["findings"]:
        n, rows = evidence(f.get("evidence_query", ""))
        missing = [c for c in f["cites"] + [f["record"]] if not exists(c)]
        f["review"] = {"evidence_rows": n, "missing_cites": missing}
        packs.append({"id": f["sid"], "finding": f["props"]["summary"], "severity": f["props"]["severity"],
                      "record": f["record"], "cites": f["cites"], "missing_ids": missing,
                      "evidence_query": f.get("evidence_query"), "evidence_rows": n, "evidence_sample": rows[:1500]})
    schema = {"type": "object", "required": ["reviews"], "properties": {"reviews": {"type": "array", "items": {"type": "object",
              "required": ["id", "supported", "reason"], "properties": {"id": {"type": "string"}, "supported": {"type": "boolean"},
              "reason": {"type": "string"}}}}}}
    prompt = ("You are a sceptical compliance reviewer. For each finding below, decide if the evidence query result supports it. "
              "Unsupported if: an id is missing from the graph, the query returns 0 rows or errors, or the summary claims more than "
              "the rows show. Reason in one sentence, naming the ids or counts you checked.\n\n" + json.dumps(packs, indent=1))
    r = subprocess.run(["claude", "-p", prompt, "--tools", "", "--output-format", "json", "--json-schema", json.dumps(schema),
                        "--strict-mcp-config", "--setting-sources", "project", "--model", "sonnet"],
                       cwd=path.parent, capture_output=True, text=True, timeout=600)
    out = json.loads(r.stdout or "{}").get("structured_output") or {}
    verdicts = {v["id"]: v for v in out.get("reviews", [])}
    for f in run["findings"]:
        v = verdicts.get(f["sid"], {})
        hard_fail = f["review"]["missing_cites"] or not f["review"]["evidence_rows"]
        f["review"]["supported"] = bool(v.get("supported")) and not hard_fail
        f["review"]["reason"] = v.get("reason", "reviewer gave no verdict") + (" (failed hard checks)" if hard_fail and v.get("supported") else "")
    ok = sum(f["review"]["supported"] for f in run["findings"])
    run.setdefault("log", []).append(f"reviewer: {ok} of {len(run['findings'])} findings supported by re-run evidence")
    path.write_text(json.dumps(run, indent=2, default=str))
    print(run["log"][-1])

if __name__ == "__main__":
    review(Path(sys.argv[1]))
