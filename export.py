"""Export the real knock-on of each incident from the graph to web/data.json for the page."""
import json
from pathlib import Path
from turingdb import TuringDB

db = TuringDB(host="localhost", port=6666); db.set_graph("petrochem_ops")
rows = lambda q: db.query(q).to_dict("records")

def s2():
    eo = rows('MATCH (l:Lot)-[:CONSUMED]->(m:RawMaterialLot) WHERE m.contaminated = true '
              'RETURN DISTINCT l.code AS code, l.grade AS grade, l.produced_on AS day')
    rm = rows('MATCH (m:RawMaterialLot) WHERE m.contaminated = true RETURN m.code AS code, m.name AS name, m.received_on AS day')
    fin = rows('MATCH (x:Lot)-[:CONSUMED*1..4]->(l:Lot)-[:CONSUMED]->(m:RawMaterialLot) WHERE m.contaminated = true '
               'RETURN DISTINCT x.code AS code, x.grade AS grade, x.produced_on AS day')
    naive = {r["code"] for r in rows('MATCH (n:NonConformance {code:"NC-2026-014"})-[:RAISED_FROM]->(d:Deviation)-[:ON_LOT]->(l:Lot) RETURN DISTINCT l.code AS code')}
    ship = rows('MATCH (s:Shipment)-[:CARRIES_LOT]->(x:Lot)-[:CONSUMED*1..4]->(l:Lot)-[:CONSUMED]->(m:RawMaterialLot), '
                '(s)-[:DELIVERED_TO]->(cs:CustomerSite) WHERE m.contaminated = true '
                'RETURN DISTINCT s.code AS ship, x.code AS lot, cs.name AS site, cs.country AS country')
    nship = rows('MATCH (n:NonConformance {code:"NC-2026-014"})-[:RAISED_FROM]->(d:Deviation)-[:ON_LOT]->(l:Lot)<-[:CARRIES_LOT]-(s:Shipment)-[:DELIVERED_TO]->(cs:CustomerSite) '
                 'RETURN DISTINCT s.code AS ship, cs.name AS site')
    eo_raw = rows('MATCH (l:Lot)-[:CONSUMED]->(m:RawMaterialLot) WHERE m.contaminated = true RETURN DISTINCT l.code AS a, m.code AS b')
    fin_eo = rows('MATCH (x:Lot)-[:CONSUMED*1..4]->(l:Lot)-[:CONSUMED]->(m:RawMaterialLot) WHERE m.contaminated = true '
                  'RETURN DISTINCT x.code AS a, l.code AS b')
    comp = rows('MATCH (n:NonConformance {code:"NC-2026-014"})-[:RAISED_FROM]->(d:Deviation) RETURN count(DISTINCT d) AS k')[0]["k"]
    site = rows('MATCH (n:NonConformance {code:"NC-2026-014"})-->(s:SupplierSite) RETURN s.name AS name, s.incident AS incident, s.country AS country')
    return {"id": "s2", "title": "Contaminated ethylene from a supplier", "date": "May 2026",
            "prompt": "Our ethylene supplier reported a converter upset in May 2026. Which of our products, customers and duties are affected?",
            "source": site, "raw": rm, "eo": eo, "finished": fin, "naive_lots": sorted(naive),
            "shipments": ship, "eo_raw": eo_raw, "fin_eo": fin_eo, "naive_shipments": nship, "deviations": comp}

out = Path(__file__).parent / "web" / "data.json"
d = s2()
out.write_text(json.dumps({"generated": "from TuringDB petrochem_ops, 12 Dec 2026", "incidents": [d]}, indent=1, default=str))
print(out, {k: len(v) if isinstance(v, list) else v for k, v in d.items() if k not in ("prompt", "title")})
print("customer sites:", len({r["site"] for r in d["shipments"]}), "naive sites:", len({r["site"] for r in d["naive_shipments"]}),
      "countries:", len({r["country"] for r in d["shipments"]}))
