"""Does the reviewer catch planted false findings? (Answers "isn't Claude marking its own homework?")

Takes the supported findings of a run and makes 4 false copies of each:
  number  - one number in the summary changed (query, cites and expected untouched: only the model can catch it)
  claim   - an extra claim the rows cannot show appended to the summary (only the model can catch it)
  expected- the stated expected count changed by one (the deterministic check should catch it)
  cite    - an ID from another finding added to cites (the deterministic check should catch it)
Each finding appears once per batch (original or one false copy, Latin square), so the reviewer never sees two versions
of the same finding side by side. 5 batches, each a normal reviewer.review call.

  python reviewer_check.py runs/loop-XXXX.json      -> table on stdout, runs/reviewer-check-HHMMSS.json
"""
import copy, json, re, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import reviewer

VARIANTS = ["original", "number", "claim", "expected", "cite"]
NUM = re.compile(r"(?<![\w:.-])(\d+)(?![\w:-]|\.\d)")
EXTRA = " All of them were also reported to the Environment Agency within 24 hours."

def mutate(f, kind, others):
    g = copy.deepcopy(f); g.pop("review", None)
    s = g["props"]["summary"]
    if kind == "number":
        ms = list(NUM.finditer(s))
        m = next((x for x in ms if int(x.group(1)) < 1900), None)  # change a count, not a year
        if not m:
            return None
        n = int(m.group(1)); s = s[:m.start()] + str(n + 13 if n > 13 else n + 3) + s[m.end():]
    elif kind == "claim":
        s = s.rstrip(". ") + "." + EXTRA
    elif kind == "expected":
        e = g.get("expected") or ""
        m = re.fullmatch(r"\s*(\d+)\s*rows?\s*", e) or re.fullmatch(r"\s*[\w.()]+\s*=\s*(\d+)\s*", e)
        if not m:
            return None
        g["expected"] = e[:m.start(1)] + str(int(m.group(1)) + 1) + e[m.end(1):]
    elif kind == "cite":
        extra = next((c for o in others for c in o["cites"] if c not in g["cites"]), None)
        if not extra:
            return None
        g["cites"] = g["cites"] + [extra]
    g["props"]["summary"] = s
    return g

def check(run_path: Path) -> Path:
    run = json.loads(run_path.read_text())
    base = [f for f in run["findings"] if f.get("review", {}).get("supported") and not f.get("superseded_by_round")]
    out_dir = run_path.parent / f"reviewer-check-{time.strftime('%H%M%S')}"; out_dir.mkdir()
    batches = []
    for b in range(len(VARIANTS)):
        items = []
        for i, f in enumerate(base):
            kind = VARIANTS[(i + b) % len(VARIANTS)]
            g = copy.deepcopy(f) if kind == "original" else mutate(f, kind, [o for o in base if o is not f])
            if g is None:
                continue
            g.pop("review", None); g["sid"] = f"chk-{b}-{i}"; g["check"] = {"kind": kind, "of": f["sid"]}
            items.append(g)
        p = out_dir / f"batch-{b}.json"; p.write_text(json.dumps({"findings": items}, indent=1)); batches.append(p)
    with ThreadPoolExecutor(len(batches)) as ex:
        list(ex.map(reviewer.review, batches))
    rows = {k: {"n": 0, "rejected": 0, "by_hard_check": 0} for k in VARIANTS}
    detail = []
    for p in batches:
        for g in json.loads(p.read_text())["findings"]:
            r, k = g["review"], g["check"]["kind"]
            hard = bool(r["unreturned_cites"] or r["missing_cites"] or not r["evidence_rows"] or r["expected_ok"] is False)
            rows[k]["n"] += 1; rows[k]["rejected"] += not r["supported"]; rows[k]["by_hard_check"] += hard
            detail.append({"kind": k, "of": g["check"]["of"], "summary": g["props"]["summary"], "supported": r["supported"],
                           "hard_check_failed": hard, "reason": r["reason"]})
    print(f"{'variant':10} {'n':>3} {'rejected':>9} {'by hard check':>14}")
    for k, v in rows.items():
        print(f"{k:10} {v['n']:>3} {v['rejected']:>9} {v['by_hard_check']:>14}")
    out = run_path.parent / f"{out_dir.name}.json"
    out.write_text(json.dumps({"source_run": run_path.name, "base_findings": len(base), "table": rows, "detail": detail}, indent=2))
    print(out)
    return out

if __name__ == "__main__":
    check(Path(sys.argv[1]))
