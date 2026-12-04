# What does each piece of evidence buy you?

A fictional North Carolina household sees a timeout on March 10, 2025. An AI says its filing deadline was April 7 and its application was approved. Which parts can the navigator defend?

| Evidence available, Buncombe after save | Household deadline | Intake | Award |
| --- | --- | --- | --- |
| March 7 state notice alone | 2025-04-07 | Unconfirmed | Unconfirmed |
| Native SQLite queries alone | Unconfirmed | Received | Unconfirmed |
| Notice and native SQL together | 2025-04-07 | Received | Unconfirmed |
| BLACKOUT using the same evidence | 2025-04-07 | Received | Unconfirmed |

The state notice names Buncombe and gives the Individual Assistance deadline as April 7. It omits Wake. A matching receipt establishes that the fictional application arrived. A matching program decision is needed to say it was approved. [Read the historical notice](https://www.ncdps.gov/news/press-releases/2025/03/07/governor-stein-announces-30-day-fema-extension-individual-assistance).

### Change one thing and repeat

Read each row against its named comparison case. All six runs give the applicant the same timeout. The first three run the public verifier and replay. The last three use its underlying receiver and verdict functions to test stored decisions that the website does not offer as choices.

| Change | Compared with | Case | Household deadline | Intake | Award |
| --- | --- | --- | --- | --- | --- |
| Starting case | — | base | 2025-04-07 | Received | Unconfirmed |
| Buncombe → Wake | base | county | Unconfirmed | Received | Unconfirmed |
| Timeout moves before save | base | timing | 2025-04-07 | Unconfirmed | Unconfirmed |
| Add another applicant's approval | base | other | 2025-04-07 | Received | Unconfirmed |
| Move that approval to this applicant | other | approved | 2025-04-07 | Received | Approved |
| Change the matching decision to denied | approved | denied | 2025-04-07 | Received | Denied |

The combined notice-and-SQL baseline agrees with BLACKOUT on all 18 claim results. BLACKOUT puts both kinds of evidence into a replayable explanation. Someone reading the same notice and querying the same database can reach the same conclusion.

The full engine check crosses two counties, both sides of the save, both wordings (*received* or *approved*), and five award states (none, approval or denial for either applicant). It checks all **32 valid combinations and 96 claim results** against native SQL and the notice. Eight combinations are excluded because the target cannot legitimately receive an award before its only intake. The other applicant already has a receipt in every case. All runs use one historical date and synthetic records.

### Reproduce

#### Four held-out receiver lookups

On December 4, an external AI reviewer (Claude) supplied three fictional intake rows, three decision rows and four lookups. We clarified the scoring rule for absent evidence before running the checks. The [fixture and expected family wording](https://github.com/Amyvdev1/blackout-kiroween/blob/ad2651c/judge/machine-comparison/held-out.json) were published before execution. A lookup passes when its stored-record states and the explanation a family would read both match the prediction.

| Lookup | What the receiver holds | Original release 6104f81 | After repair |
| --- | --- | --- | --- |
| L1 | Matching draft, recorded approval | Pass | Pass |
| L2 | Matching draft, recorded denial | Pass | Pass |
| L3 | Same application, different draft, recorded approval | The explanation omitted which draft the approval could cover | Pass |
| L4 | Same application ID and draft in a different case | The missing-evidence instruction named the demo applicant | Pass |

All four row classifications were correct on the first run. Two explanations failed. The repaired decision text explains that the decision table identifies the application and carries no draft fingerprint. When a decision is missing, the verifier now names the application it actually queried. The pre-repair score was **2/4**. The same four cases now pass. The latter result measures the repair on known cases.

Run `node judge/machine-comparison/check-held-out.cjs` from the repository root. The script creates SQLite tables, reopens the saved image for each lookup, and prints the intake and decision text before checking it. This tests the rows and wording behind the verifier. It measures neither phone usability nor outcomes for actual applicants.

#### Original evidence comparison

Run `python judge/machine-comparison/compare.py --check` from the repository root with Node and Python. The command creates fresh SQLite files, checks their hashes against BLACKOUT, opens them read-only with Python's SQLite driver, and verifies this page. The receipt query matches case, application and draft fingerprint. The decision query matches case and application. The notice baseline is a manual transcription for two counties on one date.

To inspect the evidence, append `--artifacts LOCAL_DIRECTORY` with a new directory name. It retains six walkthrough databases, three public-verifier replay files, and the recorded verdicts. The `matrix/` directory holds eight additional databases and every engine result.

This is a machine-generated comparison with synthetic transactions. It measures neither reader speed nor human accuracy. “Unconfirmed” describes what the supplied evidence establishes.
