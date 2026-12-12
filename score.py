"""Answer key + scorer for Knock-on. Computed from the graph, never shown to the agent.

Usage: uv run python score.py runs/run-XXXX.json   (run from the orchestra-datasets folder with --project)
"""
import json, sys
from turingdb import TuringDB

db = TuringDB(host="localhost", port=6666); db.set_graph("petrochem_ops")
col = lambda q, c: set(db.query(q)[c].tolist())

KEY = {
  "s1_vacuum_loss": {
    "baseline": col('MATCH (a:AlarmEvent)-[:AFFECTED]->(l:Lot) RETURN DISTINCT l.code', "l.code"),
    "truth":    col('MATCH (a:AlarmEvent)-[:AFFECTED]->(l:Lot) RETURN DISTINCT l.code', "l.code"),
  },
  "s2_contaminated_ethylene": {
    "baseline": col('MATCH (n:NonConformance {code:"NC-2026-014"})-[:RAISED_FROM]->(d:Deviation)-[:ON_LOT]->(l:Lot) RETURN DISTINCT l.code', "l.code"),
    "truth":    col('MATCH (x:Lot)-[:CONSUMED*1..4]->(l:Lot)-[:CONSUMED]->(m:RawMaterialLot) WHERE m.contaminated = true RETURN DISTINCT x.code', "x.code")
              | col('MATCH (l:Lot)-[:CONSUMED]->(m:RawMaterialLot) WHERE m.contaminated = true RETURN DISTINCT l.code', "l.code"),
  },
}

def score(found: set, truth: set) -> dict:
    hit = found & truth
    return {"found": len(found), "truth": len(truth), "correct": len(hit),
            "missed": len(truth - found), "wrongly_flagged": len(found - truth),
            "recall": round(len(hit) / len(truth), 2) if truth else None}

if __name__ == "__main__":
    for k, v in KEY.items():
        print(k, "baseline:", score(v["baseline"], v["truth"]))
    if len(sys.argv) > 1:
        run = json.load(open(sys.argv[1]))
        text = json.dumps(run)
        story = sys.argv[2] if len(sys.argv) > 2 else "s2_contaminated_ethylene"
        truth = KEY[story]["truth"]
        found = {c for c in truth | KEY[story]["baseline"] if c in text}
        # lots the agent named that are NOT in truth: any lot-code-looking token
        import re
        named = set(re.findall(r"\b[A-Z]{2,6}-(?:WH|TM)-\d{4}-\d{4}\b|\bEO-(?:WH|TM)-\d{8}\b", text))
        print("AGENT", story, score(named, truth))
