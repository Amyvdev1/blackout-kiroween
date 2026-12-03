# Already-Delivered Counterfactual — Acceptance Criteria

**Scenario:** What if the receiver already recorded the cancelled transfer before the outage?

The standard BLACKOUT fixture starts with an empty receiver snapshot
(`receiver-start.sqlite`).  This counterfactual asks: does the recovery engine
correctly reject every candidate when the receiver snapshot already contains a
receipt for the *cancelled* operation at the time the search begins?

Format note (2026-12-02): each requirement heading now holds only its ID, with its title on the next line, so that
`exhibit/check-spec-trace.cjs` can trace it. The IDs and the requirement wording are unchanged from the December 1
version. Tests: `tests/test_already_delivered.py`, whose assertions carry `[REQ-…]` tags.

---

## Requirements

### REQ-1
**Zero acceptable candidates.**
When the receiver snapshot contains a receipt whose ID matches a cancelled
operation in the contract, the engine must produce zero acceptable candidates
(`report["status"] == "no_acceptable_candidate"`).

### REQ-2
**Rejection reason is `cancelled_action_executed`.**
Every candidate evaluated with `policy == "run"` must carry the string
`"cancelled_action_executed"` in its `reasons` list.  The engine must
*identify* the specific problem, not silently discard the candidate.

### REQ-3
**Receipt count derived from persisted SQLite file.**
The scenario reports `receipt_count` by reading the `receipts` table from the
first candidate's `receiver.sqlite` on disk.  The count must equal 1
(the pre-seeded cancelled receipt).  Hard-coding the value is not acceptable.

### REQ-4
**Receiver snapshot hash refreshed honestly.**
The manifest entry for `receiver_snapshot` must carry the SHA-256 digest of the
*modified* (post-seed) file.  The engine's `_source()` function verifies this
digest before accepting the file; a stale hash causes an explicit rejection, not
a silent pass.

### REQ-5
**Original fixture files remain unmodified.**
The scenario must not alter any file that existed in the fixture root before it
ran.  It may add a new snapshot file and rewrite `manifest.json`, but every
pre-existing file (ledger snapshots, executor snapshots, the original receiver
snapshot, `reference/sealed.json`) must retain its original bytes.

### REQ-6
**Engine report persisted to disk.**
The engine writes `report.json` into the output directory.  The scenario's
in-memory result must be consistent with this persisted file
(`persisted["status"] == "no_acceptable_candidate"`).

### REQ-7
**Standard-library only.**
Both `scenarios/already_delivered.py` and `tests/test_already_delivered.py`
must import nothing outside the Python standard library and the local
`blackout` package.  No third-party packages are permitted.

### REQ-8
**Portable temporary directory.**
The scenario runs against a fresh `tempfile.TemporaryDirectory` by default and
accepts an optional `base_dir` for reproducible test isolation.  It must not
write outside the directory it was given.

### REQ-9
**Compact printed output.**
When run as a script (`python scenarios/already_delivered.py`), the scenario
prints exactly one line in the form:

```
cancelled_id=<ID>  receipt_count=<N>  acceptable=<M>  verdict=PASS
```

The `cancelled_id` and `receipt_count` values must be derived from the engine
run, not hard-coded.

The scenario may report PASS only when the persisted canceled receipt is present exactly once and every expected queue and worker-policy combination was evaluated and rejected for that specific canceled operation.

### REQ-10
**Core engine and fixture code unchanged.**
`scenarios/already_delivered.py` must not modify `blackout/engine.py`,
`blackout/fixture.py`, `blackout/db.py`, or any other file under `blackout/`.
The counterfactual is constructed entirely at the fixture-preparation layer.
