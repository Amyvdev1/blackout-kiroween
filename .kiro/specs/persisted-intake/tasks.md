# Persisted intake receipt — Tasks

`[x]` means the named check was run and passed on 2026-12-02 (Windows, Edge). See `results.md`.
Engine checks: `node exhibit/check-intake.cjs`. Browser checks: `node exhibit/check-verify-ui.cjs`.
Trace: `node exhibit/check-spec-trace.cjs`.

## Foundation
- [x] 1. Record what `verify.html` proved at `d1ec2d7` — `baseline.md` (historical, dated, unchanged)
- [x] 2. First-day experiment: same application, draft and timeout; interrupt before and after `COMMIT`; reopen; independent CPython read
  — R-commit — `exhibit/experiment-intake-boundary.cjs` (8 of 8)

## Receiver and intake
- [x] 3. Receiver on real SQLite with commit-boundary interruption, fresh-read `inspect()` — R-commit
  — engine: "R-commit commit boundary…", "R-commit the verdict follows the stored bytes…"; browser: "R-commit the persisted row…"
- [x] 4. Receipt matching: draft, other application, draft mismatch, unreadable receiver, no engine — R-match
  — engine: "R-match a receipt must match…"; browser: "R-match a receipt for another applicant…", "if SQLite cannot start…"
- [x] 5. Idempotent resubmission and retry reporting — R-retry — engine: "R-retry retries, repeated checks and replays…"
- [x] 6. "approved" needs a decision row; wording changes nothing else — R-approval
  — engine: "R-approval received is not approved…"; browser: "R-approval changing only received to approved…"

## Deadline
- [x] 7. Dated packet with quoted excerpts, publication filter, `replaces`, wrong-program handling — R-program
  — engine: "R-program deadline acceptance matrix…"; browser: "R-program March 12: the Public Assistance notice…"
- [x] 8. A notice naming no counties establishes no coverage; the program date stays visible — R-nocounties
  — engine: "R-nocounties a notice that names no counties…"; browser: "R-nocounties March 6: the notice names no counties…"
- [x] 9. Coverage from the governing notice's county list only; Buncombe supported after the March 7 extension, Wake unconfirmed — R-county
  — engine: "R-county Buncombe stays supported…", "R-county coverage comes from dated notice data…"; browser: "R-county a county absent…"
- [x] 10. Verdict, correction, export and replay agree; a forged supported verdict is a mismatch — R-agree — engine: "R-agree verdict, correction, export and replay agree…"
- [x] 11. Receipt and deadline are independent across every option — R-independence — engine: "R-independence a receipt cannot change a deadline…"

## Replay, freshness and page
- [x] 12. Export with checksum; replay from a fresh database names every tampered field — R-replay
  — engine: "R-replay replay recomputes from fresh storage…"; browser: "R-replay download carries a checksum…"
- [x] 13. Run gate, stale marking, download disabled, reset discards in-flight runs — R-stale
  — engine: "R-stale only the newest run may render…"; browser: "R-stale a superseded run…", "R-stale reset works from the keyboard…"
- [x] 14. Case header follows the county immediately, on switch back and reset — R-header — browser: "R-header the case header follows…"
- [x] 15. Remove the dropdown fixture; keep scope labels — R-scope — engine: "R-scope the dropdown fixture is gone…"; browser: "R-scope controls are labelled…"
- [x] 16. Keep IDs, option values and one `<summary>`; 24 original combinations as 18 unchanged + 6 changed — R-compat
  — engine: "R-compat the 24 original preview combinations…"

## Kiro workflow
- [x] 17. Requirement trace that fails on an uncovered or unknown ID; demonstrated failing and passing — `exhibit/check-spec-trace.cjs`, `.kiro/evidence/spec-trace-demo.md`
- [x] 18. Steering documents in `.kiro/steering/` and a recorded steering question — `.kiro/evidence/steering-check.md`
- [x] 19. Hook "Verify intake evidence and plan explanations" on save of any spec, `exhibit/check-*.cjs`, `exhibit/live-engine.js`, `blackout/engine.py`, verifier and intake files — `.kiro/hooks/verify-intake.json` (validated by script, `.kiro/evidence/hook-validation.txt`)
- [ ] 20. Observe the hook firing automatically in the IDE — **not observed**; see `.kiro/evidence/hook-auto-run.md`
- [x] 21. CI runs the engine checks, the experiment and the trace on both matrix entries — `.github/workflows/verify.yml` (local runs pass; hosted run pending Amy's push)
- [x] 21a. CI installs Playwright with Chromium on ubuntu-latest and runs `check-first-visit`, `check-verify-ui`, `check-plan-explanations` there — `.github/workflows/verify.yml` (YAML parses; not yet run on GitHub)

## Not in this slice
- [ ] 22. Free-text "append an unfamiliar clause" control (bounded controls only, per the order)
- [ ] 23. Person-run trials with an outside participant (needs a person)
