# Persisted intake receipt — Results

Point-in-time observations on Windows 11, Node v24.19.0, CPython 3.14.3 (SQLite 3.50.4), Microsoft Edge via
Playwright 1.65.2 installed outside the repository. Branch `kiro/persisted-intake-dec02`, HEAD `d1ec2d7`, changes
uncommitted. Nothing pushed. Codex was editing the same worktree during this run; see "Concurrent changes".

## Current — final order, 2026-12-02 (Chicago 12:14–12:50)

### Passed
| Command | Result |
|---|---|
| `python -m unittest discover -s tests` | 74 tests OK |
| `node exhibit/experiment-intake-boundary.cjs` | EXPERIMENT PASS, 8 of 8 (run 3 times) |
| `node exhibit/check-intake.cjs` | 17 passed, 0 failed |
| `node exhibit/check-verify-ui.cjs` (Edge) | 12 passed, 0 failed; 5 consecutive runs after one harness fix (below) |
| `node exhibit/check-spec-trace.cjs` | SPEC TRACE PASS: 14 of 14 requirement IDs carried by tagged assertions |
| Trace demonstration (`.kiro/evidence/spec-trace-demo.md`) | removing the single `[R-program]` assertion → trace exit 1; same state → `check-intake` still 17 of 17; byte-identical restore → trace exit 0 |
| Hook validation (`.kiro/evidence/hook-validation.txt`) | both files valid v1 with documented triggers; intake matcher 9 fire / 11 ignore as intended; intake hook command exit 0 |
| `judge/check-answer-preview.cjs` copy with the one March 6 expectation row updated | 24 combinations passed |
| judge copy `check-luxury-edition.cjs` (4 widths, 4 pages incl. `verify.html`) | passed |
| `.github/workflows/verify.yml` | parses; both matrix entries carry the three new steps; existing steps unchanged |

### Failed (not caused by the files Kiro owns in this pass)
| Command | Output | Cause |
|---|---|---|
| `python exhibit/build.py --check` (also the "Verify BLACKOUT evidence" hook command) | `index.html differs from a fresh recovery run` | Codex edited two links in `exhibit/index.html` (18:33 UTC) without the same edit in `exhibit/template.html`. In CI this step runs before the new intake steps, so a hosted run would stop there. |
| judge copy `check-all-screens.cjs` | `page.goto: Timeout … navigating to "http://127.0.0.1:8793/"` | Codex replaced the root `index.html` redirect with a homepage (18:40 UTC). The script still expects the redirect to `exhibit/index.html`. |
| `judge/check-answer-preview.cjs`, original and unedited | stops at `2025-03-06 / full / 2025-03-08 / draft`: `Coverage unverified` ≠ `Supported as of March 6` | **Expected.** R-nocounties deliberately changes the 6 March 6 household-notice combinations. The other 18 are unchanged. |

### Changed expectations, and why
- **March 6, both counties:** `Supported as of March 6` or `Unsupported date` became `Coverage unverified`. The March 6
  reminder names no counties, so it establishes coverage for none. March 8 stays visible as the published program
  date. R-nocounties; 6 of the 24 original combinations.
- **March 10 and March 12:** April 7 is supported only for a county the March 7 extension lists (Buncombe). Wake is
  unconfirmed, with April 7 shown as the program date. R-county.
- **Test names** now lead with requirement IDs (`R-commit …`) in place of `R1 …`. Assertions carry `[R-…]` tags. Behaviour is unchanged.
- **Harness:** `check-verify-ui.cjs` waits for `DOMContentLoaded` instead of `load`. One run in four had timed out
  waiting for the hero images before any assertion. All page scripts are `defer` and have run by then.
- **Hook trigger:** `check-exhibit.json` `PostTaskExecution` → `PostTaskExec`, the documented name. Command unchanged.

### Concurrent changes seen in the worktree, not made by Kiro
`README.md`, `index.html`, `exhibit/index.html`, `exhibit/answers.html`, `exhibit/cases.html` modified;
`exhibit/check-judge-path.cjs`, `exhibit/check-judge-trial.cjs`, `judge/` added. `.github/workflows/verify.yml`
already held a `check-intake` step before this pass. The new root page loads `exhibit/verify*.js`; it contains all 34
element IDs `verify.js` uses. The browser suite was not run against that root page.

