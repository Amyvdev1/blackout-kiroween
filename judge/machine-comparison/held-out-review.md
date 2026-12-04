# Four held-out receiver lookups

On December 4, an external AI reviewer (Claude) supplied three fictional intake rows, three decision rows and four lookups. We clarified the scoring rule for absent evidence before running the checks. The [fixture and expected family wording](https://github.com/Amyvdev1/blackout-kiroween/blob/ad2651c/judge/machine-comparison/held-out.json) were published before execution. A lookup passes when its stored-record states and the explanation a family would read both match the prediction.

| Lookup | What the receiver holds | Original release 6104f81 | After repair |
| --- | --- | --- | --- |
| L1 | Matching draft, recorded approval | Pass | Pass |
| L2 | Matching draft, recorded denial | Pass | Pass |
| L3 | Same application, different draft, recorded approval | The explanation omitted which draft the approval could cover | Pass |
| L4 | Same application ID and draft in a different case | The missing-evidence instruction named the demo applicant | Pass |

All four row classifications were correct on the first run. Two explanations failed. The repaired decision text explains that the decision table identifies the application and carries no draft fingerprint. When a decision is missing, the verifier now names the application it actually queried. The pre-repair score was **2/4**. The same four cases now pass. The latter result measures the repair on known cases.

Run `node judge/machine-comparison/check-held-out.cjs` from the repository root. The script creates SQLite tables, reopens the saved image for each lookup, and prints the intake and decision text before checking it. This tests the rows and wording behind the verifier. It measures neither phone usability nor outcomes for actual applicants.
