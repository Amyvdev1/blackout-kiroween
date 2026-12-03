# Property-based testing of the core invariants — Design

## Shape
One Node script, `exhibit/check-properties.cjs`, no dependency beyond the vendored sql.js already used by
`check-intake.cjs`. It drives the same public functions the page uses: `BlackoutVerify.assess()`, `replay()` and the
receiver's `submit()` and `inspect()`.

```
 seed ──► mulberry32 ──► generate(case) ──► check(case) ──► pass
                                              │ throws (an assert.* with a [PBT-…] tag)
                                              ▼
                                         shrink(case): reset one input at a time to its
                                         first supported value; keep a reset only if the
                                         property still fails; repeat until nothing changes
                                              ▼
                                         print property, seed, case number, original and
                                         shrunk input, first line of the failure; exit 1
```

## Generator
- `mulberry32(seed)` is a 32-bit seeded generator. Each property gets its own stream, `seed + 7919 * (index + 1)`,
  so adding cases to one property does not move another. The default seed is `20261203`. `--seed N` and `--cases N`
  override the seed and the case count (default 300). `--only <id>` runs one property.
- An input combination draws each of `asOf`, `packet`, `claimed`, `county`, `receiver`, `wording` uniformly from the
  engine's own option lists (`BlackoutVerify.OPTIONS`), so a new option is generated without a change here.
- The receiver state stands for the receipt and the interruption point together:
  `draft` is interrupted before `COMMIT`, `match` after `COMMIT`, `other` leaves another applicant's receipt, and
  `unavailable` gives no database (`buildReceiver` in `verify-case.js`).

## Properties
| ID | Case | Check |
|---|---|---|
| PBT-independence | two input combinations, A and B | `assess(A)` and `assess(A with B's receiver)` have equal deadline verdicts and equal exported deadline verdicts. `assess(A)` and `assess(A with B's day, packet, county, claim)` have equal intake verdicts and equal receipts. |
| PBT-retry | 1 to 20 operations: submit (interruption none, before or after commit) or replay of a saved record | After each operation the stored image holds at most one intake row, and a replay's fresh database holds at most one, including after its own resubmission. The receipt reference, once seen, equals every later one and equals the reference derived from the case and draft. |
| PBT-replay | one input combination and one field of the six | The field is edited in the exported record and the checksum is recomputed. `replay()` is not ok, its differences are exactly that field, and its recomputed verdicts equal the unedited record's verdicts. For the verdicts field the difference shows the fresh value beside the forged one. |
| PBT-approval | one input combination | The "received" and "approved" runs have equal deadline and intake verdicts. The approved run's approval status is `unconfirmed`. |

Every assertion is an `assert.*` call whose message starts with its requirement tag, for example
`"[PBT-retry] …"`, so `exhibit/check-spec-trace.cjs` counts it. `check-properties.cjs` is added to that script's list
of test files; no existing assertion or file is removed.

## Shrinking
A failing case is a plain object. For input cases the shrinker tries, one key at a time, replacing the value with the
first supported value for that key and keeps the replacement if the property still fails. For operation sequences it
tries deleting one operation at a time (never below one). It repeats until a full pass changes nothing, with a cap of
200 attempts. This finds a small input, not necessarily the smallest possible one.

## Proof that the properties can fail
`.kiro/evidence/pbt-fail-pass.md` records three bugs introduced one at a time into a disposable copy of `exhibit/`
(never in the branch): replay reuses the saved verdict, a retry inserts a second row, the intake verdict reads the
county. Each shows its failing output, seed and shrunk input, followed by the passing run on the branch.

## Wiring
`review/run_checks.py` runs `node exhibit/check-properties.cjs` with the other exhibit checks. The CI workflow runs it
as one step on both matrix entries (Ubuntu and Windows). It needs no browser.
