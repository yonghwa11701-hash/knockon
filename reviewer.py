"""Reviewer agent: checks each finding of a run before a person sees it.

1. Re-runs the finding's evidence query (read-only), checks every cited sid exists in the graph and appears in the result, and checks the
   finding's `expected` ("N rows" or "column=N") against the re-run result before any model is asked.
2. Asks Claude (headless `claude -p`, no tools) whether the evidence supports the finding and the rule it cites.
Adds review = {supported, reason, evidence_rows, missing_cites} to each finding, in place.

  python reviewer.py runs/run-HHMMSS.json
"""
import json, re, subprocess, sys
from functools import cache
from pathlib import Path
from turingdb import TuringDB

WRITE = re.compile(r"\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|LOAD|COMMIT|CHANGE|DROP)\b", re.I)

@cache
def database():
    db = TuringDB(host="localhost", port=6666)
    db.set_graph("petrochem_ops")
    return db

SAMPLE_ROWS = 60  # rows shown to the model; with fewer it can't check totals over the rows (a 17-row result looked short)

def evidence(q: str):
    if not q or WRITE.search(q):
        return None, "no read-only evidence query", None
    try:
        df = database().query(q)
        return len(df), df.head(SAMPLE_ROWS).to_csv(index=False, sep="|"), df
    except Exception as e:
        return None, f"query error: {e}", None

def check_expected(expected, n, df):
    """Deterministic check before the model: "N rows" or "column=N" against the re-run result. None if not stated."""
    if not expected:
        return None
    m = re.fullmatch(r"\s*(\d+)\s*rows?\s*", expected)
    if m:
        return n == int(m.group(1))
    m = re.fullmatch(r"\s*([\w.()]+)\s*=\s*([\d.]+)\s*", expected)
    if m and df is not None and len(df):
        col = next((c for c in df.columns if c == m.group(1) or c.endswith("." + m.group(1))), None)
        if col is not None:
            try: return float(df[col].iloc[0]) == float(m.group(2))
            except (TypeError, ValueError): return False
    return False  # stated but in no form we can check, or the column is missing

def unreturned_cites(cites, df):
    """Match whole IDs across all rows, including collect() values outside the sample."""
    remaining = set(cites)

    def visit(value):
        if isinstance(value, str):
            remaining.discard(value)
        elif isinstance(value, (list, tuple)):
            for item in value:
                visit(item)

    if df is not None and remaining:
        for row in df.itertuples(index=False, name=None):
            for value in row:
                visit(value)
            if not remaining:
                break
    return sorted(remaining)

def exists(sid: str) -> bool:
    return int(database().query("MATCH (n {sid: $s}) RETURN count(n) AS k", {"s": sid})["k"].iloc[0]) > 0

def prepare_review(run: dict) -> str:
    """Re-run the evidence, attach deterministic checks and prepare the independent review."""
    packs = []
    for f in run["findings"]:
        n, rows, df = evidence(f.get("evidence_query", ""))
        missing = [c for c in f["cites"] + [f["record"]] if not exists(c)]
        absent = unreturned_cites(f["cites"], df)
        f["review"] = {"unreturned_cites": absent, "evidence_rows": n, "missing_cites": missing,
                       "expected": f.get("expected"), "expected_ok": check_expected(f.get("expected"), n, df)}
        packs.append({"id": f["sid"], "finding": f["props"]["summary"], "severity": f["props"]["severity"],
                      "record": f["record"], "cites": f["cites"], "missing_ids": missing, "unreturned_cites": absent,
                      "evidence_query": f.get("evidence_query"), "evidence_rows": n, "expected": f.get("expected"),
                      "expected_matches_rerun": f["review"]["expected_ok"], "evidence_sample": rows[:6000]})
    return ("You are a sceptical compliance reviewer. For each finding below, decide if the evidence query result supports it. "
              "Unsupported if: a cite is absent from the full result, an id is missing from the graph, the query returns 0 rows or errors, or the summary claims more than "
              "the rows show. Reason in one sentence, naming the ids or counts you checked.\n\n" + json.dumps(packs, indent=1))

def review(path: Path) -> None:
    run = json.loads(path.read_text())
    prompt = prepare_review(run)
    schema = {"type": "object", "required": ["reviews"], "properties": {"reviews": {"type": "array", "items": {"type": "object",
              "required": ["id", "supported", "reason"], "properties": {"id": {"type": "string"}, "supported": {"type": "boolean"},
              "reason": {"type": "string"}}}}}}
    r = subprocess.run(["claude", "-p", prompt, "--tools", "", "--output-format", "json", "--json-schema", json.dumps(schema),
                        "--strict-mcp-config", "--setting-sources", "project", "--model", "sonnet"],
                       cwd=path.parent, capture_output=True, text=True, timeout=600)
    result = json.loads(r.stdout or "{}")
    if r.returncode or result.get("is_error"):
        raise RuntimeError(f"Reviewer failed: {result.get('result') or r.stderr or 'no result'}")
    apply_reviews(run, result.get("structured_output") or {})
    path.write_text(json.dumps(run, indent=2, default=str))
    print(run["log"][-1])

def apply_reviews(run: dict, out: dict) -> None:
    """Require one verdict per finding and enforce the checks from prepare_review."""
    reviews = out.get("reviews", [])
    verdicts = {v["id"]: v for v in reviews}
    if (len(verdicts) != len(reviews) or len(verdicts) != len(run["findings"])
            or set(verdicts) != {f["sid"] for f in run["findings"]}
            or any(not isinstance(v.get("supported"), bool) or not isinstance(v.get("reason"), str)
                   or not v["reason"].strip() for v in reviews)):
        raise ValueError("Incomplete or invalid reviewer response. No verdicts saved.")
    for f in run["findings"]:
        v = verdicts[f["sid"]]
        absent = f["review"]["unreturned_cites"]
        hard_fail = absent or f["review"]["missing_cites"] or not f["review"]["evidence_rows"] or f["review"]["expected_ok"] is False
        f["review"]["supported"] = v["supported"] and not hard_fail
        f["review"]["reason"] = v["reason"] + (" (failed hard checks)" if hard_fail and v.get("supported") else "")
        if absent and f["review"]["evidence_rows"]:
            f["review"]["reason"] = "Evidence did not return cited IDs: " + ", ".join(absent)
    ok = sum(f["review"]["supported"] for f in run["findings"])
    run.setdefault("log", []).append(f"reviewer: {ok} of {len(run['findings'])} findings supported by re-run evidence")

if __name__ == "__main__":
    review(Path(sys.argv[1]))
