"""Reviewer -> tracer revision loop: the tracer gets one more try at each finding the reviewer rejected.

Round 1: claude_tracer.run(incident), then reviewer.review(run).
Round 2..N: the tracer is re-run with the rejected findings and the reviewer's reasons, asked to fix the evidence
query or cut the claim (or drop it), and only those new findings are reviewed. Supported findings are kept as they are.
The merged run keeps every round's verdicts under "rounds", and keeps rejected findings marked rejected (never hidden).

  python loop.py "incident text" [--rounds 2]      -> runs/loop-HHMMSS-PID.json (same format as a tracer run)
"""
import json, os, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
args = sys.argv[1:]
ROUNDS = 2
if "--rounds" in args:
    i = args.index("--rounds"); ROUNDS = int(args[i + 1]); del args[i:i + 2]
sys.argv = sys.argv[:1]  # claude_tracer / tracer parse argv on import
import claude_tracer, reviewer

def revision_prompt(incident: str, rejected: list) -> str:
    items = [{"summary": f["props"]["summary"], "record_sid": f["record"], "step_code": f["step"], "cites": f["cites"],
              "evidence_query": f.get("evidence_query"), "expected": f.get("expected"),
              "reviewer_reason": f["review"].get("reason"), "rows_returned": f["review"].get("evidence_rows"),
              "unreturned_cites": f["review"].get("unreturned_cites"), "expected_matched": f["review"].get("expected_ok")}
             for f in rejected]
    return (incident + "\n\nREVISION ROUND. A sceptical reviewer re-ran the evidence of your earlier findings and REJECTED the ones "
            "below, with its reasons. Return findings ONLY for these claims: for each, fix the evidence_query, cites and expected so "
            "the rows prove the summary, or cut the summary down to what the rows show. If a claim cannot be proved, leave it out "
            "and name it in not_confirmed. Do not repeat findings that were not rejected. Keep affected_lot_codes as the full list "
            "for the incident.\n\nREJECTED FINDINGS\n" + json.dumps(items, indent=1))

def loop(incident: str, rounds: int = ROUNDS) -> Path:
    t0 = time.time()
    first = claude_tracer.run(incident); reviewer.review(first)
    run = json.loads(first.read_text())
    history = [{"round": 1, "run_file": first.name, "findings": len(run["findings"]),
                "supported": sum(f["review"]["supported"] for f in run["findings"]), "cost_usd": run.get("cost_usd")}]
    for r in range(2, rounds + 1):
        rejected = [f for f in run["findings"] if not f["review"]["supported"] and not f.get("superseded_by_round")]
        if not rejected:
            break
        p = claude_tracer.run(revision_prompt(incident, rejected)); reviewer.review(p)
        rev = json.loads(p.read_text())
        for f in rejected:
            f["superseded_by_round"] = r  # kept in the file, marked, so nothing disappears silently
        for f in rev["findings"]:
            f["round"] = r
        run["findings"] += rev["findings"]
        run["not_confirmed"] = sorted(set(run.get("not_confirmed", [])) | set(rev.get("not_confirmed", [])))
        history.append({"round": r, "run_file": p.name, "revised": len(rejected), "findings": len(rev["findings"]),
                        "supported": sum(f["review"]["supported"] for f in rev["findings"]), "cost_usd": rev.get("cost_usd")})
    live = [f for f in run["findings"] if not f.get("superseded_by_round")]
    ok = sum(f["review"]["supported"] for f in live)
    run.update({"incident": incident, "rounds": history, "seconds": round(time.time() - t0),
                "cost_usd": round(sum(h.get("cost_usd") or 0 for h in history), 4), "engine": "loop.py (tracer + reviewer revision)"})
    run.setdefault("log", []).append(f"loop: {ok} of {len(live)} current findings supported after {len(history)} round(s); "
                                     f"round 1 had {history[0]['supported']} of {history[0]['findings']}")
    out = HERE / "runs" / f"loop-{time.strftime('%H%M%S')}-{os.getpid()}.json"
    out.write_text(json.dumps(run, indent=2, default=str))
    print(run["log"][-1]); print(out)
    return out

if __name__ == "__main__":
    loop(" ".join(args) or "Our ethylene supplier reported a converter upset in May 2026. Which of our products, customers and duties are affected?")