### Not run or not established
- Automatic hook firing in the IDE: **not observed**, see `.kiro/evidence/hook-auto-run.md`. No screenshot exists.
- The hosted CI run: pending Amy's push.
- The mutation check with 17 defects: started but interrupted, so no result. The last complete mutation result is the
  10 of 10 in the earlier record below.
- `comparison/*`, `record-server-http.py --check`, `check-live-*`, `check-server-engine`, `check-incident-replay`,
  `check-real-cases`, `retest-as-judge`: not re-run in this pass.
- Browsers other than Edge; Linux; any outside participant.

---

## Earlier record — first implementation session, 2026-12-02 (before the coverage rule)
Kept verbatim. Its counts and its "original, unmodified script — 24 passed" line were true then and are superseded above.

Branch `kiro/persisted-intake-dec02`, base `d1ec2d7`, changes uncommitted in the working tree. Nothing pushed.
Environment: Windows 11, Node v24.19.0, CPython 3.14.3 (SQLite 3.50.4), Microsoft Edge via Playwright 1.65.2
(Playwright installed in a temp folder outside the repository). Bundled browser SQLite: 3.49.1.

## Passed

| Command | Result |
|---|---|
| `node exhibit/experiment-intake-boundary.cjs` | EXPERIMENT PASS, 8 of 8 (see `baseline.md`) |
| `node exhibit/check-intake.cjs` | 13 passed, 0 failed |
| `node exhibit/check-verify-ui.cjs` (Playwright, Edge, loopback server) | 10 passed, 0 failed |
| `node judge/check-answer-preview.cjs <verify.html>` — the original, **unmodified** script | 24 combinations passed; repeated 3 more times, 4 of 4 |
| judge copies `check-all-screens`, `check-luxury-edition`, `check-real-cases` (iPhone 13, Pixel 7, iPhone landscape, desktop; 4 widths) | all exit 0; no overflow, no 404, no page errors on the new verifier |
| `node exhibit/check-answer-claims.cjs` | passed |
| `node exhibit/check-server-engine.cjs` | passed |
| `node exhibit/check-incident-replay.cjs` | passed |
| `node exhibit/check-live-parity.cjs` | passed |
| `node exhibit/check-live-sweep.cjs` | 5000 distinct inputs, passed |
| `python exhibit/build.py --check` | Verified `{'acceptable': 1, 'incomplete': 6, 'rejected': 9}` |
| Hook command via `.kiro/hooks/verify-intake.json` | 13 of 13; log in `hook-invocation.txt` |

## Mutation check: do the new suites fail when the code is wrong?
Ten deliberate defects, one at a time, on a throwaway copy. All ten were caught.

| Defect | Caught by |
|---|---|
| M1 receiver commits before the "before-commit" interruption | engine (7 checks), UI (2) |
| M2 intake verdict read from the control label | engine: bytes-vs-label, receipt matching |
| M3 another applicant's receipt accepted | engine (3), UI (1) |
| M4 duplicate intake rows allowed | engine: retries |
| M5 Public Assistance notice treated as a household notice | engine: deadline matrix; UI: March 12 |
| M6 replay stops comparing receipt and observed rows | engine: replay; UI: replay |
| M7 stale run allowed to render | UI: out-of-order, reset-in-flight |
| M8 wording changes the deadline | engine: wording, independence |
| M9 approval inferred from the wording | engine: wording |
| M10 download left enabled while stale | UI: out-of-order |

## Real failing assertions, fixed
1. **Experiment harness (product data was correct).** `FAIL after COMMIT … independent python reader`: harness compared
   `JSON.stringify` strings while the Python reader emits sorted keys. Fixed with a by-value `deepStrictEqual`; every field is still checked.
2. **Browser check helper.** Four UI checks timed out because `#claim`, `#packet`, `#county` sit inside the collapsed
   "Challenge the checker" disclosure. Fixed by opening it first, exactly as the original script does.
3. **Mutation runner.** M10 could not match because `verify.js` has CRLF endings. Fixed by normalizing line endings in the runner.
   The product code was unaffected.

## Not run, or not established
- Real OS process kill or power loss. "Before COMMIT" here is SQLite's rule for an uncommitted transaction. `scenarios/lost_ack.py` covers a real kill for the Python receiver and was not re-run.
- Python recovery suite (`python -m unittest discover -s tests`), `comparison/*`, `record-server-http.py --check`: untouched code, not re-run here. CI runs them.
- `retest-as-judge.cjs` (calls the public site), `check-ui`, `check-design`, `check-workspace`, `check-motion`: not run.
- Linux, Chrome, Firefox, Safari. Only Edge on Windows.
- The hook was run by invoking its configured command. The Kiro IDE did not fire it, because this checkout is not the session's workspace.
- No outside participant has used it. No timing or comprehension result exists.
- `.github/workflows/verify.yml` does not yet run the new checks (task 12).

