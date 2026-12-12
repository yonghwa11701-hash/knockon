"""Knock-on tracer without an API key: runs Claude Code headless (`claude -p`) with ONE tool,
a read-only query script. No file reading, so it cannot see the dataset README.

  python claude_tracer.py "incident text"      -> runs/run-HHMMSS.json (same format as tracer.py)
"""
import json, subprocess, sys, time, re
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.argv_saved = sys.argv; sys.argv = [sys.argv[0]]
import tracer  # reuse the blind schema and the prompt
sys.argv = sys.argv_saved
PY = tracer.ROOT / ".venv" / "bin" / "python"
Q = HERE / "query.py"
SANDBOX = HERE / "runs" / "sandbox"; SANDBOX.mkdir(parents=True, exist_ok=True)

schema = tracer.safe_readme((tracer.ROOT / "datasets" / "petrochem_ops" / "README.md").read_text())
system = tracer.SYSTEM.format(agent="knockon_tracer", graph="petrochem_ops").replace(
    "Start with describe_schema, then use run_cypher.",
    f"The schema is below. Run queries ONLY with the Bash command:  {PY} {Q} \"<one Cypher query>\"  "
    "(wrap the query in double quotes, use single quotes inside it). Do not run any other command.") \
    .replace("call record_agent_action once", "add one item to findings") + "\n\nSCHEMA\n" + schema

FINDINGS = {"type": "object", "required": ["verdict", "findings", "not_confirmed"], "properties": {
    "verdict": {"type": "string"},
    "counts": {"type": "object", "properties": {"lots": {"type": "integer"}, "shipments": {"type": "integer"}, "customer_sites": {"type": "integer"}}},
    "affected_lot_codes": {"type": "array", "items": {"type": "string"}},
    "findings": {"type": "array", "items": {"type": "object",
        "required": ["record_sid", "step_code", "kind", "summary", "outcome", "cites", "confidence", "severity", "evidence_query"],
        "properties": {"record_sid": {"type": "string"}, "step_code": {"type": "string"}, "kind": {"type": "string"},
                       "summary": {"type": "string"}, "outcome": {"type": "string"}, "cites": {"type": "array", "items": {"type": "string"}},
                       "confidence": {"type": "number"}, "severity": {"type": "string", "enum": ["high", "medium", "low"]},
                       "evidence_query": {"type": "string"}}}},
    "not_confirmed": {"type": "array", "items": {"type": "string"}}}}

def run(incident: str, model: str = "opus") -> Path:
    t0 = time.time()
    cmd = ["claude", "-p", incident, "--system-prompt", system, "--tools", "Bash",
           "--allowedTools", f"Bash({PY} {Q}:*)", "--output-format", "json", "--json-schema", json.dumps(FINDINGS),
           "--strict-mcp-config", "--setting-sources", "project", "--max-turns", "45", "--model", model]
    r = subprocess.run(cmd, cwd=SANDBOX, capture_output=True, text=True, timeout=1500)
    out = json.loads(r.stdout or "{}")
    res = out.get("structured_output") or {}
    if not res and isinstance(out.get("result"), str):
        m = re.search(r"\{.*\}", out["result"], re.S); res = json.loads(m.group(0)) if m else {}
    findings = [{"sid": f"act:knockon-{int(t0)}-{i}", "step": f["step_code"], "record": f["record_sid"], "cites": f["cites"],
                 "evidence_query": f.get("evidence_query"),
                 "props": {"sid": f"act:knockon-{int(t0)}-{i}", "name": f["summary"][:80], "kind": f["kind"], "summary": f["summary"],
                           "outcome": f["outcome"], "confidence": f["confidence"], "severity": f["severity"],
                           "review_status": "pending_review", "at": time.strftime("%Y-%m-%dT%H:%M:%S")}}
                for i, f in enumerate(res.get("findings", []))]
    p = HERE / "runs" / f"run-{time.strftime('%H%M%S')}.json"
    p.write_text(json.dumps({"incident": incident, "answer": res.get("verdict", ""), "counts": res.get("counts"),
                             "affected_lot_codes": res.get("affected_lot_codes", []), "not_confirmed": res.get("not_confirmed", []),
                             "findings": findings, "engine": "claude -p (no API key)", "seconds": round(time.time() - t0),
                             "turns": out.get("num_turns"), "cost_usd": out.get("total_cost_usd"),
                             "log": [f"{len(findings)} findings in {round(time.time()-t0)} s, {out.get('num_turns')} turns"],
                             "raw_error": None if res else (r.stderr[-1500:] or out)}, indent=2, default=str))
    return p

if __name__ == "__main__":
    print(run(" ".join(sys.argv[1:]) or "Our ethylene supplier reported a converter upset in May 2026. Which of our products, customers and duties are affected?"))
