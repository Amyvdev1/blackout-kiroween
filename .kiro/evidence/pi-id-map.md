# Map: original PI-* IDs to the persisted-intake spec and tests

Point-in-time record, 2026-12-02. The order named nine PI-prefixed IDs. The spec uses R-prefixed IDs
(`.kiro/specs/persisted-intake/requirements.md`); `review/STATUS.md` records that difference.
**Gap G0:** the original PI-* wording is not in this checkout, so each mapping below is by name, not by text.

"Tagged" means an assertion carries `[R-…]`, which is what `exhibit/check-spec-trace.cjs` counts. "Untagged" means
the assertion exists and runs but the trace does not count it. Line numbers are in `exhibit/check-intake.cjs`
(engine) or `exhibit/check-verify-ui.cjs` (browser, marked UI).

| Original ID | Spec requirement | Tagged assertions | Other assertions that support it | Gaps |
|---|---|---|---|---|
| PI-commit | R-commit | 40 (same timeout text), 44 (0 rows before COMMIT), 45 (1 row after), 79 (verdict follows stored bytes) | UI test at line 66 | None found. The independent CPython read is in `experiment-intake-boundary.cjs`, which the trace does not scan. |
| PI-retry | R-retry | 129 (row count stays 1) | 127 and 137 (`created` false), 141 (`retry` record: rows 1 → 1) | The `created=false` assertions are untagged. |
| PI-match | R-match | 94 (other application), 108 (unavailable receiver) | 104 to 105 (draft mismatch), 116 (unreadable images), UI test at line 85 | Draft mismatch and "only a local draft" have no tagged assertion. |
| PI-approval | R-approval | 150 (deadline unchanged), 154 (approval unconfirmed) | 155 (names the missing decision row), 162 to 165 (approval only from a stored row) | Naming the missing decision is untagged. |
| PI-program | R-program | 187 (March 12 Public Assistance notice cannot set the deadline) | 191 (names the missing Individual Assistance notice), 190 (not blamed on publication date), 192 (source roles) | The naming and publication-date assertions are untagged. |
| PI-county | R-county, and R-nocounties for the March 6 case | R-county: 275, 280, 302. R-nocounties: 252, 255 | UI tests at lines 136 and 154 | **Gap G1:** if PI-county meant "Buncombe supported on March 6", R-nocounties deliberately replaced that (6 of 24 combinations). See `kiro-story.md`. |
| PI-independence | R-independence | 368 (receipt or wording cannot change a deadline), 381 and 382 (notice cannot change intake or receipt) | | None found. |
| PI-replay | R-replay | 412 (clean replay), 422 (altered receipt with refitted checksum), UI 250 (changed packet fingerprint) | 418 to 421, loop from 424 over case, inputs, packet, snapshot, verdicts, applicant, correction | The per-field loop assertions are untagged. |
| PI-stale | R-stale | 399 (older run discarded), UI 273 (superseded run did not render) | UI 267 and 271 (download disabled, then enabled), 296 and 299 (reset keeps it disabled) | **Gap G2:** the download-disabled assertions are untagged, so the trace would pass if they were removed. |

Not mapped to a PI-* ID: R-agree, R-header, R-scope, R-compat, R-nocounties as its own ID.
Hook note: this map is a manual reading of the test files. It does not rely on any hook run.
