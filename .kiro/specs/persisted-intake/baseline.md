# Baseline — recorded before implementation

Revision: branch `kiro/persisted-intake-dec02` at `d1ec2d7`, clean working tree.
Environment: Windows, Node v24.19.0, CPython 3.14.3 (SQLite 3.50.4), Edge via Playwright 1.65.2.

## What `exhibit/verify.html` proved at d1ec2d7

Command (original script, unmodified, run against this checkout):

    node judge/check-answer-preview.cjs <file URL of exhibit/verify.html>

Result: `24 combinations passed across the two supported claims. Receiver evidence is simulated.`

What that establishes: the deadline text and the intake label follow the dropdown
values correctly across 2 dates × 2 packets × 2 claims × 3 receipt choices.

What it does **not** establish:
- `exhibit/verify.js` line 17 holds `samples = {draft:null, match:{id:"SIM-R44",application:"DEMO-017"}, other:{...}}`
  and line 31 reads `samples[field("receipt").value]`. The "receipt" is a JavaScript
  object selected by a control. No SQLite database exists on the page.
- Nothing is committed, serialized, closed, reopened or queried. "Matching receipt
  after timeout" is a label, not a persisted row.
- The "Replay" button flips the dropdown. There is no retry, no duplicate guard, no
  fresh-storage replay, no checksum.
- No March 12 date, no county coverage, no approval wording, no decision evidence.

## First-day experiment

Question: with the same application ID, draft and visible timeout, does interrupting
the receiver immediately before versus after the SQLite `COMMIT` change what a fresh
read of the reopened database finds?

Command: `node exhibit/experiment-intake-boundary.cjs`
(writer: the bundled `vendor/sql-asm.js` SQLite; independent reader:
`exhibit/independent_intake_reader.py`, CPython `sqlite3` 3.50.4 opening the saved file read-only.)

Case `CASE-NC-HELENE-BUNCOMBE-0310`, application `DEMO-017`,
draft sha256 `1cf3ee4a383716f2ddb81d1697ca4d6bae6f5c1e826ab9c36e2f166de15f4e05`.

| Interruption | Applicant sees | Row visible inside open txn | After close/reopen (sql.js) | Independent python read | integrity_check |
|---|---|---|---|---|---|
| before COMMIT | "Draft saved" + same timeout | 1 | total 0, matching `[]` | total 0, matching `[]` | ok |
| after COMMIT, ack lost | "Draft saved" + same timeout | 1 | total 1, matching `[DEMO-017 row]` | total 1, matching `[DEMO-017 row]` | ok |

Serialized image sha256: before `eb359332…c3d`, after `0eb40d64…3fd` (genuinely different files).
Outcome: **EXPERIMENT PASS**, 8 of 8 checks.

### One real failing assertion, fixed
The first run reported `FAIL after COMMIT: exactly the expected row (independent python reader)`.
The database was correct. The harness compared `JSON.stringify` strings and the Python
reader emits keys in sorted order. Fixed by comparing by value, with every field still checked:

    -    "...(independent python reader)": JSON.stringify(after.independentPython.matching_rows) === JSON.stringify([expected]) && ...
    +    "...(independent python reader)": same(after.independentPython.matching_rows, [expected]) && ...
    +  const same = (a, b) => { try { assert.deepStrictEqual(a, b); return true; } catch { return false; } };

Rerun: all 8 checks pass.

## Limits of the experiment (do not over-claim)
- "Interrupted before COMMIT" is SQLite's rule for an uncommitted transaction: it is
  rolled back when the connection closes or the database is recovered. It is **not**
  a power-loss test and not an OS-level process kill. The Python recovery prototype's
  `scenarios/lost_ack.py` covers a real process kill for a different receiver; it was
  not re-run for this work.
- The receiver is an in-browser SQLite image. It says nothing about any real agency system.
