# BLACKOUT — The False Recovery Challenge

Project lead: **Amy Villa**. Built with the **Kiro IDE**. [Kiro contributions and evidence](#how-kiro-contributed).

**Try the judge challenge.** Open the [homepage](exhibit/index.html), select **Run the three recoveries**, and inspect the original payment receipts. Then select **Start with the canceled payment already delivered**. The same three plans now start with a different receiver record. Expand **How Kiro tested this decision** for the specification and regression, or send the run to the evidence desk to check the sample answer. Each browser run uses isolated SQLite databases and synthetic transfers.

Start with [Real cases](exhibit/cases.html) to choose a documented decision, read the original source, and open the corresponding BLACKOUT exercise. The historical events and published policies provide context. The recovery runs use synthetic data.

Open [Verify an AI answer](exhibit/answers.html) to compare a pasted answer with source passages, review conflicting numbers, check arithmetic, and export the evidence for each finding. Worked examples use Smithsonian and NASA sources. Free-text conclusions that require interpretation stay open for human review. The optional Wikipedia lookup sends only the topic entered in the search field. Run `node exhibit/check-answer-claims.cjs` to reproduce the deterministic checks.

Start at the [incident desk](https://amyvdev1.github.io/blackout-kiroween/exhibit/incident.html). An outage leaves three units in a restored dispatch queue. As the operator, reopen order lookup, inspect the payment and warehouse records, and decide how many units can ship. A second operator can open the replay link and independently recreate the run in a fresh browser database.

On December 1, 2026, we used the Kiro IDE to build recovery exercises on an existing Python/SQLite prototype. Kiro wrote the already-delivered scenario and its requirements, the original lost-acknowledgement drill, regression tests for both scenarios, and a local rehearsal server. The recovery engine, original browser exhibit and SQL comparison predate October 30. [Build history and source evidence](#how-kiro-contributed)

Two transfers appear in a restored ledger. One was canceled and the other was authorized. Before reopening the worker, predict which transfers will actually reach the receiver.

In the [server recovery lab](https://amyvdev1.github.io/blackout-kiroween/exhibit/server.html), restore a synthetic application backup and inspect its version, recovery point and payment record. One healthy database has the right transfer ID and amount but the wrong payee. An acceptance is valid for the verified run and snapshot. After accepting a good restore, investigate a lost confirmation and inspect the receipt before retrying.

To reproduce the service interruption with actual localhost HTTP processes, run `python -m scenarios.server_restore --backup current` from the repository root. Try `wrong-payee` or `older` to see the non-passing cases. The browser exercise uses local SQLite images. The CLI stops and restarts its own disposable service.

The [HTTP recovery evidence](exhibit/server-http-evidence.json) contains all three restores. An [independent SQL preflight](comparison/server_preflight.sql) checks the same backups against the original contract. Run `python comparison/check_server_preflight.py` to compare decisions and observed rows.

Run a [fresh SQLite rehearsal](https://amyvdev1.github.io/blackout-kiroween/#live) in your browser. Enter a synthetic transfer ID and amount, choose a queue, and inspect which receipts the worker wrote. For an accepted plan the browser reopens the serialized database and retries a new transfer. Each run starts from a new database. To see why the initial receipt matters, repeat with the canceled transfer already delivered.

Select **Run all three plans** to compare isolated runs with the same starting conditions and download their receipts as JSON. The [guided challenge](https://amyvdev1.github.io/blackout-kiroween/), [blind prediction](https://amyvdev1.github.io/blackout-kiroween/#predict), and [recorded plan comparison](https://amyvdev1.github.io/blackout-kiroween/#compare) replay a Python run. [Download the recorded evidence](exhibit/evidence.json) · [Watch the demo](presentation/BLACKOUT-demo.mp4) · [English captions](presentation/BLACKOUT-demo.srt)

To run the full 16-candidate search and restart the actual Python worker process, [open the Python lab in Colab](https://colab.research.google.com/github/Amyvdev1/blackout-kiroween/blob/main/recovery_lab.ipynb). Run the cells in order, change the drill label, and inspect the receipt. The [notebook](recovery_lab.ipynb) also runs locally.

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

In the worker crash drill, the receiver has recorded the payment while the executor still lists it as pending. BLACKOUT terminates the worker at that boundary and retries the queued payment in a new process. Inspect the [three observations](exhibit/crash-evidence.json) or run the last command to produce fresh ones. The browser’s fresh rehearsal tests closing and reopening SQLite separately.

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

A separate read-only SQL implementation classified the same four candidate cases and one missing-backup inventory case correctly. BLACKOUT also runs the worker and retries an operation across a process restart. Findings apply to this synthetic fixture and its documented behaviors. [Comparison and results](comparison/README.md) · [Engine contract](CONTRACT.md)

The [browser-engine sweep](exhibit/sweep-results.json) exercises 5,000 distinct synthetic inputs across the three plans, with and without a pre-existing canceled receipt. It checks exact payment IDs and amounts, verdicts, and retry counts against independently specified expectations. Reproduce a single input with `node exhibit/check-live-sweep.cjs --case 42`.

## How Kiro contributed

| December 1 Kiro work | What it demonstrates |
| --- | --- |
| Already-delivered scenario, requirements and initial regression tests | A canceled transfer already has a receiver receipt. All four plans must stay offline. The released regression test also requires the specific cancellation finding. [Requirements](.kiro/specs/already-delivered/requirements.md) · [Scenario and tests in the first public release](https://github.com/Amyvdev1/blackout-kiroween/commit/b117bee) |
| Original lost-acknowledgement drill and regression tests | Kiro stopped a worker between receipt commit and queue acknowledgement. The released drill was subsequently adapted to exercise the shared delivery code under a SQLite lock and check the persisted payment and queue. [Released drill and tests](https://github.com/Amyvdev1/blackout-kiroween/commit/d500e80) |
| Local live rehearsal server | In the Kiro workspace, `blackout/server.py` runs a fresh recovery and lets the operator rehearse a restart on the selected instance. The public browser rehearsal runs SQLite in the browser. The separate [HTTP server restore drill](scenarios/server_restore.py) is a later addition. |

The engine uses separate local databases for the ledger, executor and receiver. All identities and transfers are synthetic. [MIT license](LICENSE)

The repository includes a [Kiro hook](.kiro/hooks/check-exhibit.json) configured to reproduce the exhibit after a spec task. The recovery CLI’s `kiro_evidence` field describes the scope of its automated run. The CLI checks recovery behavior. Kiro authorship is documented above.
