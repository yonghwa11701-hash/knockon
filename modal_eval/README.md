# Evaluation log: fact-check, repeated runs on Modal, negative control (12 Dec 2026)

The initial checks and runs took place on 12 Dec 2026 between 15:30 and 15:55. Two additional runs started at 16:59. Raw outputs are in `results/`.

## 1. Fact-check of the headline numbers (15:30–15:38, read-only)
Re-computed against the live `petrochem_ops` graph with `score.py`, or read from `web/recorded-run.json`.

| Claim (README / PITCH) | Check | Result |
|---|---|---|
| Obvious check: 22 lots, 52 sites; 20 correct, 2 wrong | `score.py` baseline; `web/data.json` naive shipments | ✅ 22 found, 20 correct, 2 wrong, 52 sites |
| True reach: 116 lots, 226 shipments, 157 sites, 20 countries | `score.py` truth; unique shipments/sites/countries in `web/data.json` | ✅ (data.json has 258 shipment rows = 226 unique shipments) |
| Agent 116/116, 0 wrongly flagged | `score.py web/recorded-run.json` | ✅ recall 1.0 |
| 163 s, 31 turns | `web/recorded-run.json` | ✅ (cost $0.87) |
| Reviewer supported 12 of 12 | `review.supported` in the recorded file | ✅ in the file. Under the later, stricter citation check: 7/12, then 11/12 in the fresh 15:41 run |
| Reviewer rejects planted false findings | `evidence/reviewer-check-152632.json` | ✅ all 40 planted errors rejected; a 41st change added a citation the query really returned (`ssite:halvard:0`) and was rightly accepted; 0 of 11 real findings rejected |
| Unit tests | `pytest test_reviewer.py` | ✅ 3 passed |
| 5-incident table (44/46, 15 runs, 132/144) | `evidence/readme-15-runs/` (14:47–14:52) | ✅ Re-scored in `rescore-174702.json` (15/15 recall 1.0); ⚠️ reviewer verdicts predate the 15:11 stricter check |

The ten May tracer runs took 156–208 seconds, so the pitch says "about three minutes".

## 2. How to evaluate this properly (literature)
We read these papers (abstracts, plus key sections of 1–3) and took one rule from each:

| Paper | Rule we applied |
|---|---|
| Yao et al. 2024, τ-bench, [arXiv 2406.12045](https://arxiv.org/abs/2406.12045) | Report pass^k over repeated trials with success fixed in advance, not mean recall. |
| Bowyer et al. 2025, [arXiv 2503.01747](https://arxiv.org/abs/2503.01747) | Small n: use Wilson intervals. CLT error bars collapse to zero at 100%. |
| Miller 2024, Adding Error Bars to Evals, [arXiv 2411.00640](https://arxiv.org/abs/2411.00640) | The 116 lots are clustered within one incident: count runs and incidents, not lots. |
| Zheng et al. 2023, [arXiv 2306.05685](https://arxiv.org/abs/2306.05685); Panickssery et al. 2024, [arXiv 2404.13076](https://arxiv.org/abs/2404.13076) | An LLM judge favours its own family. Our reviewer is also Claude, so the planted-error test carries the weight. |
| Zhu et al. 2025, ABC checklist, [arXiv 2507.02825](https://arxiv.org/abs/2507.02825) | Test the grader and add a negative control. |
| Kapoor et al. 2024, AI Agents That Matter, [arXiv 2407.01502](https://arxiv.org/abs/2407.01502) | Report cost next to accuracy. |

## 3. Repeated blind runs on Modal (initial batch and 16:59 follow-up)
`run_modal.py` starts or reuses a TuringDB process in a Modal container, loads `petrochem_ops`, runs the
unchanged `claude_tracer.run()` (Opus, via OpenRouter; the key is a Modal Secret, never in git), then scores the run
with `score.py`.

**Success, defined before running:** every affected lot found and 0 wrongly flagged.

### Ethylene incident (README prompt), 10 runs (8 at 15:39–15:53, 2 more at 16:59 on commit 11cb5a2)
| Result | Value |
|---|---|
| Completed May runs with the exact affected lot set | **10 / 10** (116/116 lots, 0 other lots flagged in each) |
| Wilson 95% interval, per-run success | **0.72 – 1.00** |
| Cost per run | $0.66 – $0.96 (mean $0.80) |
| Tracer time per run | 156 – 208 s |
| Findings per run | 9 – 13 |

The first run (`results/modal-154225.json`) predates `75c17fe`. It also listed 233 non-lot IDs, which the lot scorer excludes.
Runs 2–8 used `75c17fe`. Runs 9–10 used `11cb5a2` and are saved in [modal-165956.json](results/modal-165956.json).
The 10/10 score measures lot identification. The reviewer did not run on these trials. The 11/12 result comes from the [separate 15:41 review](../evidence/run-154115-ethylene-strict-review.json).

### Negative control: same prompt, wrong month ("February 2026"), 2 runs
- Both runs stated that **there is no converter upset in February 2026** and named the real one (May 2026, Halvard Rafnes).
- Both then traced the May incident anyway and listed its 116 lots.
- **Limitation:** the agent substitutes the nearest real incident instead of stopping. It is open about the
  mismatch (in its verdict and `not_confirmed`), but a person must confirm the incident before acting. The approve step
  exists for this. A stricter tracer would return 0 affected and ask for confirmation.

## 4. What is still not tested
- The reviewer was not repeated on Modal, and there is no judge from another model family yet.
- No repeated runs on the other 4 incidents in this batch.
- One synthetic company; answer keys come from the dataset author's planted stories.
- n = 10 is small: the lower bound is 0.72, not "100%".

## 5. Infrastructure notes
- OpenRouter returned HTTP 402 when more than about 2 runs were in flight, because credit is reserved per request.
  The job therefore uses `max_containers=2`. 4 runs failed this way and were re-run.
- A reused container already had TuringDB running, and `turingdb start` failed (fixed: start is now `check=False`).
  This was a harness bug, not a Knock-on bug. Failed runs are kept in `results/` with their errors.
- The saved `cost_usd` values sum to $8.03 for the ten May runs and $1.47 for the two February controls ($9.50 combined). These figures exclude connection tests, failed attempts and Modal compute.

## Reproduce
    modal secret create openrouter OPENROUTER_API_KEY=...
    ORCHESTRA_DATASETS=/path/to/orchestra-datasets modal run modal_eval/run_modal.py --n 10 --neg 2
