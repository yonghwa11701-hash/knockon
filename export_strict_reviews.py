"""Write web/strict-reviews.json from the saved evidence files, so the page never hand-copies a verdict.

For each finding kind the strict run rejected, it records that verdict and, if one exists, a later re-review of the
same claim (evidence/rereview-*.json, which name their source run). No model calls, no graph access.
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
STRICT = HERE / "evidence" / "run-154115-ethylene-strict-review.json"


def main():
    strict = json.loads(STRICT.read_text())
    out = {}
    for f in strict["findings"]:
        r = f.get("review") or {}
        if r.get("supported") is False:
            out[f["props"]["kind"]] = {"rejected": r["reason"], "rejected_source": "evidence/" + STRICT.name,
                                       "rejected_at": f["props"].get("at")}
    for p in sorted((HERE / "evidence").glob("rereview-*.json")):
        rr = json.loads(p.read_text())
        if rr.get("source_run") != "evidence/" + STRICT.name:
            continue
        for f in rr["findings"]:
            kind, r = f["props"]["kind"], f.get("review") or {}
            if kind in out and r.get("supported") is not None:
                out[kind] |= {"rereview_supported": r["supported"], "rereview": r["reason"],
                              "rereview_source": "evidence/" + p.name, "note": rr.get("note", "")}
    (HERE / "web" / "strict-reviews.json").write_text(json.dumps(out, indent=2) + "\n")
    print({k: v.get("rereview_supported") for k, v in out.items()})


if __name__ == "__main__":
    main()
