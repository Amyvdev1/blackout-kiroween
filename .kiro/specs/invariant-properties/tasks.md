# Property-based testing of the core invariants — Tasks

`[x]` means the named check was run and passed. Status was updated after the checks ran: 
ode exhibit/check-properties.cjs (4 properties pass), 
ode exhibit/check-spec-trace.cjs (34 IDs in 4 specs) and python review/run_checks.py (36 commands pass, 2026-12-03).
Check: `node exhibit/check-properties.cjs`. Trace: `node exhibit/check-spec-trace.cjs`.

## Properties
- [x] 1. Seeded generator (`mulberry32`), option sampling from `BlackoutVerify.OPTIONS`, `--seed`, `--cases`, `--only`
  — `exhibit/check-properties.cjs`
- [x] 2. PBT-independence: receiver changes leave the deadline verdict alone; notice changes leave intake and receipt alone
- [x] 3. PBT-retry: 1 to 20 submissions and replays leave at most one row with a stable receipt reference
- [x] 4. PBT-replay: any single edited field, checksum refitted, is reported by name with the fresh verdict
- [x] 5. PBT-approval: "received" to "approved" changes neither deadline nor intake, and approval is unconfirmed
- [x] 6. Shrinking: reset one input (or delete one operation) at a time; print seed, case number and shrunk input

## Proof and wiring
- [x] 7. Add `exhibit/check-properties.cjs` to the test files scanned by `exhibit/check-spec-trace.cjs`
- [x] 8. Disposable-copy bug runs: replay reuses the saved verdict, retry inserts a second row, intake reads the
  county — `.kiro/evidence/pbt-fail-pass.md`
- [x] 9. Add the check to `review/run_checks.py` and to the CI workflow
