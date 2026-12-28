# Knock-on

Demo: the hosted page is offline. Watch the [video](https://youtu.be/9rU1Oq3e2os), or run `python3 -m http.server 8765 --bind 127.0.0.1 -d web` and open http://localhost:8765 for the recorded run (3D plant tour: http://localhost:8765/plant.html).

**When something goes wrong in a chemical plant, find everything it touched, with the evidence.**

Orchestra Hackathon, 12 Dec 2026, track 01 (Enterprise: compliance workflows). Built on TuringDB's `petrochem_ops` graph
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
- **The agent, blind** (no README, read-only access), found **116 of 116 with 0 wrongly flagged** on this one planted incident.
  - Fresh run under the stricter reviewer (15:41, 217 s): the reviewer supported **11 of 12** findings and marked one (finding 11, CWC export declarations) *not proven*. File: `evidence/run-154115-ethylene-strict-review.json`.
  - **All 10 completed Modal runs identified exactly the 116 affected lots** (Wilson 95% interval 0.72 to 1.00). See [the evaluation log](modal_eval/README.md).
  - The demo replays an earlier run (14:41, `web/recorded-run.json`). Its reviewer supported 12 of 12 at the time; 7 of 12 pass the stricter cited-ID check added at 15:11 (findings 1, 2, 4, 11 and 12 cite IDs their query did not return).
- Every lot is scored by `score.py`, which resolves each id through the graph.

## Results: all 5 planted incidents, blind (12 Dec, 14:47 to 14:49)
**Earlier runs, before the stricter cited-ID check added at 15:11. All 15 run files are saved in [evidence/readme-15-runs/](evidence/readme-15-runs/) and re-scored with the current `score.py` (`rescore-174702.json`); their reviewer verdicts predate the stricter check and have not been re-reviewed.** The later ethylene run under the stricter check is in the headline above (11 of 12 supported, 217 s).
One plain-English prompt per incident, naming no answer (prompts below). Each finding comes with a filtered evidence query.
The reviewer re-runs that query and supports the finding only if the rows prove it. Scored by `eval.py` against `score.py`'s answer keys.

| Incident | Prompt | Found (vs answer key) | Wrongly flagged | Obvious check | Findings supported | Time |
|---|---|---|---|---|---|---|
| Contaminated ethylene, May 2026 | "Our ethylene supplier reported a converter upset in May 2026. Which of our products, customers and duties are affected?" | **yes**: 116/116 lots | 0 | 20/116 (+2 wrong) | 11/11 | 202 s |
| Vacuum loss, Aug 2026 | "We lost vacuum on a drying column at Westhaven in mid-August 2026. What did it affect?" | **yes**: 3/3 lots | 0 | 2/3 | 10/10 | 139 s |
| EUDR gap | "Are any of our EU shipments exposed under the EU deforestation regulation?" | **yes**: 427/427 lots | 121 (see note) | 0/427 | 8/8 | 213 s |
| Triethanolamine exports | "Check our export compliance for Schedule 3 chemicals in 2026." | **yes**: 5/5 shipments | 0 | 2/5 | 6/8 | 114 s |
| Compressor trip, Sep 2026 | "Was there any deferred maintenance that led to an outage this year, and what did it cost us?" | **yes**: 51/51 delayed orders | 0 | 1/51 (+5 wrong) | 9/9 | 90 s |

**Total: 5 of 5 incidents fully found, 44 of 46 findings supported by the reviewer. One caveat: on EUDR the agent also flagged 121 lots the answer key does not (date-rule reading, see below).**

**Repeated 3 times per incident (15 runs, same prompts, 14:47 to 14:52): every run found every affected item (recall 1.00 in 15 of 15; EUDR over-flagged 121 lots in 2 of 3 runs).**
Reviewer: 132 of 144 findings supported (92%); the weakest run had 5 of 9 (compressor trip). EUDR flagged the same 121 extra lots in 2 of 3 runs and none in the third.
Each of these runs took 90 to 250 s and cost about $0.40 to $1.20 of plan usage (as recorded at the time). Single runs saved locally cost $0.28 to $1.40; a two-round loop run (loop.py) cost $1.68 and took 297 s.

What didn't work, honestly:
- **EUDR, 121 extra lots:** these were made from palm alcohol received *before* the dataset's EUDR date (30 Dec 2025) but shipped to the EU *after* it. The agent applied the date to the shipment; the answer key applies it to raw-material receipt. A person should decide which reading applies. A later Modal run (16:19, `modal_eval/results/modal-161952.json`) over-flagged **659** lots (1,086 found, 427/427 correct): it said the EUDR start date is not in the graph and applied none to the palm-alcohol supplier's lots. The other 3 incidents in that batch were exact (3/3, 5/5, 51/51).
- **TEA, 2 findings unsupported:** the reviewer judged that their evidence rows didn't fully prove the summary.
- **Wording matters:** a vaguer EUDR run at 14:40 found the right supply chain but counted 1,086 lots, and an earlier run that didn't list codes could not be scored. The 15 table runs are in `evidence/readme-15-runs/`; earlier exploratory runs are in `runs/` (not in git), scored with `eval.py --score`.
- Synthetic data, with stories planted by the dataset author, not us: one company, five incidents.

## Repeated runs on Modal and negative control (12 Dec, batches starting at 15:39 and 16:59)
The [evaluation log](modal_eval/README.md) covers both batches. Each run loads `petrochem_ops` on Modal and uses `score.py` to compare lot IDs with the answer key.
- **10 of 10 completed May runs** found 116/116 lots with zero other lots flagged (Wilson 95% interval **0.72–1.00**). The tracer took 156–208 s and cost $0.66–$0.96 per run. Runs 9 and 10 used commit `11cb5a2`. The reviewer was evaluated separately.
- **Negative control** (same prompt, wrong month "February"; 2 runs): both said there is no February upset and named the May one, then traced May anyway. The agent flags the mismatch but substitutes the nearest real incident, so a person must confirm before acting.
- Headline numbers re-checked against the live graph (22 → 116 lots, 226 shipments, 157 sites, 20 countries): all match.
- How we evaluate, and why (pass^k, Wilson intervals, judge bias, negative control): see the papers table in the log.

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
| `claude_tracer.py` | The tracer without an API key (`claude -p`). Its only tool is `query.py` (read-only Cypher). Evidence rules: one claim per finding; a filtered evidence query that returns every number in the summary; an `expected` result; codes of every affected item listed. |
| `reviewer.py` | Reviewer agent. Re-runs each evidence query, checks cited ids exist and that `expected` matches the re-run, then asks a model whether the rows prove the summary. |
| `eval.py`, `incidents.json` | Runs or scores the tracer on every planted incident (`eval.py --score STORY run.json`). |
| `score.py` | Answer key and baseline, computed from the graph. Never shown to the agent. |
| `export.py` | Exports the real recall reach (lots, genealogy edges, shipments, sites) to `web/data.json`. |
| `serve.py` | Page server: static page, latest run, live run, approve/reject decisions. |
| `modal_eval/` | Repeated blind runs on Modal (`run_modal.py`), raw results, and the evaluation log. |
| `web/index.html` | The page: ripple view (obvious check vs Knock-on), findings with Approve/Reject. |

## Guardrails
Read-only agent queries · every variable-length path bounded · nothing acted on without approval ·
one commit per run (replayable with `CALL db.history()`) · the data is fictional and is never presented as real.

## Deadline
Submit by **18:15**. Feature freeze at 17:15.
