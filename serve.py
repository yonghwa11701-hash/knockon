"""Knock-on page server. Run from the orchestra-datasets folder:
   uv run --group agent python serve.py   ->  http://localhost:8765
"""
import json, os, subprocess, sys, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB, RUNS = HERE / "web", HERE / "runs"
RUNS.mkdir(exist_ok=True)

def latest():
    files = sorted(RUNS.glob("run-*.json"))
    return files[-1] if files else None

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(WEB), **k)
    def _json(self, obj, code=200):
        b = json.dumps(obj, default=str).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if self.path.startswith("/runs/latest.json"):
            f = latest() or (WEB / "recorded-run.json" if (WEB / "recorded-run.json").exists() else None)
            return self._json(json.loads(f.read_text()) | {"saved": f.name}) if f else self._json({"error": "no run"}, 404)
        return super().do_GET()
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0) or 0)) or b"{}")
        if self.path == "/decide":
            p = RUNS / "decisions.json"
            d = json.loads(p.read_text()) if p.exists() else {}
            d[body["sid"]] = {"decision": body["decision"], "at": time.strftime("%Y-%m-%dT%H:%M:%S")}
            p.write_text(json.dumps(d, indent=1)); return self._json({"ok": True})
        if self.path == "/run":
            before = latest()
            # Same engine as the saved test runs: claude_tracer.py (Claude Code login, no API key), then the reviewer.
            r = subprocess.run([sys.executable, str(HERE / "claude_tracer.py"), body.get("prompt", "")],
                               cwd=HERE, capture_output=True, text=True, timeout=1500)
            f = latest()
            if not (f and f != before):
                return self._json({"error": (r.stderr or r.stdout)[-800:] or "tracer gave no result"}, 500)
            rv = subprocess.run([sys.executable, str(HERE / "reviewer.py"), str(f)],
                                cwd=HERE, capture_output=True, text=True, timeout=600)
            out = json.loads(f.read_text()) | {"saved": f.name}
            if rv.returncode: out["review_error"] = (rv.stderr or rv.stdout)[-800:]
            return self._json(out)
        self._json({"error": "unknown"}, 404)

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8765))
    print(f"Knock-on on http://localhost:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
