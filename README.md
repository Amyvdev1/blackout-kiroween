# BLACKOUT

BLACKOUT is a recovery drill for the person who has to decide whether it's safe to act after a timeout.

**A timeout doesn't tell you what happened. BLACKOUT shows what the system actually saved before you retry, restart, or trust an AI's answer.**

[**Try it in 2 minutes**](https://amyvdev1.github.io/blackout-kiroween/)

- **Deadline.** On March 6, 2025, North Carolina said March 8. On March 7 the state extended the deadline to April 7. Of the two counties in this exercise, the notice lists Buncombe. Wake’s household deadline stays unconfirmed.
- **Intake.** A fictional family sees the same timeout in two runs. Interrupt before the save and the receiver has zero matching rows. Interrupt after it and one receipt survives.
- **Award.** Change “received” to “approved.” The receipt still proves the application arrived. An award requires a decision on that application.

After your first decision, choose **Compare two runs**. Switch the county, the receiver state, or one word to see which finding changes. Download either run to replay it, or **Save a note for the family** to take away the correction, the notice and the records still needed.

Choose **Can the same timeout mean something else?** to have BLACKOUT search for a second receiver database that would reverse the intake finding. It keeps the applicant's screen, wording, date and county fixed. Both saved evidence files can be checked independently.

## Reproduce the headline (about one minute, no installs)

From the repository root, with only Node and Python:

```
node exhibit/experiment-intake-boundary.cjs   # same timeout in both runs: 0 rows before commit, 1 after, read back by a second SQLite
node exhibit/check-intake.cjs                 # 20 tests: retry stays at 1 row; deadline, intake, approval, replay and stale results stay independent
node exhibit/check-spec-trace.cjs             # every one of the 34 requirement IDs is carried by a tagged assertion
python judge/sql_baseline.py                  # what plain SQL establishes, and what it cannot
```

The claims behind these commands are in [the requirements](.kiro/specs/persisted-intake/requirements.md), and [the requirement-to-test map](.kiro/evidence/pi-id-map.md) shows which assertions carry each one. `python review/check_readme_reproduce.py` runs this block and checks each result.

## The same question when a payment system times out

**Ghost transactions. The screen said timeout. The receipt was already there.** An old queue can also pay a transfer the customer canceled. Make a prediction, reveal which payments arrived, and decide whether to reopen. [Try the payment lab](https://amyvdev1.github.io/blackout-kiroween/exhibit/index.html#predict)

## Additional exercises for reviewers

- [Compare BLACKOUT with the state notice and read-only SQL](judge/machine-comparison/README.md). Move the timeout from before the save to after it. Give the other applicant an approval. Then give it to the right applicant. Six walkthroughs show which finding changes, and the executable comparison checks 96 claim results across all 32 valid combinations in this two-county exercise.
- [Blind comparison and blank reviewer packets](judge/blind-comparison/README.md). Eight cases test which household deadlines, intake receipts and awards each method can establish. Independent reader returns are pending.
- [Backlog restart rehearsal](exhibit/backlog.html). Load four simulated orders or supply anonymized order and receipt rows. Compare replaying the queue, freezing shipments and releasing the verified remainder. To run locally, serve the repository with `python -m http.server 8000 --bind 127.0.0.1` and open `http://127.0.0.1:8000/exhibit/backlog.html`.
- [Eight controlled runs](judge/controlled-checks/eight-cases.json) hold the timeout fixed while varying county, commit timing and AI wording. [Approval regression](judge/controlled-checks/approval-fail-pass.json) shows what happens when the verifier accepts an intake receipt as an award. Reproduce with `node judge/controlled-checks/eight-cases.cjs` and `python judge/controlled-checks/verify-approval-property.py`.

## How Kiro built this

**Try the trace from the film.** Open the [interactive recording](judge/trace-replay/index.html) from a local copy of this branch. Remove the assertion for the aid program, inspect the failure, then restore it. The release reference in the film identifies the revision used for recording. The page includes the actual command output and instructions for reproducing it.

Kiro’s spec ties each claim to the record that could prove it. The browser receiver saves a local SQLite image, closes it, and reads the reopened database. The steering documents spell out how to handle missing evidence. The steering comparison used explicitly attached files. [Requirements](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/specs/persisted-intake/requirements.md) · [Receiver](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/verify-receiver.js) · [Steering](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/steering/product.md) · [Steering experiment](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/steering-check.md)

Removing the assertion for `R-program` left the engine suite green but made the requirement trace fail. Restoring it covered all 14 IDs in the original intake spec. The current trace covers 34 requirements across four specs, including four property-based testing requirements. The save hook’s command ran manually. Automatic firing in the release workspace still awaits a capture. Kiro documented why six March 6 test cases changed. [The March 6 correction](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/kiro-story.md) · [Trace check](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/check-spec-trace.cjs) · [Failure and restoration](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/spec-trace-demo.md) · [Hook configuration](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/hooks/verify-intake-evidence-and-plan-explanations.json) · [Hook observation](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/hook-auto-run.md) · [Build account](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/README.md)

Run `python judge/check_kiro_writes.py` to match three shipped files to the byte fingerprints of successful Kiro writes. The files cover the product steering, the invariant design and the executable property checker. The [write receipts](.kiro/evidence/sessions/content-receipts.json) include timestamps and hashes. The private verification command reconstructs them from the native log store on this machine.

## What changed after outside feedback

After saving your first answer, you can [leave a reviewer note on GitHub](https://github.com/Amyvdev1/blackout-kiroween/issues/4). Comments are public. The [feedback log](judge/feedback-log.md) records which changes followed earlier reviews.

Three outside reviewers gave feedback. Two asked for more context for beginners. One wanted to decide before seeing the outcome. The first two tried the earlier public site without a walkthrough. The third read the repository and landing page source. Whether they ran the exercise is unknown.

| What the testers found | What changed and how to check it |
| --- | --- |
| An AI product engineer understood the payment case and wanted a clear start and a chance to decide before seeing the answer. | The home page opens on the family’s case. The payment link above opens in blind prediction mode. The checks cover the first action and the reveal order (`FV-4` and `FV-5`). [Entry check](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/check-judge-path.cjs) · [Prediction check](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/check-judge-prediction.cjs) |
| A professional outside systems engineering wanted each section to explain the situation, the decision, and the evidence to inspect. | Each section now names the visitor’s role, the incident, the decision, the record to inspect and the skill to take away (`FV-6`). [Section check](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/check-judge-path.cjs) |
| The same tester wanted each rejected plan to name the inconsistent records, explain the failure, and say what to check before restarting. | `FV-1` calls for those three details under the rejected plan. The lab now generates the explanation from the engine reason and the records it read. The independent re-test is pending. [Acceptance case and receipt](https://github.com/Amyvdev1/blackout-kiroween/blob/main/judge/fv-1-check.md) |
| A third reviewer found the scenario understandable and recognized the difference between an AI’s claim and the system record. They wanted beginners to know their role, what to investigate and what they would learn. | We added a role and a concrete learning outcome to each opening. [Phone layout check](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/check-judge-path.cjs) |

## Expert review

The feedback covers two visits to the earlier public site and one review of repository and landing page source. A specialist review of the recovery guarantees and a timed navigator trial are still pending. The expert-review index is reserved at `.kiro/reviews/README.md`. For now, inspect what a direct SQL query can establish and what the synthetic exercise leaves open. [Independent SQL comparison](https://github.com/Amyvdev1/blackout-kiroween/blob/main/judge/sql-baseline.md) · [Engine contract](https://github.com/Amyvdev1/blackout-kiroween/blob/main/CONTRACT.md)

## Development history

On December 1, 2026, we used the Kiro IDE to build recovery exercises on an existing Python/SQLite prototype. Kiro wrote the already-delivered scenario and its requirements, the original lost-acknowledgement drill, regression tests for both scenarios, and a local rehearsal server. The recovery engine, original browser exhibit and SQL comparison predate October 30. [Build history and source evidence](https://github.com/Amyvdev1/blackout-kiroween/blob/main/README.md#how-kiro-contributed)

## The engine behind it

- The [server lab](https://amyvdev1.github.io/blackout-kiroween/exhibit/server.html) tests the backup, recovery point and payee. The [incident desk](https://amyvdev1.github.io/blackout-kiroween/exhibit/incident.html) lets the next operator replay a shipping decision.
- The [evidence desk](https://amyvdev1.github.io/blackout-kiroween/exhibit/answers.html) checks supplied passages, conflicting numbers and arithmetic. The [case library](https://amyvdev1.github.io/blackout-kiroween/exhibit/cases.html) links the exercises to historical sources.
- The [blind navigator trial](https://amyvdev1.github.io/blackout-kiroween/judge/navigator-trial.html) saves a participant’s first answer locally with consent. The [notebook](https://github.com/Amyvdev1/blackout-kiroween/blob/main/recovery_lab.ipynb) runs the 16-candidate recovery search.

To run the exhibit locally, run `python -m http.server 8824 --bind 127.0.0.1` from the repository root and open the local server in your browser.

## Reproduce a recovery

Python 3.12 or later includes every required runtime dependency. From the repository root, run:

```sh
python -m blackout demo
python scenarios/seeded_drill.py midnight
python scenarios/already_delivered.py
python -m scenarios.lost_ack
```

The first command runs all 16 synthetic recovery candidates and prints a JSON report. In the standard fixture, nine are rejected, six are incomplete and one passes. The selected recovery executes the authorized operation, preserves the cancellation and leaves one receiver receipt for a new operation retried after a service restart.

The seeded drill derives new operation IDs, amount and payee from a label of your choosing. The already-delivered scenario starts with a receipt for the canceled transfer and verifies why all four recovery plans must stay offline.

In the worker crash drill, the receiver has recorded the payment while the executor still lists it as pending. BLACKOUT terminates the worker at that boundary and retries the queued payment in a new process. Inspect the [three observations](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/crash-evidence.json) or run the last command to produce fresh ones. The browser’s fresh rehearsal tests closing and reopening SQLite separately.

## Inspect your own run

For a shift change, run all three plans in the browser and choose **Download shift handoff (Markdown)**. The note identifies which plan can reopen for that case, the payment receipts from each plan, and any separate retry probe. Changing the inputs requires a fresh run before exporting.

```sh
python -m blackout fixture drill-input
python -m blackout search drill-input/manifest.json drill-run
python -m blackout compare drill-run/report.json candidate-0001 candidate-0003
python -m blackout brief drill-run/report.json candidate-0003 --output recovery-brief.json
```

Use fresh directory names for each run. The comparison reads each candidate’s saved decision and independently checks its current receiver table. The brief exports that evidence as JSON.

## Checks and scope

The incident desk is a synthetic cross-service exercise. It keeps lookup, payment verification and shipping decisions separate. Its four cases cover a partial shipment, cancellation of the remaining unit, an unavailable warehouse record and a mismatched payee. All exercises run locally. To reproduce the incident handoff checks, run `node exhibit/check-incident-replay.cjs`.

The [public verification runs](https://github.com/Amyvdev1/blackout-kiroween/actions/workflows/verify.yml) test Windows and Linux and regenerate the exhibit against the published evidence.

```sh
python -m unittest discover -s tests -v
python exhibit/build.py --check
python comparison/run_comparison.py
node exhibit/check-live-sweep.cjs
```

A separate read-only SQL implementation classified the same four candidate cases and one missing-backup inventory case correctly. BLACKOUT also runs the worker and retries an operation across a process restart. Findings apply to this synthetic fixture and its documented behaviors. [Comparison and results](https://github.com/Amyvdev1/blackout-kiroween/blob/main/comparison/README.md) · [Engine contract](https://github.com/Amyvdev1/blackout-kiroween/blob/main/CONTRACT.md)

The [browser-engine sweep](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/sweep-results.json) exercises 5,000 distinct synthetic inputs across the three plans, with and without a pre-existing canceled receipt. It checks exact payment IDs and amounts, verdicts, and retry counts against independently specified expectations. Reproduce a single input with `node exhibit/check-live-sweep.cjs --case 42`.

## How Kiro contributed

| December 1 Kiro work | What it demonstrates |
| --- | --- |
| Already-delivered scenario, requirements and initial regression tests | A canceled transfer already has a receiver receipt. All four plans must stay offline. The released regression test also requires the specific cancellation finding. [Requirements](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/specs/already-delivered/requirements.md) · [Scenario and tests in the first public release](https://github.com/Amyvdev1/blackout-kiroween/commit/b117bee) |
| Original lost-acknowledgement drill and regression tests | Kiro stopped a worker between receipt commit and queue acknowledgement. The released drill was subsequently adapted to exercise the shared delivery code under a SQLite lock and check the persisted payment and queue. [Released drill and tests](https://github.com/Amyvdev1/blackout-kiroween/commit/d500e80) |
| Local live rehearsal server | In the Kiro workspace, `blackout/server.py` runs a fresh recovery and lets the operator rehearse a restart on the selected instance. The public browser rehearsal runs SQLite in the browser. The separate [HTTP server restore drill](https://github.com/Amyvdev1/blackout-kiroween/blob/main/scenarios/server_restore.py) is a later addition. |

The engine uses separate local databases for the ledger, executor and receiver. All identities and transfers are synthetic. [MIT license](https://github.com/Amyvdev1/blackout-kiroween/blob/main/LICENSE)

The repository includes two Kiro hooks: [one that reproduces the exhibit after a spec task](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/hooks/check-exhibit.json) and [one that runs the spec-trace and intake checks when a spec or check file is saved](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/hooks/verify-intake-evidence-and-plan-explanations.json). No automatic run of either was captured; their commands ran manually ([hook observation](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/hook-auto-run.md)). The recovery CLI’s `kiro_evidence` field describes the scope of its automated run. The CLI checks recovery behavior. Kiro authorship is documented above.
