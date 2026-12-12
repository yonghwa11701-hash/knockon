"""Rebuild static shipment paths from the synthetic petrochem_ops JSONL snapshot.

Usage: python3 export_impacts.py path/to/petrochem_ops.jsonl.gz
The incident anchors and scope match web/examples.json. Export only the fields
needed for the dashboard. No database service or model is required.
"""
from collections import defaultdict
import gzip
import json
from pathlib import Path
import sys

CUTOFF = "2025-12-30"


def export(path):
    nodes, ids, eu = {}, {}, set()
    edges = {label: defaultdict(list) for label in (
        "AFFECTED", "CARRIES_LOT", "DELIVERED_TO", "SHIPPED_FROM", "CONSUMED",
        "DELAYED_BY", "HAS_LINE", "FULFILS", "FOR_SHIPMENT", "ABOUT_SHIPMENT")}
    with gzip.open(path, "rt") as source:
        for line in source:
            obj = json.loads(line)
            if obj["type"] == "node":
                kind, p = obj["labels"][0], obj["properties"]
                if kind == "Country" and p["eu_member"]:
                    eu.add(p["code"])
                if kind in ("AlarmEvent", "SupplierSite", "Lot", "Shipment", "CustomerSite",
                            "RawMaterialLot", "SalesOrder", "ExportDeclaration", "Complaint"):
                    nodes[obj["id"]] = p
                    ids[p["sid"]] = obj["id"]
            elif obj.get("label") in edges:
                edges[obj["label"]][obj["start"]["id"]].append(obj["end"]["id"])

    vacuum = set(edges["AFFECTED"][ids["alarm:WH-2608-vacuum"]])
    trip = ids["alarm:TM-2609-k210"]
    orders = {line: order for order, alarms in edges["DELAYED_BY"].items() if trip in alarms
              for line in edges["HAS_LINE"][order]}
    pending = {ship for declaration, ships in edges["FOR_SHIPMENT"].items()
               if nodes[declaration]["enduser_certificate"] == "pending" for ship in ships}
    dumai = ids["ssite:oleo_id:0"]
    receipts = {raw for raw, sites in edges["SHIPPED_FROM"].items() if dumai in sites}
    complaint = next(i for i, p in nodes.items() if p.get("code") == "CP-2601")
    complained_lots = {lot for ship in edges["ABOUT_SHIPMENT"][complaint]
                       for lot in edges["CARRIES_LOT"][ship]}
    result = {key: [] for key in ("vacuum", "exports", "eudr", "outage")}
    for ship, sites in edges["DELIVERED_TO"].items():
        if ship not in nodes or not nodes[ship]["sid"].startswith("ship:"):
            continue
        delivery = nodes[ship]
        for site in sites:
            customer = nodes[site]
            base = dict(ship=delivery["code"], site=customer["name"], country=customer["country"])
            for line in edges["FULFILS"].get(ship, []):
                if line in orders:
                    order = nodes[orders[line]]
                    result["outage"].append(dict(base, item=order["code"], grade="Late" if delivery["late"] else "On time",
                                                 selected=delivery["late"], penalty=order["otif_penalty_eur"]))
            for lot in edges["CARRIES_LOT"].get(ship, []):
                p = nodes[lot]
                row = dict(base, item=p["code"], grade=p["grade"])
                if lot in vacuum:
                    result["vacuum"].append(dict(row, selected=lot in complained_lots))
                if ship in pending:
                    result["exports"].append(dict(row, selected=base["country"] == "TR"))
                if base["country"] in eu and delivery["shipped_on"] >= CUTOFF:
                    for raw in receipts.intersection(edges["CONSUMED"].get(lot, [])):
                        result["eudr"].append(dict(row, raw=nodes[raw]["code"], month=delivery["shipped_on"][:7],
                                                   selected=nodes[raw]["received_on"] >= CUTOFF))
    for rows in result.values():
        rows.sort(key=lambda r: (r["item"], r["ship"], r.get("raw", "")))
    return result


def counts(rows):
    return tuple(len({r[key] for r in rows}) for key in ("item", "ship", "site", "country"))


if __name__ == "__main__":
    maps = export(sys.argv[1])
    for key, rows in maps.items():
        print(key, counts(rows), counts([r for r in rows if r["selected"]]), sorted({r["grade"] for r in rows}))
    expected = {"vacuum": (3, 26, 24, 15), "exports": (5, 5, 3, 3),
                "eudr": (548, 919, 164, 13), "outage": (51, 65, 35, 16)}
    for key, totals in expected.items():
        if counts(maps[key]) != totals:
            raise ValueError(f"{key} differs from the recording")
    if len({r["item"] for r in maps["eudr"] if r["selected"]}) != 427:
        raise ValueError("Unexpected receipt-date scope")
    # One shipment path per line keeps changes to the snapshot reviewable.
    sections = []
    for key, rows in maps.items():
        lines = ",\n".join("    " + json.dumps(row, separators=(",", ":")) for row in rows)
        sections.append(f'  "{key}": [\n{lines}\n  ]')
    (Path(__file__).parent / "web" / "impacts.json").write_text("{\n" + ",\n".join(sections) + "\n}\n")
