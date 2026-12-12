"""Knock-on tracer without an API key: runs Claude Code headless (`claude -p`) with ONE tool,
a read-only query script. No file reading, so it cannot see the dataset README.

  python claude_tracer.py "incident text"      -> runs/run-HHMMSS.json (same format as tracer.py)
"""
import json, os, subprocess, sys, time, re
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.argv_saved = sys.argv; sys.argv = [sys.argv[0]]
import tracer  # reuse the blind schema and the prompt
sys.argv = sys.argv_saved
PY = tracer.ROOT / ".venv" / "bin" / "python"
Q = HERE / "query.py"
SANDBOX = HERE / "runs" / "sandbox"; SANDBOX.mkdir(parents=True, exist_ok=True)

# A sceptical reviewer re-runs each finding's evidence_query on its own and rejects the finding unless those rows
# alone prove every fact in its summary. Broad queries (unfiltered counts, all lots of a status) are rejected.
EVIDENCE_RULES = """

If the reported incident conflicts with the graph, set needs_clarification=true, ask the user to confirm the
incident in verdict, explain the mismatch in not_confirmed and return empty findings and affected_lot_codes.
Omit counts in that case. Otherwise set needs_clarification=false.

EVIDENCE RULES (a sceptical reviewer re-runs every evidence_query on its own and rejects the finding otherwise):
- One finding = one claim. If a claim has several facts that need different queries, split it into several findings.
- The evidence_query must be scoped to THIS finding: anchor it on the finding's own record and cites (for example
  WHERE x.sid IN ['lot:A', 'lot:B'] or a MATCH from the incident's root record along the path you followed), never an
  unfiltered scan of a label or "all lots with status X".
- It must RETURN the columns that show every number, date, status and name the summary states. If the summary gives
  a count, the query returns exactly that count (count(DISTINCT ...)) for exactly that set. Keep it under 200 rows.
- Before you add a finding, run its evidence_query yourself and check the rows prove the summary word for word.
  If they don't, fix the query or cut the summary down to what the rows show. Write nothing the rows don't show.
- A query error or 0 rows proves nothing: fix the query or drop the finding. TuringDB rejects ORDER BY on anything that is
  not a RETURNed column when the query aggregates (collect, count, ...), so leave ORDER BY out of evidence queries.
- Set "expected" to what the evidence_query returns, in one of two forms: "N rows" (the query returns N rows) or
  "column=N" (the first row's RETURNed column has value N, e.g. "shipments=226"). The reviewer checks it exactly.
- Each cite must be an exact sid returned as a value, including inside collect(DISTINCT n.sid).
  A sid used only in MATCH or WHERE does not count. For totals, return the ids alongside the count.
- In affected_lot_codes, list every confirmed affected item of the primary kind, once. For a production or feed
  incident, list only Lot codes (intermediates and finished lots) connected to the cause by the production genealogy.
  For an export incident list shipment codes (DL-...), and for order delays list sales order codes (SO-...).
  Keep other entity types in the findings. Put candidates with no confirmed link to the incident in not_confirmed,
  even when they share a complaint, deviation or investigation. Check the list against the distinct count.
- Prefer 6 to 12 findings that each pass this check over many that don't."""

schema = tracer.safe_readme((tracer.ROOT / "datasets" / "petrochem_ops" / "README.md").read_text())
system = tracer.SYSTEM.format(agent="knockon_tracer", graph="petrochem_ops").replace(
    "Start with describe_schema, then use run_cypher.",
    f"The schema is below. Run queries ONLY with the Bash command:  {PY} {Q} \"<one Cypher query>\"  "
    "(wrap the query in double quotes, use single quotes inside it). Do not run any other command.") \
    .replace("call record_agent_action once", "add one item to findings") + EVIDENCE_RULES + "\n\nSCHEMA\n" + schema

FINDINGS = {"type": "object", "required": ["verdict", "findings", "affected_lot_codes", "not_confirmed", "needs_clarification"], "properties": {
    "needs_clarification": {"type": "boolean"},
    "verdict": {"type": "string"},
    "counts": {"type": "object", "description": "Each count must equal the number of distinct codes of that kind in affected_lot_codes.",
               "properties": {"lots": {"type": "integer", "description": "Distinct Lot codes listed in affected_lot_codes, all genealogy levels (intermediate and finished)."},
                              "shipments": {"type": "integer", "description": "Distinct shipment codes listed in affected_lot_codes."},
                              "customer_sites": {"type": "integer", "description": "Distinct customer sites the listed shipments went to."}}},
    "affected_lot_codes": {"type": "array", "items": {"type": "string"}},
    "findings": {"type": "array", "items": {"type": "object",
        "required": ["record_sid", "step_code", "kind", "summary", "outcome", "cites", "confidence", "severity", "evidence_query", "expected"],
        "properties": {"record_sid": {"type": "string"}, "step_code": {"type": "string"}, "kind": {"type": "string"},
                       "summary": {"type": "string"}, "outcome": {"type": "string"}, "cites": {"type": "array", "items": {"type": "string"}},
                       "confidence": {"type": "number"}, "severity": {"type": "string", "enum": ["high", "medium", "low"]},
                       "evidence_query": {"type": "string"}, "expected": {"type": "string"}}}},
    "not_confirmed": {"type": "array", "items": {"type": "string"}}}}

