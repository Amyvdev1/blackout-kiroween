# Persisted intake receipt and independent deadline check — Requirements

Scope: the **Verify an AI answer** exercise in `exhibit/verify.html`. Historical case, fictional applicant,
browser-local SQLite. Nothing here supports a claim about a real application, a real agency system or a real award.

Why this spec exists: at `d1ec2d7` the page chose its "receiver record" from a hardcoded object keyed by a
dropdown. A dropdown fixture is not a persisted receipt. `baseline.md` records that state and the first experiment.

Format: EARS (`WHEN … THE SYSTEM SHALL …`). Each `### R-…` heading is a requirement ID.
`exhibit/check-spec-trace.cjs` fails unless every ID is carried by at least one tagged assertion (`"[R-…] …"`)
in `exhibit/check-intake.cjs` or `exhibit/check-verify-ui.cjs`, and every tag in those files names an ID here.

Terms: the **receiver** is the synthetic SQLite intake database; a **receipt** is a committed `intake` row for
this case and application. **Coverage** means the governing notice lists the household's county.

## Receiver and intake

### R-commit
WHEN the same application, draft and visible timeout are submitted and the receiver is interrupted before its
SQLite `COMMIT`, THE SYSTEM SHALL find 0 matching rows after the database is serialized, closed, reopened and queried.
WHEN the receiver is interrupted after `COMMIT` (acknowledgment lost), THE SYSTEM SHALL find exactly 1 matching row.
IN BOTH CASES THE SYSTEM SHALL show the applicant the same timeout text, and SHALL derive the intake verdict only
from that fresh read, never from a control value, an in-memory object or an earlier result.

### R-match
WHEN only a local draft exists, the receiver is unreadable or unavailable, the matching row carries a different draft
fingerprint, or the only receipt belongs to another application, THE SYSTEM SHALL report intake as **unconfirmed**
and SHALL NOT describe the missing evidence as a denial.

### R-retry
WHEN an application is resubmitted, rechecked or replayed, THE SYSTEM SHALL NOT create a second intake row for the
same case and application; the retry SHALL report `created=false` and the row count SHALL stay 1.

### R-approval
WHEN the answer's wording changes from "received" to "approved" and nothing else changes, THE SYSTEM SHALL keep the
same receipt and the same deadline finding, SHALL report approval as **unconfirmed** unless a decision row exists for
this application, and SHALL name the missing award decision.

## Deadline

### R-program
WHEN the simulated day is March 12, 2025 and the packet contains only the March 11 Public Assistance notice, THE
SYSTEM SHALL report that the household's Individual Assistance deadline is not established, even though that notice
also states April 7 and also lists Buncombe, and SHALL name the missing Individual Assistance notice.
THE SYSTEM SHALL NOT treat a notice as unavailable merely because it was published after an earlier day.

### R-nocounties
WHEN the governing Individual Assistance notice names no counties (the March 6, 2025 reminder), THE SYSTEM SHALL
report the household deadline as **unconfirmed** ("Coverage unverified") for every county, Buncombe and Wake alike,
whichever date the answer claims, and SHALL keep the notice's published program date (March 8) visible separately.
THE SYSTEM SHALL NOT use a later notice or a county-specific exception to fill the gap.

### R-county
WHEN the simulated day is March 10 or March 12, 2025 and the March 7 extension governs, THE SYSTEM SHALL support
April 7 only for a county the notice lists: Buncombe is supported (or the March 8 claim is outdated), and Wake stays
**unconfirmed** with April 7 shown as the published program date. Coverage SHALL come from the dated notice data,
never from the county's name.

### R-agree
WHEN a deadline verdict is produced, THE SYSTEM SHALL make the displayed verdict, the correction text, the exported
record and a replay of that record agree; a saved file that claims support for an unconfirmed household SHALL be
reported as a mismatch.

### R-independence
WHEN only the receiver state or the wording changes, THE SYSTEM SHALL NOT change any deadline verdict.
WHEN only the notice packet, simulated day, claimed deadline or county changes, THE SYSTEM SHALL NOT change the
intake verdict, the receipt or the observed receiver rows.

## Replay, freshness and page

### R-replay
WHEN a saved evidence file is replayed, THE SYSTEM SHALL recompute it from a fresh database and SHALL show a visible
mismatch, naming the field, if the receipt reference, packet fingerprint, snapshot version, applicant view, verdicts,
correction, inputs or checksum differ. THE SYSTEM SHALL NOT reuse the saved verdict.

### R-stale
WHEN any control changes, THE SYSTEM SHALL invalidate the visible findings and disable the evidence download until
the new run completes. WHEN a run finishes after a newer run started, or after a reset, THE SYSTEM SHALL NOT render
its result or enable a download.

### R-header
WHEN the household county control changes, including a switch back and a reset, THE SYSTEM SHALL update the case
header to that county immediately, without waiting for a run to finish.

### R-scope
THE SYSTEM SHALL keep "Historical exercise", the date and "Fictional applicant" visible, state that the receiver is a
browser-local SQLite simulation, and contain no dropdown fixture standing in for a receipt.

### R-compat
THE SYSTEM SHALL preserve the page's existing element IDs, `<select>` option values and single `<summary>`.
Of the 24 original preview combinations (`judge/check-answer-preview.cjs`), the 18 that do not use the March 6
household notice SHALL keep their original results. The other 6 are deliberately changed by R-nocounties and now
expect "Coverage unverified". Intake expectations in all 24 are unchanged.

## Map from earlier numbering
`baseline.md`, `hook-invocation.txt` and the first section of `results.md` are dated records that use the earlier
numbers. R1, R2 → R-commit · R3 → R-match · R4 → R-retry · R5 → R-approval · R6 → R-program, R-nocounties, R-county,
R-agree · R7 → R-independence · R8 → R-stale · R9 → R-replay · R10 → R-scope · R11 → R-compat · R-header is new.

## Out of scope
Free-text claim entry, real agency lookups, any network call at runtime, award eligibility.
