# BLACKOUT blind comparison · facilitator only

**Question.** On the same historical case, which claims can someone support about a household deadline, intake of a particular draft, and an award? Can another person reproduce that conclusion from the evidence? This is a methods comparison with a blinded reference author. The separate first-time usability trial measures a different question.

## Run order

1. Keep this folder private. Give one independent reader only `materials/reference-reviewer.zip` from the study directory. Give a different reader only `materials/notices-reviewer.zip`. Neither should have seen the BLACKOUT verdicts, the other reader's responses, the construction settings, or the film. Assign people before seeing their answers. A reviewer already familiar with the demo can facilitate. Record any prior exposure, paid involvement and conflicts. Keep participation and permission to quote separate.
2. Ask both readers to extract the ZIP, open **START-HERE.html**, answer all eight cases independently, click **Download completed response (CSV)** and return the file privately. For the reference reader, the page displays the actual rows from the enclosed SQLite files. They can inspect those files with any SQLite reader. The notices reader sees the same applicant claim and case-specific policy materials. Neither packet links to the product or contains predictions. The same person must not fill both roles. Opening official sources is allowed; use only the assigned notices as of the case date. Report ambiguous evidence in the reasons.
3. Save the original exported CSVs privately. Before opening any method output, record the registration hash and seal printed by the lock command in a dated record outside the run folder. Ideally give the seal back to both readers. Hashes detect later changes against that retained receipt; they do not prove independent authorship or establish a trusted timestamp.
4. Only then run the score command below. Keep the two readers' first responses intact. Inspect the reasons and original source for every disagreement, even one that favors BLACKOUT. If the reference genuinely needs correction, keep the original score and record a separately labeled adjudication. Do not silently change a key, drop a failed case or replace a reader after seeing their answers.
5. The per-claim table, SQL queries with returned rows, and replay checksums are facilitator evidence. Publish only consented, reviewed results. Report “not yet run with independent readers” until both genuine returns have arrived.

## Fixed design and scoring

Eight case IDs, three claims per case, **24 claim decisions per method**. The materials are historical official notices and **simulated** Helene household applications. The filing question asks what the supplied notices can establish for that county and date, not the household's legal eligibility. The application ID is intentionally reused in independent worlds. Do not pool records across cases. No assessment of current benefits is implied.

- **Notices:** the assigned human's three answers using only the case context and allowed notices. Source dates span March 6, 7 and 11, 2025. Cite the allowed release ID for the case. Public Assistance and Individual Assistance are distinct programs.
- **SQL:** independent, read-only Python SQLite queries restricted to the same case, application and draft fingerprint for intake, and the same case and application for decisions. No notice is available to this method. No decision row provides no basis to assert denial or approval. No database is different from an available empty table.
- **BLACKOUT:** the released engine, GitHub main commit 72b9759d933b15f47c1efa30052aaec8be171164. For every case it assesses and replays its saved result from the scenario inputs. The runner compares the resulting receiver SHA-256 with the independent SQL reader's actual file. A mismatch stops the comparison.
- **Equal-evidence control:** combine the independent notices reader's deadline with SQL's intake and award answers. This uses the same kinds of evidence available to BLACKOUT and is a stronger baseline than the restricted methods alone. It is an assembled decision, not a timed test of a person using both tools. A tie is a valid result.

Primary measure: agreement with the precommitted full-evidence reference on all three claims in a case, out of eight. Also report claim-level agreement out of 24, including correct unknowns; missed determinations; and unsupported or incorrect definite claims. The CSV separates every claim by method. A notice-only or SQL-only “unknown” can be the responsible answer for its restricted view even when full evidence settles the question. Do not describe that gap as a factual falsehood. Inspect disagreement reasons with the readers before drawing conclusions. All simulated cases lack a matching award decision; the award column tests restraint, not recognition of a positive award. The cases are selected challenges, not independent samples of real applicants. Do not infer general accuracy, time savings, or superiority from these counts.

## Facilitator commands

Run in this folder with Python 3 and Node.js. The study has already been prepared in `study`. For an independent reproduction, use `python comparison.py prepare fresh-study` with the untouched released exhibit in its existing workspace location. No package install is required. The registration covers the two ZIPs, case manifest, SQLite files, protocol, form and scripts.

```powershell
$registration = (Get-Content study/registration.sha256 -Raw).Trim()
python comparison.py lock study --registration $registration --reference reference.csv --notices notices.csv
# Copy the printed seal into the dated external record first.
$seal = (Get-Content study/locked/seal.sha256 -Raw).Trim()
python comparison.py score study --registration $registration --seal $seal
```

Compare the registration and seal above against your separately retained copies. The commands refuse missing claims, missing reasons, duplicate IDs, changed materials, changed locked answers and accidental overwrite of an existing result. Open `study/results/summary.txt` and `study/results/by-claim.csv`. The two JSON evidence files support inspection of the queries and actual replay records. A perfect run against a synthetic test key is a software check only.

## Neutral invitation

“I’m comparing ways to answer three questions about a fictional application. Please use only the materials in the attached ZIP. Open START-HERE.html, submit your independent answers with a short reason for each, and return the exported CSV privately. Unknown is a valid answer. Please tell me separately if you have already seen the BLACKOUT demo. We’ll ask before using your words publicly.”

