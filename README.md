# BLACKOUT — The False Recovery Challenge

Two transfers appear in a restored ledger. One was canceled and the other was authorized. Before reopening the worker, predict which transfers will actually reach the receiver.

Open the [interactive challenge](https://amyvdev1.github.io/blackout-kiroween/), try the [blind prediction](https://amyvdev1.github.io/blackout-kiroween/#predict), or [compare two recovery plans](https://amyvdev1.github.io/blackout-kiroween/#compare). The static exhibit runs locally in a browser and replays evidence from a real Python and SQLite run. [Download the evidence](exhibit/evidence.json) · [Watch or download the demo](presentation/BLACKOUT-demo.mp4) · [English captions](presentation/BLACKOUT-demo.srt)

To execute a fresh recovery from your browser, [open the Python lab in Colab](https://colab.research.google.com/github/Amyvdev1/blackout-kiroween/blob/main/recovery_lab.ipynb). Run the cells in order, change the drill label, and inspect the receipt. The second exercise shows what happens when the canceled transfer arrived before the outage. The [notebook](recovery_lab.ipynb) also runs locally.

## Reproduce a recovery

Python 3.12 or later includes every required runtime dependency. From the repository root, run:

```sh
python -m blackout demo
python scenarios/seeded_drill.py midnight
python scenarios/already_delivered.py
```

The first command runs all 16 synthetic recovery candidates and prints a JSON report. In the standard fixture, nine are rejected, six are incomplete and one passes. The selected recovery executes the authorized operation, preserves the cancellation and leaves one receiver receipt for a new operation retried after a service restart.

The seeded drill derives new operation IDs, amount and payee from a label of your choosing. The already-delivered scenario starts with a receipt for the canceled transfer and verifies why all four recovery plans must stay offline.

## Inspect your own run

```sh
python -m blackout fixture drill-input
python -m blackout search drill-input/manifest.json drill-run
python -m blackout compare drill-run/report.json candidate-0001 candidate-0003
python -m blackout brief drill-run/report.json candidate-0003 --output recovery-brief.json
```

Use fresh directory names for each run. The comparison reads each candidate’s saved decision and independently checks its current receiver table. The brief exports that evidence as JSON.

## Checks and scope

The [public verification runs](https://github.com/Amyvdev1/blackout-kiroween/actions/workflows/verify.yml) test Windows and Linux and regenerate the exhibit against the published evidence.

```sh
python -m unittest discover -s tests -v
python exhibit/build.py --check
python comparison/run_comparison.py
```

A separate read-only SQL implementation classified the same four candidate cases and one missing-backup inventory case correctly. BLACKOUT also runs the worker and retries an operation across a process restart. Findings apply to this synthetic fixture and its documented behaviors. [Comparison and results](comparison/README.md) · [Engine contract](CONTRACT.md)

## How Kiro contributed

Kiro developed the [already-delivered requirements](.kiro/specs/already-delivered/requirements.md), the [original scenario](scenarios/already_delivered.py), and its initial [regression tests](tests/test_already_delivered.py). A subsequent Codex change tightened the verdict so an unrelated rejection cannot pass the exercise. The repository also includes a [PostTaskExecution hook](.kiro/hooks/check-exhibit.json) configured to run `python exhibit/build.py --check` after a Kiro spec task finishes. The same command can be run manually.

The engine uses separate local databases for the ledger, executor and receiver. All identities and transfers are synthetic. [MIT license](LICENSE)
