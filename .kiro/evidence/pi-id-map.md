# Map: original PI-* requirements to the persisted-intake spec and tests

Point-in-time record, 2026-12-02. The wording in the second column is the original wording from
`KIRO-FINAL-ORDER.md`, as supplied by Amy. The spec uses R-prefixed IDs (`review/STATUS.md` records the difference).

Terms. **Tagged**: an assertion carries `[R-…]`, which is what `exhibit/check-spec-trace.cjs` counts.
**Tested, untagged**: the assertion exists and runs, but the trace does not count it, so removing it would not fail the
trace. **Uncovered**: no assertion checks the part. Line numbers: `E` = `exhibit/check-intake.cjs`,
`U` = `exhibit/check-verify-ui.cjs`. Each row was checked against those files.

## PI-commit → R-commit
> Interrupting before the receiver commit leaves 0 matching rows. Interrupting after the commit leaves exactly 1 row.
> The applicant sees the same timeout in both cases.

- Tagged: E40 (same timeout both cases), E44 (0 rows before COMMIT), E45 (1 row after).
- Tested, untagged: E49 to E53 (an independent CPython read agrees), U69 to U77.
- Uncovered: none.

## PI-retry → R-retry
> A retry or replay never creates a second intake row.

- Tagged: E129 (retry leaves 1 row).
- Tested, untagged: E127 and E137 (`created` is false), E141 (retry record 1 row before, 1 after), U79.
- **Gap:** replay. No assertion states that a replay adds no row. A clean replay (E412) matches the saved
  `observed.total_rows` of 1 (E432 shows that field is compared), so it is covered only indirectly and untagged.

## PI-match → R-match
> A local draft, an unavailable receiver or another application's receipt leaves intake unconfirmed.

- Tagged: E94 (another application's receipt), E108 (unavailable receiver).
- Tested, untagged: local draft only, E57 and U69 ("Submission unconfirmed" with 0 rows). Also E104 to E105
  (changed draft), E116 (unreadable images), U85 to U96.
- Uncovered: none. The local-draft part has no tag.

## PI-approval → R-approval
> Changing "received" to "approved" keeps the receipt and the deadline. The missing award decision is named.

- Tagged: E150 (deadline unchanged), E154 (approval unconfirmed).
- Tested, untagged: E152 (receipt unchanged), E155 and U112 (the missing decision on DEMO-017 is named), U107 to U109.
- Uncovered: none. Naming the decision and keeping the receipt have no tag.

## PI-program → R-program
> On March 12, the March 11 Public Assistance notice cannot establish the household Individual Assistance deadline,
> even though both say April 7.

- Tagged: E187 (March 12, Public Assistance notice only: status "none").
- Tested, untagged: E188 to E192, U123 to U128.
- **Gap:** "both say April 7" is not asserted. Both notices carry `deadline: 2025-04-07` in `exhibit/verify-deadline.js`,
  and the test claims April 7, but no assertion reads the Public Assistance notice's date.

## PI-county → R-county
> On March 10, the March 7 extension supports April 7 for Buncombe. Wake stays unconfirmed.

- Tagged: E275 (Buncombe supported), E280 (Wake unconfirmed). Both loops cover March 10 and March 12.
- Tested, untagged: E276 to E283 (coverage `listed` and `unlisted`, April 7 shown for Wake), U136 onward.
- Uncovered: none.

## PI-independence → R-independence
> Changing a receipt never changes a deadline. Changing a notice never changes a receipt.

- Tagged: E368 (receiver and wording options never change a deadline), E381 and E382 (notice, day, claim or county
  never change intake or the receipt).
- Tested, untagged: E383 to E384, U80.
- Uncovered: none.

## PI-replay → R-replay
> An altered receipt reference or snapshot fingerprint shows a visible mismatch. The old verdict is never reused.

- Tagged: E422 (altered receipt reference, checksum refitted), U250 (altered packet fingerprint, visible message).
- Tested, untagged: E418 to E421, E427 (packet_sha256), E428 (snapshot version), E429 (edited verdict), E435 to E436,
  U247 (receipt mismatch message), E354 to E356 (forged supported verdict).
- **Gap:** E428, the snapshot version, is not tagged and has no UI assertion.
- **Gap:** no assertion shows the saved verdict was never reused. Edited verdicts are detected (E429), which shows
  recomputation indirectly.

## PI-stale → R-stale
> Any input change invalidates the verdict and the download, including an old run that finishes after a new one.

- Tagged: E399 (older run discarded), U273 (superseded run did not render).
- Tested, untagged: U266 to U268 (verdict marked stale, busy, download disabled while a run is held), U271 and U275
  to U276 (newer run fresh, download enabled and carries the newer input), U290 to U299 (reset discards a run in
  flight, download stays disabled).
- **Gap:** invalidation is exercised only for wording (U265), receipt (U289) and county (U220, stale state only).
  Uncovered: day, claim and packet changes, and the download being disabled after a county change.
- **Gap:** download-disabled assertions are untagged.

This map is a manual reading of the test files. It does not rely on any hook run.
