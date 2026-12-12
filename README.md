# Knock-on

**When something goes wrong in a chemical plant, find everything it touched, with the evidence.**

Orchestra Hackathon, 12 Dec 2026, track 03 (Heavy industry). Built on TuringDB's `petrochem_ops` graph
(fictional company Norvane Chemicals; synthetic records, real substances and regulations).

- **User:** quality and compliance lead at a chemical manufacturer.
- **Job:** an incident comes in, and they need every lot, shipment, customer and legal duty it touches.
- **What it does:** a tracer agent follows the incident through the graph (read-only). A reviewer agent checks each
  finding against the rule it cites. A person approves. Each run is one commit, so it can be replayed.

## The headline (computed from the graph, see `score.py`)
Contaminated ethylene from a supplier, May 2026:
- The obvious check (lots that failed a lab test) finds **22 lots** and 52 customer sites.
- The real recall reach is **116 lots**, in **226 shipments** to **157 customer sites** in 20 countries.
- The obvious check finds 20 of the 116, so **96 affected lots go unflagged** (recall 0.17).
- **The agent, blind (no README, read-only), found 116 of 116 with 0 wrongly flagged** (run 12 Dec 14:31: 155 s, 31 turns, `claude -p`, no API key). Scored by `score.py`, which resolves every id through the graph.

## Run it
Clone next to TuringDB's datasets repo (or set `ORCHESTRA_DATASETS=/path/to/orchestra-datasets`):

    git clone https://github.com/turing-db/orchestra-datasets && cd orchestra-datasets && ./start.sh
    uv run python scripts/load_graphs.py petrochem_ops     # if the graph is not loaded
    export ANTHROPIC_API_KEY=...                            # agent only

    uv run python ../knockon/score.py                       # baseline vs answer key
    uv run python ../knockon/export.py                      # refresh web/data.json from the graph
    uv run --group agent python ../knockon/serve.py         # page on http://localhost:8765
    uv run --group agent python ../knockon/tracer.py --no-write "Our ethylene supplier reported a converter upset in May 2026. Which of our products, customers and duties are affected?"

## Files
| File | What |
|---|---|
| `tracer.py` | Tracer agent (adapted from TuringDB's example agent). Blind: the schema it sees has the planted stories, example queries and example values stripped, with a leak check. Read-only queries, severity per finding, 40-call cap, one write-back commit per run. |
| `score.py` | Answer key and baseline, computed from the graph. Never shown to the agent. |
| `export.py` | Exports the real recall reach (lots, genealogy edges, shipments, sites) to `web/data.json`. |
| `serve.py` | Page server: static page, latest run, live run, approve/reject decisions. |
| `web/index.html` | The page: ripple view (obvious check vs Knock-on), findings with Approve/Reject. |

## Guardrails
Read-only agent queries · every variable-length path bounded · nothing acted on without approval ·
one commit per run (replayable with `CALL db.history()`) · the data is fictional and is never presented as real.

## Deadline
Submit by **18:15**. Feature freeze at 17:15.