## Attribution (from `git log`; nothing here settles eligibility)
- The history in this checkout begins 2026-12-01. "The recovery engine, browser exhibit and SQL comparison predate October 30" rests on Amy's disclosure in the README, not on commit dates. Amy decides the public eligibility wording.
- `d946f85` (Amy V, 2026-12-01) published the historical-answer walkthrough; `af7384a`…`d1ec2d7` (Amyvdev1, 2026-12-02) added the evidence desk, cases and homepage. Those are unchanged by this session.
- This Kiro session changed or added, uncommitted: `exhibit/verify.html`, `verify.js`, `verify.css` (modified); `verify-hash.js`, `verify-deadline.js`, `verify-receiver.js`, `verify-case.js`, `check-intake.cjs`, `check-verify-ui.cjs`, `experiment-intake-boundary.cjs`, `independent_intake_reader.py`; `.kiro/specs/persisted-intake/*`; `.kiro/hooks/verify-intake.json`.
- Not touched: the recovery engine (`blackout/`), payment lab, evidence desk (`answers.*`), real cases, incident desk, server lab, `index.html`, `studio.css`.

## The 30-second opening (film only after you have re-run the checks yourself)
0–7 s: Buncombe County, March 10, 2025. The answer reads "The application deadline was March 8. Your application was received." Say: "This AI cited the governor’s office. Would you tell this family the deadline had passed?"
7–15 s: Open "Governing notice" and "Replaced by a later notice": the March 6 reminder and the March 7 extension, same program. April 7 applies on March 10.
15–24 s: Keep the timeout identical. Switch "Where the receiver was interrupted" from "Before the commit" to "After the commit". "Applicant sees" does not change. "Rows read" goes from 0 to 1 and a SIM-… receipt appears. Only intake changes.
24–30 s: Change "received" to "approved". The receipt is still there. The page says approval is unconfirmed and names the missing decision.

## Resume of KIRO-FINAL-ORDER (later run, Windows, Edge, one suite at a time)
Point-in-time observations. The earlier sections above are kept as they were recorded.

| Check | Result |
|---|---|
| `python -m unittest discover -s tests` | 78 tests OK (341 s) |
| `python exhibit/build.py --check` | Verified `{'acceptable': 1, 'incomplete': 6, 'rejected': 9}` |
| `check-intake.cjs` | 17 of 17 |
| `check-spec-trace.cjs` | pass, all three specs |
| `check-plan-explanations.cjs` (FV-1, FV-2, FV-3) | 6 of 6, including reason coverage for every code `engine.py` and `live-engine.js` can emit |
| `check-verify-ui.cjs` (FV-5 step added) | 13 of 13 |
| `check-first-visit.cjs` (FV-6) | 6 of 6, needs Codex's case-opening pages |
| `experiment-intake-boundary.cjs` | EXPERIMENT PASS |
| `check-live-parity`, `check-live-sweep`, `check-server-engine`, `check-incident-replay`, `check-answer-claims` | pass |
| `record-server-http.py --check`, `comparison/check_server_preflight.py`, `comparison/run_comparison.py` | exit 0 |
| `check-workspace.cjs` | FAIL `.workspace-shell must use the global rounded system`; fails the same way on a clean export of `d1ec2d7` |

Not observed: the new CI browser steps on GitHub's ubuntu-latest (the YAML parses; it was not run there), and the
hook firing on its own (see `.kiro/evidence/hook-auto-run.md`). Changes to existing checks, the 24-combination row
and the pre-existing failures are explained in `.kiro/evidence/HANDOFF.md`.

## Claims that still need a person
1. A first-time visitor can say, unaided, whether an award is known, and which source changed their answer.
2. The labels "interrupted before the commit" and "acknowledgment lost" are understood by a non-engineer.
3. The March 12 wrong-program screen is read as "cannot establish", not as "denied" or "expired".
4. The page is comprehensible on a phone without the film.
5. The correction text is something a navigator would actually repeat to an applicant.
6. County control: "Wake County · not listed in the March 7 notice" describes this packet only, not FEMA eligibility. A reader may over-read it.
