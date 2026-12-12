# Hack Hub submission text (Knock-on)

Paste field by field. Check each number against README.md before submitting.

**Name:** Knock-on

**Track:** 01 Enterprise (compliance workflows)

**One line:** When something goes wrong in a chemical plant, Knock-on finds everything it touched, with the evidence.

**Intended use:** Knock-on helps quality and compliance leads at chemical manufacturers find the lots, shipments, customers and legal duties affected by a plant incident. It proposes a reviewed, evidence-backed list that a person approves or rejects.

**Problem**

After an incident, a lab check alone caught 20 of the 116 affected lots in TuringDB's petrochem graph and flagged two unrelated lots. Of the 96 lots it missed, 61 shipped to 123 customer sites in 19 countries.

**What it does:**
- A tracer agent reads one plain-English incident report and follows the trail through the TuringDB graph (read-only): supplier, lots, shipments, customers, legal duties.
- A reviewer re-runs every finding's evidence query, with code checks plus a model check, and marks anything it can't prove as *not proven*.
- A person approves or rejects each finding. Each review session is saved as a commit in the graph, so an auditor can time travel back to what the agent knew.
- A 3D plant tour shows where the contamination entered and spread.

**Results (blind; the agent never sees the answer key):**
- We tested one planted ethylene incident 10 times on Modal. All 10 runs identified all 116 affected lots with zero other lots flagged (Wilson 95% interval 0.72 to 1.00).
- In a separate ethylene run at 15:41, the reviewer supported 11 of 12 findings. It rejected 40 of 41 false findings planted in an earlier run (evidence/reviewer-check-152632.json).
- Single runs cost $0.28 to $1.40 in model usage and took about 1 to 4 minutes.

**Limits (honest):** Synthetic data (one fictional company, scenarios planted by the dataset author). On the EU deforestation incident the agent over-flagged: 121 extra lots in 2 of 3 early runs and 659 in a later run, because it read the date rule differently (the later run applied no start date); a person decides. The reviewer is also Claude; a different model family is the next step.

**Built with:** TuringDB (graph, versioned commits, time travel), Claude (tracer + reviewer), Modal (repeated runs + backup hosting), Vercel.

**Links:**
- Live demo: https://ai-work--knockon-web-web.us-east.modal.run
- 3D plant tour: https://ai-work--knockon-web-web.us-east.modal.run/plant.html
- Earlier build (Vercel, before the plant tour): https://web-tau-indol-90.vercel.app
- Repo: https://github.com/yonghwa11701-hash/knockon (public)
- Video: [add after recording]

**Team:** Yong Hwa Hong (pitch, UI, evaluation), Rick Sarkar (agents, reviewer, eval), Hein (hosting, write-back, replay).
