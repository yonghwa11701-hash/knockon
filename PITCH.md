# Knock-on: 2-minute pitch (Yong)

First-round judging at 18:15 (judges come to the table, then pick a top 10, as heard; confirm at the desk); final pitches at 19:15. Every number below comes from the graph (`score.py`) or a saved run file. About 2.5 spoken words a second: each section's word count fits its time.

## 0:00 Hook (10 s)
"A supplier tells you the ethylene they sold you in May was contaminated. Which customers do you call?"

## 0:10 Problem (20 s), page on **Obvious check**
"Today your quality team checks the batches that failed a lab test. That flags **22 batches**, going to 52 customer sites, and 2 of those aren't even affected. They recall those, and they think they're done."

## 0:30 Reveal (20 s), click **Knock-on**
"This is what's actually out there. The bad ethylene went into 18 intermediate batches, and those went into everything made from them: **116 batches, 226 shipments, 157 customer sites in 20 countries**. **96 affected batches** never failed a test, so nobody flagged them."

## 0:50 How (25 s)
"Knock-on is two agents on TuringDB. The **tracer** follows the trail: supplier, batches, shipments, customers, legal duties. The **reviewer** re-checks every piece of evidence. Then the quality lead approves or rejects each finding: **nothing is acted on without a person**. Every decision is saved as a version of the graph, so an auditor can time travel back to what the agent knew."

## 1:15 What we found (25 s)
"We gave the agent one sentence and kept the answer key hidden. In **all 10 runs on Modal**, it found all 116 affected batches in about three minutes, with no other batches flagged. In a separate run, the reviewer backed 11 of 12 findings and marked the export declaration claim *not proven* for a person to check."

## 1:40 Who buys it (15 s)
"The buyer is the quality and compliance lead at a chemical manufacturer. Recalls, the EU deforestation rule and export controls all need an answer *and* a trail an auditor can check. Today that work is spread across separate systems."

## 1:55 Close (5 s)
"Knock-on: when something goes wrong, find everything it touched, and prove it."

---

## Hard questions
- **"Couldn't a good query do this?"** Yes, if you already knew which path through the data to follow. After an incident nobody does. The agent works it out from a plain-English report, and every step can be replayed.
- **"Did it ever flag too much?"** Yes. On the deforestation rule it over-flags: in one saved run it flagged 659 lots beyond the answer key (it said the regulation's start date is not in the graph, and applied none to the main supplier's lots). It's a date-rule reading a person must make, and the trail shows why.
- **"What else did it find?"** (from the 14:41 demo run; not all re-checked under the stricter check) Things nobody asked about: the supplier's ISO 9001 certificate expired in January, months before the incident; 8 batches made from contaminated feed were released under concession; two major deviations are still open while the corrective action is marked 'effective'.
- **"Doesn't an engineer still have to check it?"** Yes, by design. Today they start from 22 batches and nothing else. With Knock-on they start from 116, each with its evidence, and sign off or reject.
- **"Isn't this what Faraday (YC) does?"** Faraday builds AI for running factory operations. Knock-on does one job: when something goes wrong, it finds everything affected and proves each finding, so a compliance lead can sign it off.
- **"Don't Veeva, TrackWise or Siemens already do this?"** They hold the records: batch genealogy, recall workflows, complaints and deviations. Knock-on starts from a plain-English incident report, follows the links across those records to customers and legal duties, and hands back findings with evidence for sign-off. We'd read from those systems, not replace them.
- **"Any start-up doing this?"** The closest we found is Cognitio Labs (YC), doing traceability records for food under the US FSMA 204 rule. That's food, not chemicals, and it shows regulators already expect fast trace-back.
- **"Why not fine-tune a model?"** We don't train a model. We build the checks around it: the graph, the reviewer, the sign-off. So when a better model comes out, we switch to it without retraining anything.
- **"What does it cost?"** Single runs cost $0.28 to $1.40 in model usage (a two-round loop run cost $1.68) and took about 1.5 to 6 minutes. Full ethylene runs cost $0.66 to $1.26. The ten Modal runs averaged $0.80 each. A nightly sweep could limit agent runs to cases that look unusual.
- **"How sure are you, from so few runs?"** All 10 Modal runs identified exactly the 116 affected lots. The 95% Wilson interval is 0.72 to 1.00. We count runs because the 116 lots come from a single incident. The reviewer rejected all 40 errors we planted in an earlier run's findings (15:21).
- **"What if the agent is wrong?"** It only proposes. The reviewer checks the evidence, a person approves, and every version is kept.
- **"Isn't a second AI just marking its own homework?"** We planted 40 errors in real findings and the reviewer rejected all 40. A 41st change added an ID the query really returned, and it was rightly accepted. Code checks caught about half (wrong counts, wrong IDs) and the AI reviewer caught the rest (changed numbers, extra claims). When we tried a cheaper model as the tracer, it found the same 116 lots in 77 s, but the reviewer rejected 6 of its 7 findings because the evidence didn't hold up (one run, 16:31).
- **"Opus and Sonnet are both Claude. Same blind spots?"** Possibly, which is why the code checks don't depend on any model. A reviewer from a different model family is our next step.
- **"Your prompt says 'May' and names the site. Isn't that a hint?"** A real incident report says that too. The agent never sees the answer key, and the schema it reads has the planted stories stripped out.
- **"Is the data real?"** No. It's TuringDB's synthetic company; the substances and regulations are real. Limits: one company, scenarios planted by the dataset author.
- **"Why a graph?"** (TuringDB's slide) SQL rebuilds every link at query time, and vector search only finds similar text. The graph stores the links, so the agent can follow them.

## Before you say it
- "10 out of 10": 8 re-scored at 16:50 from `modal_eval/results/*.json` with `score.py`, plus 2 fresh runs at 16:59 on commit 11cb5a2 (`modal-165956.json`): all 116/116, 0 wrongly flagged, 156 to 208 s, $0.66 to $0.96. Say "all 5 incidents, 3 runs each" only if Rick shows the run files (14:47 to 14:52); they are not on this machine.

## Phrases to use (from today's talks)
- TuringDB: "follows the trail", "sees knock-on effects", "works across silos", "time travel".
- Bahadır (Consumer Labs): "Agents do the operating. People step in where judgement matters."
- Hüseyin (design): show the job, the evidence and the decision. No fake numbers.
