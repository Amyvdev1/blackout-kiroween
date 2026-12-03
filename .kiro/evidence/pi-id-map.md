# Map: original PI-* requirements to the persisted-intake spec and tests

Point-in-time record, 2026-12-02, updated after the gap-closing assertions were added. The wording in the second column is the original wording from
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

- Tagged, retry: E129 (retry leaves 1 row), E475 (six retries on the same stored database leave the same single row and
  receipt reference).
- Tagged, replay: E460 and E461 (each of six replays of a saved file finds 1 row in total and 1 for the application),
  E463 (the resubmission inside each replay creates no second row, 1 before and 1 after), E466 (every replay reports
  the saved receipt reference). Browser: U368, U372 to U374 (after replaying a saved file and toggling the page's own
  replay three times, the page still reads 1 row, the same receipt, and "created no second row").
- Tested, untagged: E127 and E137 (`created` is false), E141 (retry record 1 row before, 1 after), U79.
- Uncovered: none. By design each replay recomputes in a fresh database and never writes to the page's stored
  database, so "the same row" means the same row content and receipt reference in each fresh database, plus the
  repeated resubmission against one stored image in E475.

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

- Tagged: E187 (March 12, Public Assistance notice only: status "none"), E484 and E485 (the March 7 Individual
  Assistance fixture and the March 11 Public Assistance fixture both have deadline `2025-04-07`), E490 (for both
  counties and both claims, that notice leaves status "none"), E497 (with both programs' notices, the governing notice
  is the Individual Assistance one).
- Tested, untagged: E188 to E192, E486 and E487 (both fixtures quote "April 7, 2025", Public Assistance lists Buncombe),
  E491 to E493 (the row is `not-applicable` with no program date), U123 to U128.
- Uncovered: the fixtures are copies of the official notice text. No assertion fetches the notice URLs.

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

- Tagged, engine: E422 (altered receipt reference, checksum refitted), E513 and E514 (a forged snapshot, packet
  fingerprint and verdict with a refitted checksum are a mismatch naming `snapshot`, `packet_sha256` and `verdicts`),
  E516 and E517 (snapshot and fingerprint come from the fresh run), E518 (the verdict is the recomputed one, not the
  forged one), E522 (the difference lists the forged and the fresh deadline title side by side), E529 (each forged field
  alone is reported alone).
- Tagged, browser: U250 (altered packet fingerprint), U392 to U398 (forged snapshot and saved verdict: not "Replay
  matches", the message names snapshot and verdicts, the fresh snapshot value is shown beside the forged one, and the
  page's own verdict is unchanged).
- Tested, untagged: E418 to E421, E427 to E429, E435 to E436, E354 to E356, U247.
- Uncovered: none. The browser test forges both fields together. Each field alone is checked only in the engine (E529).

## PI-stale → R-stale
> Any input change invalidates the verdict and the download, including an old run that finishes after a new one.

- Tagged, engine: E399 (older run discarded).
- Tagged, browser: U273 (superseded run did not render). One test loops over all six inputs: day, claim, packet,
  county, receipt, wording. U326 checks that this list equals the engine's `OPTIONS` keys. For each input,
  U340 to U342 (a change marks the findings stale and busy and disables the download), U346 to U350 (an older run that
  finishes while a newer run is still in flight cannot mark the findings fresh, cannot re-enable the download and
  renders no verdict), U355 (once the newest run finishes, the download carries only the newest value).
- Tested, untagged: U266 to U268, U271, U275 to U276, U290 to U299 (reset discards a run in flight, download stays
  disabled).
- Remaining: "invalidates the verdict" is asserted as the stale and busy state on the findings. The old verdict text
  stays on screen, dimmed by CSS (`verify.css` line 73), until the newest run replaces it. No assertion checks the
  dimming.

This map is a manual reading of the test files. It does not rely on any hook run.
