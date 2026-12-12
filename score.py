"""Answer key + scorer for Knock-on. Computed from the graph, never shown to the agent.

Usage: uv run python score.py runs/run-XXXX.json   (run from the orchestra-datasets folder with --project)
"""
import json, re, sys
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
  # --- Generalisation stories (added for eval.py). "entity" says what the truth set holds; default is lot codes. ---
  "s1_vacuum_loss_water": {   # lots off-spec for water from the C-425 vacuum loss (10-12 Aug 2026, Westhaven)
    "entity": "lot",
    "baseline": col('MATCH (:Complaint)-[:ABOUT_SHIPMENT]->(:Shipment)-[:CARRIES_LOT]->(l:Lot)<-[:AFFECTED]-(:AlarmEvent) RETURN DISTINCT l.code', "l.code"),  # only the lot a customer complained about
    "truth":    col('MATCH (e:Equipment {tag: "C-425"})-[:HAS_SENSOR]->(:Sensor)<-[:ON_SENSOR]-(:AlarmEvent)-[:AFFECTED]->(l:Lot) RETURN DISTINCT l.code', "l.code")
              | col('MATCH (l:Lot)-[:MADE_AT]->(:Plant {code: "WH"}), (l)-[:HAS_RESULT]->(r:LabResult)-[:AGAINST_SPEC]->(sp:SpecLimit {parameter: "Water"}) '
                    'WHERE r.status = "fail" AND l.produced_on >= "2026-08-10" AND l.produced_on <= "2026-08-12" RETURN DISTINCT l.code', "l.code"),
  },
  "s3_eudr_gap": {   # lots made with palm fatty alcohol that has no due diligence statement (received >= 30 Dec 2025), shipped into the EU
    "entity": "lot",
    "baseline": col('MATCH (s:SupplierSite {geolocation_on_file: false})<-[:SHIPPED_FROM]-(r:RawMaterialLot)<-[:CONSUMED]-(l:Lot) '
                    'WHERE r.received_on >= "2025-12-30" RETURN DISTINCT l.code', "l.code"),  # checks only the direct supplier site's geolocation
    "truth":    col('MATCH (:SupplierSite {kind: "plantation", geolocation_on_file: false})<-[:SOURCES_FROM*1..3]-(:SupplierSite)<-[:SHIPPED_FROM]-(r:RawMaterialLot)'
                    '<-[:CONSUMED]-(l:Lot)<-[:CARRIES_LOT]-(:Shipment)-[:DELIVERED_TO]->(:CustomerSite)-[:IN_COUNTRY]->(:Country {eu_member: true}) '
                    'WHERE r.received_on >= "2025-12-30" AND NOT EXISTS { MATCH (:DueDiligenceStatement)-[:COVERS]->(r) } RETURN DISTINCT l.code', "l.code"),
  },
  "s4_tea_exports": {   # shipments of a CWC Schedule 3 chemical exported with the end-user certificate still pending
    "entity": "shipment",
    "baseline": col('MATCH (ed:ExportDeclaration {enduser_certificate: "pending", destination: "TR"})-[:FOR_SHIPMENT]->(sh:Shipment) RETURN DISTINCT sh.code', "sh.code"),  # Turkey-bound only
    "truth":    col('MATCH (ed:ExportDeclaration {enduser_certificate: "pending"})-[:FOR_SHIPMENT]->(sh:Shipment)-[:CARRIES_LOT]->(:Lot)-[:OF_GRADE]->(:ProductGrade)'
                    '-[:IS_SUBSTANCE]->(s:Substance) WHERE s.cwc_schedule IS NOT NULL RETURN DISTINCT sh.code', "sh.code"),
  },
  "s5_compressor_trip": {   # sales orders delayed by the K-210 compressor trip (Sep 2026), all under contracts with an on-time clause
    "entity": "sales_order",
    "baseline": col('MATCH (:AlarmEvent {sid: "alarm:TM-2609-k210"})<-[:TRACED_TO]-(:Complaint)-[:ABOUT_SHIPMENT]->(:Shipment)-[:FULFILS]->(:OrderLine)'
                    '<-[:HAS_LINE]-(so:SalesOrder) RETURN DISTINCT so.code', "so.code"),  # only orders a customer complained about
    "truth":    col('MATCH (so:SalesOrder)-[:DELAYED_BY]->(:AlarmEvent)-[:CAUSED_BY]->(:WorkOrder {deferred: true})-[:ON_EQUIPMENT]->(:Equipment {tag: "K-210"}) RETURN DISTINCT so.code', "so.code"),
  },
}

# How an id the agent named is resolved to the truth entity (by sid or code). Export declarations resolve to their shipment.
RESOLVE = {
  "lot": ['MATCH (l:Lot) WHERE l.sid = $i OR l.code = $i RETURN l.code AS c'],
  "shipment": ['MATCH (s:Shipment) WHERE s.sid = $i OR s.code = $i RETURN s.code AS c',
               'MATCH (e:ExportDeclaration)-[:FOR_SHIPMENT]->(s:Shipment) WHERE e.sid = $i OR e.code = $i RETURN s.code AS c'],
  "sales_order": ['MATCH (s:SalesOrder) WHERE s.sid = $i OR s.code = $i RETURN s.code AS c'],
}
ID_RE = re.compile(r"\b(?:[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+|[a-z_]+:[A-Za-z0-9:_-]+)\b")

def resolve(ids, entity: str = "lot") -> set:
    out = set()
    for i in ids:
        for q in RESOLVE[entity]:
            r = db.query(q, {"i": i})
            out |= set(r["c"].tolist()) if len(r) else set()
    return out

def agent_ids(run: dict, entity: str = "lot") -> set:
    """Ids the agent named as affected. Lots: affected_lot_codes only (unchanged story-2 behaviour).
    Other entities: affected_lot_codes (the only list field) + each finding's record and cites + ids written in finding summaries and the verdict."""
    ids = set(run.get("affected_lot_codes", []))
    if entity != "lot":
        for f in run.get("findings", []):
            ids |= {f.get("record") or ""} | set(f.get("cites") or [])
            ids |= set(ID_RE.findall(f.get("props", {}).get("summary", "")))
        ids |= set(ID_RE.findall(run.get("answer") or ""))
    return {i for i in ids if i}

def score_run(run: dict, story: str) -> dict:
    """Score what the agent listed as affected. Ids it only mentions in findings are a fallback for runs that list none:
    findings also name items the agent cleared (e.g. TEA shipments whose certificate was received), which aren't flags."""
    entity = KEY[story].get("entity", "lot")
    listed = resolve(set(run.get("affected_lot_codes", [])), entity)
    return score(listed or resolve(agent_ids(run, entity), entity), KEY[story]["truth"])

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
        if KEY[story].get("entity", "lot") != "lot":
            print("AGENT", story, score_run(run, story)); sys.exit()
        named = to_codes(run.get("affected_lot_codes", []))
        print("AGENT", story, score(named, KEY[story]["truth"]),
              f"(+{len(run.get('affected_lot_codes', [])) - len(named)} non-lot ids, e.g. supplier raw lots, not scored)")
