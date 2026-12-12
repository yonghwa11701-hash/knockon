"""Refresh the dashboard's deterministic evidence checks from the local graph.

Run with the orchestra-datasets Python environment. No model calls or graph writes.
Saved reviewer verdicts remain part of their original recordings.
"""
import json
from pathlib import Path

import reviewer

WEB = Path(__file__).resolve().parent / "web"


def graph_commit():
    head = reviewer.database().query("CALL db.history()").iloc[0, 0]
    return str(head).removesuffix("(HEAD)").strip()


def main():
    runs = {"ethylene": json.loads((WEB / "recorded-run.json").read_text()),
            **json.loads((WEB / "examples.json").read_text())}
    commit = graph_commit()
    checks = {}
    for name, run in runs.items():
        reviewer.prepare_review(run)
        gaps = 0
        for finding in run["findings"]:
            sid = finding["sid"]
            review = finding["review"]
            if sid in checks or not review["evidence_rows"]:
                raise ValueError(f"Check {sid} for a duplicate ID or empty evidence before publishing.")
            checks[sid] = {k: review[k] for k in ("unreturned_cites", "missing_cites", "expected_ok")}
            if review["unreturned_cites"] or review["missing_cites"] or review["expected_ok"] is False:
                gaps += 1
        print(f"{name} · {gaps} evidence gaps in {len(run['findings'])} findings")
    if graph_commit() != commit:
        raise RuntimeError("Graph changed during verification. Recheck the recordings.")
    result = {"graph_commit": commit, "findings": checks}
    (WEB / "citation-checks.json").write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main()
