# Re-review of the export-control finding (12 Dec, 17:54)

**What failed.** In the strict run `run-154115-ethylene-strict-review.json`, the reviewer supported 11 of 12 findings. It rejected finding 11 (`export_control`, TEA 99). The agent's evidence query returned 57 declarations with certificate "received". It did not return the CWC schedule or the regulation, so the summary ("CWC Schedule 3", "CWC export declarations") said more than the rows showed.

**Is the claim true in the graph?** Yes. `ProductGrade TEA-99 -[:IS_SUBSTANCE]-> Substance Triethanolamine`, `cwc_schedule = 3`, and every declaration is linked `-[:UNDER]-> reg:cwc`.

**Method.**
1. Took only that finding from the 15:41 run. Kept the finding text, cites, `expected` ("decls=57") and the graph unchanged.
2. Added two `MATCH` clauses to the agent's evidence query. They return `sub.name`, `sub.cwc_schedule` and `reg.sid`. The agent's original query is kept as `original_evidence_query`.
3. Ran the same reviewer, unchanged: `uv run --project ~/hackathon/turingdb-src/orchestra-datasets python reviewer.py evidence/rereview-export-cwc-1755.json`. It re-runs the query on TuringDB, applies the deterministic checks (`expected`, cited IDs returned, IDs exist) and asks `claude -p` (sonnet, no tools).

**Result.** 1 of 1 supported. `expected_ok` true, 0 unreturned cites, 0 missing cites. Reviewer caveat: the query only matches shipments that *have* a declaration, so it does not show that every affected TEA shipment is covered.

**How to describe it.** The team amended this query; the agent did not. Correct wording: "The agent's claim was true, but its evidence query left out the CWC columns. With them added, the same reviewer supports it." Do not say "12 of 12 in the strict run". That run is still 11 of 12. A fix in the agent (tell it to return every column a summary relies on) and a fresh run are still to do, after the pitches.
