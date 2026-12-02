# The March 6 correction (R-nocounties)

At `d1ec2d7` the verifier's March 6, 2025 row read "Supported as of March 6" whenever the claimed date matched a
notice's program date. The March 6 reminder gives a program date, March 8, but names no counties. A program date is not
household coverage, so the page showed support it could not back.

Amy's rule: a notice that lists no counties establishes none. It is written as
[R-nocounties](../specs/persisted-intake/requirements.md#r-nocounties) (line 47). The household deadline now reads
"Coverage unverified" for every county, and March 8 stays visible as the program date. Six of the 24 original preview
combinations changed (2 claims × 3 receipt records); the other 18 did not.

What the history shows:
- Requirement: commit `2a04ee1`. Implementation: commit `19c42f7`, `exhibit/verify-deadline.js` lines 78 to 90. Both are
  on `kiro/persisted-intake-dec02`. No earlier commit contains the rule. The commits from this period all carry the
  author name Amyvdev1, so git cannot show which tool wrote which change.
- The 24-combination expectation in `judge/check-answer-preview.cjs` first appears in `17f02bc`, a later commit that
  is not part of the Kiro branch.
- Regression tests: `exhibit/check-intake.cjs` line 245 ("R-nocounties a notice that names no counties…") and
  line 217 ("R-compat the 24 original preview combinations…", asserts exactly 6 changed);
  `exhibit/check-verify-ui.cjs` line 154 ("R-nocounties March 6…").
