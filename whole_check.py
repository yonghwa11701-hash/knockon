"""Whole-answer check: tests the run's full affected list against the graph, after the per-finding review.
Graph rules only, never the answer key. No model call.

  python whole_check.py runs/run-HHMMSS.json [...]

Checks:
1. known:      every listed code exists in the graph (as a Lot, RawMaterialLot, Shipment or SalesOrder).
2. count:      the count the agent reported (counts.lots) equals the number of distinct listed lots.
               A mismatch can be a definition gap, not an error: the 15:41 run reported 98 (finished lots only)
               while listing all 116 (18 EO + 98 finished).
3. closure:    for lots, every lot made from a listed lot (child -[:CONSUMED]-> listed) is listed too.
               A contamination spreads downstream, so a missing child is an under-reach. Reported, not auto-fixed:
               for a date-rule incident (EUDR) a person decides whether it applies.
4. consistent: nothing is both in affected_lot_codes and in not_confirmed.
"""
import json, sys
from pathlib import Path
from turingdb import TuringDB

db = TuringDB(host="localhost", port=6666)
db.set_graph("petrochem_ops")
KINDS = {"Lot": "lot", "RawMaterialLot": "raw_material_lot", "Shipment": "shipment", "SalesOrder": "sales_order"}


def kind_of(code: str):
    for label, kind in KINDS.items():
        r = db.query(f"MATCH (n:{label}) WHERE n.code = $c OR n.sid = $c RETURN n.code AS c", {"c": code})
        if len(r):
            return kind, r["c"].iloc[0]
    return None, None


def check(run: dict) -> dict:
    listed = run.get("affected_lot_codes", [])
    resolved, unknown = {}, []
    for c in listed:
        k, code = kind_of(c)
        (unknown.append(c) if k is None else resolved.setdefault(k, set()).add(code))
    lots = resolved.get("lot", set())

    reported = (run.get("counts") or {}).get("lots")
    count_ok = None if reported is None or not lots else reported == len(lots)

    missing_children = set()
    if lots:
        r = db.query("MATCH (x:Lot)-[:CONSUMED]->(l:Lot) WHERE l.code IN $codes RETURN DISTINCT x.code AS c",
                     {"codes": sorted(lots)})
        missing_children = set(r["c"].tolist()) - lots if len(r) else set()

    both = sorted(set(listed) & set(run.get("not_confirmed", [])))
    result = {
        "listed": len(listed), "by_kind": {k: len(v) for k, v in resolved.items()},
        "unknown_codes": unknown, "count_reported": reported, "count_ok": count_ok,
        "missing_downstream_lots": sorted(missing_children), "in_both_lists": both,
    }
    result["passed"] = not unknown and count_ok is not False and not missing_children and not both
    return result


if __name__ == "__main__":
    for p in sys.argv[1:]:
        res = check(json.loads(Path(p).read_text()))
        flag = "PASS" if res["passed"] else "CHECK"
        miss = res["missing_downstream_lots"]
        print(f"{flag}  {Path(p).name}: {res['listed']} listed {res['by_kind']}, unknown {len(res['unknown_codes'])}, "
              f"count reported {res['count_reported']} ok={res['count_ok']}, missing downstream {len(miss)}"
              f"{' e.g. ' + ', '.join(miss[:3]) if miss else ''}, in both lists {len(res['in_both_lists'])}")
