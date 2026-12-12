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

def to_codes(ids) -> set:
    """Resolve whatever the agent named (sid like lot:X or a code) to Lot codes via the graph; non-lots are dropped."""
    out = set()
    for i in ids:
        r = db.query("MATCH (l:Lot) WHERE l.sid = $i OR l.code = $i RETURN l.code AS c", {"i": i})
        out |= set(r["c"].tolist()) if len(r) else set()
    return out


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
        story = sys.argv[2] if len(sys.argv) > 2 else "s2_contaminated_ethylene"
        named = to_codes(run.get("affected_lot_codes", []))
        print("AGENT", story, score(named, KEY[story]["truth"]),
              f"(+{len(run.get('affected_lot_codes', [])) - len(named)} non-lot ids, e.g. supplier raw lots, not scored)")
