# Property-based testing of the core invariants — Requirements

Scope: the engines behind the **Verify an AI answer** exercise (`exhibit/verify-case.js`, `verify-deadline.js`,
`verify-receiver.js`). Historical case, fictional applicant, browser-local SQLite, tested in Node. Nothing here
supports a claim about a real application, agency system or award.

Why this spec exists: the persisted-intake spec (`.kiro/specs/persisted-intake/`) states its invariants as examples
and fixed matrices. A fixed matrix checks the combinations someone thought of. These four requirements state the same
invariants as properties that must hold **for any** supported input, and a seeded generator looks for a
counterexample.

Format: EARS (`WHEN … THE SYSTEM SHALL …`, `FOR ANY … THE SYSTEM SHALL …`). Each `### PBT-…` heading is a
requirement ID. `exhibit/check-spec-trace.cjs` fails unless every ID is carried by at least one tagged assertion
(`"[PBT-…] …"`) in `exhibit/check-properties.cjs`.

Terms. An **input combination** is one value for each supported input: day (`asOf`), packet, county, claimed date,
receiver state, wording. The **receiver state** (`draft`, `match`, `other`, `unavailable`) fixes both the receipt on
file and the point at which the submission was interrupted (before or after `COMMIT`), so changing the receiver state
changes the receipt or interruption inputs. The **notice inputs** are day, packet, county and claimed date.
The **deadline verdict** is `assess().deadline`. The **intake verdict** is `assess().intake`.

## Independence

### PBT-independence
FOR ANY generated input combination, WHEN only the receiver state (receipt or interruption point) changes, THE SYSTEM
SHALL NOT change the deadline verdict, and WHEN only the notice inputs (day, packet, county, claimed date) change, THE
SYSTEM SHALL NOT change the intake verdict or the receipt.

## Retry

### PBT-retry
FOR ANY sequence of 1 to 20 operations, each a submission of the same application (with no interruption, an
interruption before `COMMIT` or an interruption after `COMMIT`) or a replay of a saved record, THE SYSTEM SHALL hold
at most one intake row for that application after every operation, and the receipt reference of that row SHALL never
change once it exists.

## Replay

### PBT-replay
FOR ANY saved record and ANY single changed field among `snapshot`, `packet_sha256`, `receipt`, `observed`,
`verdicts` and `correction`, even when the checksum is recomputed to match the edit, THE SYSTEM SHALL report a
replay mismatch that names exactly that field, and SHALL return the freshly recomputed verdict rather than the saved
one.

## Approval

### PBT-approval
FOR ANY input combination, WHEN only the wording changes from "received" to "approved", THE SYSTEM SHALL leave the
deadline verdict and the intake verdict unchanged, and SHALL report approval as **unconfirmed** because the receiver
holds no decision row.

## Reproducibility (a rule for the checker, not a traced requirement)
Every case comes from a seeded pseudo-random generator. The checker runs 300 cases per property by default, accepts
`--seed N` and `--cases N`, and on a failure prints the seed, the case number and the smallest failing input found by
resetting one input at a time to its first supported value (see `design.md`).

## Out of scope
Inputs outside the closed option lists (refused by `validate()` and covered by `check-intake.cjs`), browser
rendering, and any network call.
