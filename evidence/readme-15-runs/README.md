# The 15 runs behind the README's 5-incident table (12 Dec, 14:47 to 14:52)

Each incident ran 3 times with the prompts in `prompts.json`: set C2 at 14:47, then D1 and D2 at 14:49 to 14:52, all in parallel.
File names are `<set>-<story>-run-HHMMSS-<pid>.json`.

- **Code:** tracer `claude_tracer.py` at 6040bdd (evidence rules, `expected`, list every affected code). Reviewer `reviewer.py` at bf32efd (`expected` check, 60 rows).
- **Not this reviewer:** these verdicts predate the stricter citation check (b28f140: every cited id must be returned as a value). They have not been re-reviewed with it.
- **Re-scored at 17:47 with the current `score.py`:** `rescore-174702.json`. Reproduce with
  `uv run python ../knockon/eval.py --score <story> <file> ...` (story `s1_vacuum_loss` is scored with key `s1_vacuum_loss_water`).

| | Ethylene | Vacuum loss | EUDR | TEA exports | Compressor trip |
|---|---|---|---|---|---|
| Found (all 3 runs) | 116/116 | 3/3 | 427/427 | 5/5 | 51/51 |
| Wrongly flagged | 0, 0, 0 | 0, 0, 0 | 121, 0, 121 | 0, 0, 0 | 0, 0, 0 |
| Reviewer (C2, D1, D2) | 11/11, 10/11, 14/14 | 10/10, 8/8, 9/10 | 8/8, 9/10, 11/11 | 6/8, 6/7, 7/7 | 9/9, 9/11, 5/9 |

Totals: recall 1.00 in 15 of 15 runs. Reviewer 132 of 144 (C2 alone: 44 of 46).
