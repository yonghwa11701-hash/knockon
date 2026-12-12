# Hack Hub submission text (Knock-on)

Paste field by field. Check each number against README.md before submitting.

**Name:** Knock-on

**Track:** 01 Enterprise (compliance workflows)

**One line:** When something goes wrong in a chemical plant, Knock-on finds everything it touched, with the evidence.

**Intended use:** Knock-on helps quality and compliance leads at chemical manufacturers find the lots, shipments, customers and legal duties affected by a plant incident. It proposes a reviewed, evidence-backed list that a person approves or rejects.

**Problem (2 sentences):** After an incident, quality teams check the batches that failed a lab test. In TuringDB's petrochem graph that catches 20 of the 116 affected lots (plus 2 false alarms), so 96 affected lots ship to 157 customer sites in 20 countries unflagged.

**What it does:**
- A tracer agent reads one plain-English incident report and follows the trail through the TuringDB graph (read-only): supplier, lots, shipments, customers, legal duties.
- A reviewer re-runs every finding's evidence query, with code checks plus a model check, and marks anything it can't prove as *not proven*.
- A person approves or rejects each finding. Each review session is saved as a commit in the graph, so an auditor can time travel back to what the agent knew.
- A 3D plant tour shows where the contamination entered and spread.

**Results (blind; the agent never sees the answer key):**
- Ethylene incident (one planted incident): 116 of 116 lots, 0 wrongly flagged. 10 of 10 repeated fresh runs on Modal found all 116 (Wilson 95% interval 0.72 to 1.00).
- Reviewer: supported 11 of 12 findings on the latest run; rejected 40 of 41 false findings planted into an earlier run.
- Cost: under $1.50 of model usage per run (saved runs $0.28 to $1.40), about 1 to 4 minutes.

**Limits (honest):** Synthetic data (one fictional company, scenarios planted by the dataset author). On the EU deforestation incident the agent flagged 121 extra lots in 2 of 3 runs because it read the date rule differently; a person decides. The reviewer is also Claude; a different model family is the next step.

**Built with:** TuringDB (graph, versioned commits, time travel), Claude (tracer + reviewer), Modal (repeated runs + backup hosting), Vercel.

**Links:**
- Live demo: https://ai-work--knockon-web-web.us-east.modal.run
- 3D plant tour: https://ai-work--knockon-web-web.us-east.modal.run/plant.html
- Earlier build (Vercel, before the plant tour): https://web-tau-indol-90.vercel.app
- Repo: https://github.com/yonghwa11701-hash/knockon (private: ask the desk whether judges need access)
- Video: [add after recording]

**Team:** Yong Hwa Hong (pitch, UI, evaluation), Rick Sarkar (agents, reviewer, eval), Hein (hosting, write-back, replay).
