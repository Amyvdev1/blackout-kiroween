# Spec trace demonstration (2026-12-02)

Target: `exhibit/check-intake.cjs` line 187
sha256 before: `5226a568e119f5bc369b51315fedf71d4a8e1a4a09caf243707db42a6c4153e8`
sha256 after restore: `5226a568e119f5bc369b51315fedf71d4a8e1a4a09caf243707db42a6c4153e8` (identical: true)

Removed line:

    assert.equal(wrong.deadline.status, "none", "[R-program] on March 12 the Public Assistance notice cannot establish the household deadline");

## 1. Assertion removed → trace fails

Exit code 1. Full output: `spec-trace-fail.txt`.

```
MISSING R-program         0 tagged assertion(s),  2 test name(s)
FAIL  R-program has no tagged assertion (it appears only in test names, which check nothing)
SPEC TRACE FAIL (1 problem(s))
```

## 2. Same broken state → the engine suite alone still passes

Exit code 0. The R-program test has other assertions, so the suite cannot notice that the requirement's own check is gone. That gap is what the trace closes.

```
PASS  R-program deadline acceptance matrix from the dated packet, including the March 12 wrong-program notice
17 passed, 0 failed, 17 total
```

## 3. Restored → trace passes

Exit code 0. Full output: `spec-trace-pass.txt`.

```
COVERED R-program         1 tagged assertion(s),  2 test name(s)
           exhibit/check-intake.cjs:187  R-program deadline acceptance matrix from the dated packet, including the March 12 wrong-p
SPEC TRACE PASS: all 14 requirement IDs are carried by tagged assertions; no unknown IDs.
```
