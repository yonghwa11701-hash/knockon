# Knock-on: 2-minute pitch (Yong)

First-round judging at 18:15 (at the table); final pitches at 19:15. Every number below comes from the graph (`score.py`). Fill [AGENT] only from a real run.

## 0:00 Hook (10 s)
"A supplier tells you the ethylene they sold you in May was contaminated. Which customers do you call?"

## 0:10 Problem (20 s), page on **Obvious check**
"Today your quality team checks the batches that failed a lab test. That flags **22 batches**, going to 52 customer sites, and 2 of those aren't even affected. They recall those, and they think they're done."

## 0:30 Reveal (20 s), click **Knock-on**
"This is what's actually out there. The contaminated ethylene went into 18 intermediate batches, and those went into everything made after them: **116 batches, 226 shipments, 157 customer sites in 20 countries**. **96 affected batches** never failed a test, so nobody flagged them."

## 0:50 How (30 s)
"Knock-on is two agents on TuringDB.
- The **tracer** *follows the trail* through the company's graph, from supplier to batches to shipments to customers to legal duties. That's TuringDB's own idea: agents that *see knock-on effects*.
- The **reviewer** re-runs every piece of evidence and checks it against the rule it cites.
- Then **people step in where judgement matters**: the quality lead approves or rejects each finding. Nothing is acted on without them.
- Every decision is saved as a version of the graph, so an auditor can **time travel** back and see exactly what the agent knew when it decided."

## 1:20 What we found (20 s)
"We tested it blind: the agent never sees the answers. From one plain-English sentence, in under 3 minutes, it found **all 116 batches, with none wrongly flagged**. The obvious check found 20. It also flagged things nobody asked about: the supplier's ISO 9001 certificate expired in January, months before the incident; 8 batches made from contaminated feed were released under concession; and two major deviations are still open while the corrective action is marked 'effective'. A second agent re-runs every piece of evidence: on our latest run it supported 11 of 12 findings and flagged the 12th as not proven, so the person sees that too. And it said what it could NOT confirm instead of guessing."

## 1:40 Who buys it (15 s)
"The buyer is the quality and compliance lead at a chemical manufacturer. Recalls, the EU deforestation rule and export controls all need an answer *and* a trail an auditor can check. Today that work is spread across separate systems."

## 1:55 Close (5 s)
"Knock-on: when something goes wrong, find everything it touched, with the evidence."

---

## Hard questions
- **"Couldn't a good query do this?"** Yes, if you already knew which path through the data to follow. After an incident nobody does. The agent works it out from a plain-English report, and every step can be replayed.
- **"What if the agent is wrong?"** It only proposes. The reviewer checks the evidence, a person approves, and every version is kept.
- **"Your prompt says 'May' and names the site. Isn't that a hint?"** A real incident report says that too. The agent never sees the answer key, and the schema it reads has the planted stories stripped out.
- **"Is the data real?"** No. It's TuringDB's synthetic company; the substances and regulations are real. Limits: one company, scenarios planted by the dataset author.
- **"Why a graph?"** (TuringDB's slide) SQL rebuilds every link at query time, and vector search only finds similar text. The graph stores the links, so the agent can follow them.

## Phrases to use (from today's talks)
- TuringDB: "follows the trail", "sees knock-on effects", "works across silos", "time travel".
- Bahadır (Consumer Labs): "Agents do the operating. People step in where judgement matters."
- Hüseyin (design): show the job, the evidence and the decision. No fake numbers.
