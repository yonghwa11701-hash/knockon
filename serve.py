"""Knock-on page server. Run from the orchestra-datasets folder:
   uv run --group agent python serve.py   ->  http://localhost:8765
"""
import json, subprocess, sys, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB, RUNS = HERE / "web", HERE / "runs"
RUNS.mkdir(exist_ok=True)
LOCK = threading.Lock()   # the server is threaded: one decisions.json write and one live run at a time
DECISIONS = {"approved", "rejected"}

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
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0) or 0)) or b"{}")
            if not isinstance(body, dict): raise ValueError
        except (ValueError, UnicodeDecodeError):
            return self._json({"error": "body must be a JSON object"}, 400)
        if self.path == "/decide":
            sid, decision = body.get("sid"), body.get("decision")
            if not isinstance(sid, str) or not sid or decision not in DECISIONS:
                return self._json({"error": "need sid and decision (approved or rejected)"}, 400)
            with LOCK:
                p = RUNS / "decisions.json"
                d = json.loads(p.read_text()) if p.exists() else {}
                d[sid] = {"decision": decision, "at": time.strftime("%Y-%m-%dT%H:%M:%S")}
                p.write_text(json.dumps(d, indent=1))
            return self._json({"ok": True})
        if self.path == "/run":
            prompt = body.get("prompt", "")
            if not isinstance(prompt, str) or not prompt.strip():
                return self._json({"error": "empty prompt"}, 400)
            if not LOCK.acquire(blocking=False):
                return self._json({"error": "a live run is already in progress"}, 409)
            try:
                before = set(RUNS.glob("run-*.json"))
                try:
                    r = subprocess.run([sys.executable, str(HERE / "tracer.py"), "--no-write", prompt],
                                       capture_output=True, text=True, timeout=600)
                except subprocess.TimeoutExpired:
                    return self._json({"error": "live run timed out after 10 minutes"}, 504)
                new = sorted(set(RUNS.glob("run-*.json")) - before)   # this run's own file, not just the newest
                if new: return self._json(json.loads(new[-1].read_text()) | {"saved": new[-1].name})
                return self._json({"error": r.stderr[-800:]}, 500)
            finally:
                LOCK.release()
        self._json({"error": "unknown"}, 404)

if __name__ == "__main__":
    print("Knock-on on http://localhost:8765")
    ThreadingHTTPServer(("127.0.0.1", 8765), H).serve_forever()
