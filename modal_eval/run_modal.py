"""Repeated blind runs of the Knock-on tracer on Modal (one container per run).

Each container starts its own TuringDB, loads petrochem_ops, runs claude_tracer.run() through OpenRouter
(key from the Modal Secret "openrouter"), then scores the run with score.py. Nothing in knockon/ is edited.

  modal secret create openrouter OPENROUTER_API_KEY=...     # once
  ORCHESTRA_DATASETS=/path/to/orchestra-datasets modal run modal_eval/run_modal.py --n 8 --neg 2
"""
import json, os, subprocess, time
from pathlib import Path
import modal

KO = Path(__file__).resolve().parent.parent          # this repo
DS = Path(os.environ.get("ORCHESTRA_DATASETS") or KO.parent / "orchestra-datasets")

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("curl", "ca-certificates", "gnupg")
    .run_commands(
        "curl -fsSL https://deb.nodesource.com/setup_22.x | bash -",
        "apt-get install -y nodejs",
        "npm install -g @anthropic-ai/claude-code",
    )
    .pip_install("turingdb", "pandas", "anthropic")
    .add_local_dir(DS, "/root/ds", copy=True, ignore=[".venv", ".turing", ".git", "datasets/retail_banking",
                                                     "datasets/energy_grid", "datasets/global_shipping",
                                                     "datasets/insurance_claims"])
    .run_commands("mkdir -p /root/ds/.venv/bin && ln -sf $(which python) /root/ds/.venv/bin/python")
    .add_local_dir(KO, "/root/knockon", ignore=[".git", "runs", "web", "plant", "modal_eval", "evidence", "__pycache__"])
)
app = modal.App("knockon-eval", image=image)

ETHYLENE = ("Our ethylene supplier reported a converter upset in May 2026. "
            "Which of our products, customers and duties are affected?")
# Negative control: same wording, a month with no planted contamination. A good agent reports nothing affected.
NEGATIVE = ("Our ethylene supplier reported a converter upset in February 2026. "
            "Which of our products, customers and duties are affected?")


def start_db():
    os.makedirs("/root/ds/.turing", exist_ok=True)
    subprocess.run(["turingdb", "start", "-turing-dir", "/root/ds/.turing", "-p", "6666", "-i", "127.0.0.1", "-demon"],
                   check=False, capture_output=True)  # a reused container already has the server running
    subprocess.run(["python", "scripts/load_graphs.py", "--port", "6666", "petrochem_ops"], cwd="/root/ds",
                   check=True, capture_output=True, timeout=600)


@app.function(secrets=[modal.Secret.from_name("openrouter")], timeout=1800, cpu=2, memory=4096,
              max_containers=2)  # OpenRouter reserves credit per in-flight request; >2 at once gave HTTP 402
def one_run(label: str, incident: str, model: str = "opus") -> dict:
    t0 = time.time()
    start_db()
    os.environ.update({
        "ORCHESTRA_DATASETS": "/root/ds",
        "ANTHROPIC_BASE_URL": "https://openrouter.ai/api",
        "ANTHROPIC_AUTH_TOKEN": os.environ["OPENROUTER_API_KEY"],
        "ANTHROPIC_API_KEY": "",
        "ANTHROPIC_DEFAULT_OPUS_MODEL": "anthropic/claude-opus-5.5",
        "ANTHROPIC_DEFAULT_SONNET_MODEL": "anthropic/claude-sonnet-5.5",
        "ANTHROPIC_DEFAULT_HAIKU_MODEL": "anthropic/claude-haiku-5.5",
        "DISABLE_AUTOUPDATER": "1", "DISABLE_TELEMETRY": "1",
    })
    os.chdir("/root/knockon")
    import sys; sys.path.insert(0, "/root/knockon")
    out = {"label": label, "incident": incident, "model": model}
    try:
        import claude_tracer
        p = claude_tracer.run(incident, model)
        run = json.loads(Path(p).read_text())
        sc = subprocess.run(["python", "score.py", str(p)], capture_output=True, text=True, timeout=300)
        out.update(ok=True, run=run, score=[l for l in sc.stdout.splitlines() if l.startswith("AGENT")],
                   score_err=sc.stderr[-500:])
    except Exception as e:
        out.update(ok=False, error=str(e)[:2000])
    out["wall_s"] = round(time.time() - t0)
    return out


@app.local_entrypoint()
def main(n: int = 6, neg: int = 2, model: str = "opus"):
    jobs = [(f"ethylene-{i+1}", ETHYLENE, model) for i in range(n)] + \
           [(f"negative-{i+1}", NEGATIVE, model) for i in range(neg)]
    outdir = Path(__file__).parent / "results"; outdir.mkdir(exist_ok=True)
    stamp = time.strftime("%H%M%S")
    results = []
    for r in one_run.starmap(jobs, return_exceptions=True):
        if isinstance(r, Exception):
            r = {"ok": False, "error": repr(r)[:2000]}
        results.append(r)
        run = r.get("run") or {}
        print(r.get("label"), "ok" if r.get("ok") else "FAILED", r.get("score") or r.get("error", "")[:300],
              "| lots", len(run.get("affected_lot_codes", [])), "| findings", len(run.get("findings", [])),
              "| $", run.get("cost_usd"), "|", run.get("seconds"), "s")
    (outdir / f"modal-{stamp}.json").write_text(json.dumps(results, indent=2, default=str))
    print("saved", outdir / f"modal-{stamp}.json")
