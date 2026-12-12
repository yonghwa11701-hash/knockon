"""Generalisation eval: run the blind tracer on each planted incident and score it against score.py's answer key.

  uv run python ../knockon/eval.py [story_key ...]            run the tracer (default: every story in incidents.json)
  uv run python ../knockon/eval.py --score STORY runs/X.json [--score STORY2 runs/Y.json ...]   score existing runs only
  -> table on stdout, runs/eval-HHMMSS.json

Each tracer run is a `claude -p` call (~3 min, ~$1). The incident prompts (incidents.json) state symptoms only.
"""
import json, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
INCIDENTS = json.loads((HERE / "incidents.json").read_text())
args = sys.argv[1:]
existing = []                       # (story, run file) pairs from --score
while "--score" in args:
    i = args.index("--score"); existing.append((args[i + 1], args[i + 2])); del args[i:i + 3]
sys.argv = sys.argv[:1]             # claude_tracer / tracer parse argv on import
import score

def row(s, path):
    if s not in score.KEY:
        sys.exit(f"Unknown story {s}. Answer keys: {list(score.KEY)}")
    run = json.loads(Path(path).read_text())
    sc = score.score_run(run, s)
    base = score.score(score.KEY[s]["baseline"], score.KEY[s]["truth"])
    return {"story": s, "entity": score.KEY[s].get("entity", "lot"), **sc, "baseline_recall": base["recall"],
            "seconds": run.get("seconds"), "cost_usd": run.get("cost_usd"), "turns": run.get("turns"),
            "run_file": str(path), "error": run.get("raw_error")}

if existing:
    rows = [row(s, p) for s, p in existing]
else:
    stories = args or list(INCIDENTS)
    unknown = [s for s in stories if s not in INCIDENTS]
    if unknown:
        sys.exit(f"Unknown story: {unknown}. Choose from {list(INCIDENTS)}")
    import claude_tracer
    rows = []
    for s in stories:
        print(f"[{s}] running tracer...", flush=True)
        rows.append(row(s, claude_tracer.run(INCIDENTS[s])))

cols = ["story", "found", "truth", "correct", "missed", "wrongly_flagged", "recall", "baseline_recall", "seconds", "cost_usd"]
fmt = lambda v: f"{v:.2f}" if isinstance(v, float) else str(v)
HERE.joinpath("runs").mkdir(exist_ok=True)
w = {c: max(len(c), *(len(fmt(r[c])) for r in rows)) for c in cols}
print("  ".join(c.ljust(w[c]) for c in cols))
for r in rows:
    print("  ".join(fmt(r[c]).ljust(w[c]) for c in cols))
out = HERE / "runs" / f"eval-{time.strftime('%H%M%S')}.json"
out.write_text(json.dumps({"at": time.strftime("%Y-%m-%dT%H:%M:%S"), "rows": rows}, indent=2, default=str))
print(out)
