# Kiro story: the March 6 correction (R-nocounties)

On 2026-12-02 the verifier's March 6, 2025 row read "Supported as of March 6" for a Buncombe household that
claimed March 8. The March 6 reminder gives a program date, March 8, but names no counties. A program date is not
household coverage, so the page had shown support it could not back.

Amy's rule: a notice that lists no counties establishes none. We wrote it as
[R-nocounties](../specs/persisted-intake/requirements.md#r-nocounties) (line 47). The household deadline now reads
"Coverage unverified" for every county, and March 8 stays visible as the program date.

Six of the 24 original preview combinations changed (2 claims × 3 receipt records). The other 18 did not.

- Requirement: commit `2a04ee1`. Implementation: commit `19c42f7`, `exhibit/verify-deadline.js` lines 78 to 90.
- Regression tests in `exhibit/check-intake.cjs`: "R-nocounties a notice that names no counties…" (line 245)
  and "R-compat the 24 original preview combinations…" (line 217, asserts exactly 6 changed).
  Browser: "R-nocounties March 6…" in `exhibit/check-verify-ui.cjs` (line 154).