def run(incident: str, model: str = "opus") -> Path:
    t0 = time.time()
    cmd = ["claude", "-p", incident, "--system-prompt", system, "--tools", "Bash",
           "--allowedTools", f"Bash({PY} {Q}:*)", "--output-format", "json", "--json-schema", json.dumps(FINDINGS),
           "--strict-mcp-config", "--setting-sources", "project", "--max-turns", "60", "--model", model]
    r = subprocess.run(cmd, cwd=SANDBOX, capture_output=True, text=True, timeout=1500)
    out = json.loads(r.stdout or "{}")
    if r.returncode or out.get("is_error"):
        raise RuntimeError(f"Tracer failed: {out.get('result') or r.stderr or 'no result'}")
    res = out.get("structured_output") or {}
    if not res and isinstance(out.get("result"), str):
        m = re.search(r"\{.*\}", out["result"], re.S); res = json.loads(m.group(0)) if m else {}
    if (not isinstance(res, dict) or not isinstance(res.get("verdict"), str)
            or not isinstance(res.get("needs_clarification"), bool)
            or not all(isinstance(res.get(k), list) for k in ("findings", "affected_lot_codes", "not_confirmed"))):
        raise RuntimeError("Incomplete tracer response. No replay was saved.")
    if res["needs_clarification"]:
        # A conflicting answer must never feed a replacement incident to review or write-back.
        res.update(findings=[], affected_lot_codes=[], counts=None)
    findings = format_findings(res, t0)
    p = HERE / "runs" / f"run-{time.strftime('%H%M%S')}-{os.getpid()}.json"
    p.write_text(json.dumps({"incident": incident, "answer": res.get("verdict", ""), "counts": res.get("counts"),
                             "needs_clarification": res["needs_clarification"],
                             "affected_lot_codes": res.get("affected_lot_codes", []), "not_confirmed": res.get("not_confirmed", []),
                             "findings": findings, "engine": "claude -p (no API key)", "seconds": round(time.time() - t0),
                             "turns": out.get("num_turns"), "cost_usd": out.get("total_cost_usd"),
                             "log": [f"{len(findings)} findings in {round(time.time()-t0)} s, {out.get('num_turns')} turns"],
                             "raw_error": None, "code_versions": code_versions()}, indent=2, default=str))
    return p

def code_versions() -> dict:
    """Last commit of each file that decides a result, so every saved number can be traced to code."""
    out = {}
    for f in ("claude_tracer.py", "query.py", "reviewer.py", "score.py"):
        try:  # Modal containers have no git or .git: record "unknown" rather than lose the finished run
            r = subprocess.run(["git", "log", "-1", "--format=%h", "--", f], cwd=HERE, capture_output=True, text=True)
            dirty = subprocess.run(["git", "diff", "--quiet", "HEAD", "--", f], cwd=HERE, capture_output=True).returncode not in (0,)
            out[f] = (r.stdout.strip() + ("+uncommitted" if dirty else "")) if r.returncode == 0 and r.stdout.strip() else "unknown"
        except OSError:
            out[f] = "unknown"
    return out

def format_findings(res: dict, t0: float) -> list:
    """Convert a structured tracer response into the review and replay format."""
    findings = [{"sid": f"act:knockon-{int(t0)}-{i}", "step": f["step_code"], "record": f["record_sid"], "cites": f["cites"],
                 "evidence_query": f.get("evidence_query"), "expected": f.get("expected"),
                 "props": {"sid": f"act:knockon-{int(t0)}-{i}", "name": f["summary"][:80], "kind": f["kind"], "summary": f["summary"],
                           "outcome": f["outcome"], "confidence": f["confidence"], "severity": f["severity"],
                           "review_status": "pending_review", "at": time.strftime("%Y-%m-%dT%H:%M:%S")}}
                for i, f in enumerate(res.get("findings", []))]
    return findings

if __name__ == "__main__":
    print(run(" ".join(sys.argv[1:]) or "Our ethylene supplier reported a converter upset in May 2026. Which of our products, customers and duties are affected?"))
