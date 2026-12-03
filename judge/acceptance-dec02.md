# BLACKOUT · private judge review, December 2, 2026

Candidate branch `kiro/persisted-intake-dec02`. The historical notices are public sources. All case identities, receipts, retries and award queries in these checks are local simulations. The preview runs on Amy’s computer.

## Reproduce

Run from the release repository root. The browser checks need Node.js with Playwright available and a Chromium browser. On Amy’s machine `BLACKOUT_TEST_CHROME` selects Edge and `NODE_PATH` selects the bundled Playwright installation. `judge/run_baseline.py` also uses the five existing portfolio checks in `../../judge` in Amy’s workspace. For HTTP tests start `python -m http.server 8824 --bind 127.0.0.1` in a separate terminal.

| Check | Command or record | Observed result |
| --- | --- | --- |
| Original five baselines | `python judge/run_baseline.py --output judge/baseline-recheck.json` on the original entry | All five passed. The harness pointed the existing general-review test at this checkout over localhost. Its offline leg deliberately interrupts the source lookup. [Saved console output](baseline-recheck.json) |
| Post-change portfolio checks | `python judge/run_baseline.py --judge-entry --output judge/release-recheck.json` | The general review, county release and tool directory passed. Two browser suites timed out in this combined run. The isolated reruns below passed. [Combined output](release-recheck.json) |
| Final all-screens recheck | `python judge/run_baseline.py --judge-entry --only check-all-screens --output judge/screens-recheck.json` | PASS in iPhone, Pixel, landscape and desktop emulation. The harness checks the new root, waits for the selected recovery mode, and runs the four profiles sequentially. [Console output](screens-recheck.json) |
| Final case-library recheck | `python judge/run_baseline.py --judge-entry --only check-real-cases --output judge/cases-recheck.json` | PASS across 10 sourced cases and 17 exercise links. The last two suites allow 90 seconds per browser operation. [Console output](cases-recheck.json) |
| Generated judge entry | `python judge/build_entry.py --check` | Root judge entry matches verifier source. |
| Keyboard entry | `node exhibit/check-judge-path.cjs http://127.0.0.1:8824/` | PASS at 390 px and 1280 px with Tab, Enter, Enter. The matching receipt and missing decision appeared with no overflow or page error. The original payment bookmark also reopened the correct mode. |
| Blind trial | `node exhibit/check-judge-trial.cjs http://127.0.0.1:8824/judge/navigator-trial.html` | PASS at 1280 px and 390 px. No verdict or film existed in the DOM before submission. Consent, first answer, timing, local storage, exact JSON export and post-submit decoding of the 120-second film passed. Both sessions were labeled agent tests. |
| Independent intake and replay | `python judge/sql_baseline.py` | Before commit, 0 matching rows. After commit, 1 row with receipt `SIM-5BF042E9DB`. Both had 0 decisions and the same timeout. Both replays matched. [SQL interpretation](sql-baseline.md) |
| Legacy exhibit reproduction | `python exhibit/build.py --check` | Verified 1 acceptable, 6 incomplete and 9 rejected recoveries. An earlier mismatch came from two links in the generated payment page. Restoring the generated navigation fixed it. The payment page still links to the standalone Helene exercise. |
| Kiro trace | `node exhibit/check-spec-trace.cjs` | All 14 requirement IDs carried by tagged assertions. [Recorded failure and restoration](../.kiro/evidence/spec-trace-demo.md) |
| Devpost draft | Check relative Markdown destinations from the draft directory | All 18 local links resolved. [Draft for Amy](devpost-draft.md) |
| Outside participant | [Blind trial](navigator-trial.html) | **Not run.** Only automated agent sessions were used. An outside result requires the participant’s own first answer, timing and consent. |

## Film review

The [selected film](../presentation/BLACKOUT-recovery-drill.mp4) runs 2:05 at 1920 × 1080. At 0:38 the full retry count is visible. At 1:10–1:33 an independently recorded reproduction shows the Kiro-authored rule, the removed assertion, the failed trace and the restored pass. The film includes the receiver recording zero or one matching row and replay identifying an altered receipt. The original narration and music are preserved. [English captions](../presentation/BLACKOUT-recovery-drill.vtt) · [Frames at five-second intervals](../review/frame-sheet-5s.jpg)

At 1:26 an on-screen label identifies the filmed trace of 30 requirements across three specs as the December 2 run and gives the current count. Close-ups enlarge the Wake finding, receiver rows, approval finding and replay mismatch. The [December 3 handoff](../.kiro/evidence/HANDOFF-dec03.md) records 34 across four. Automatic hook execution still awaits a capture. [Hook observations](../.kiro/evidence/hook-auto-run.md)

## Internal judging estimate

| Criterion | Local estimate | Evidence and limit |
| --- | --- | --- |
| Kiro implementation | 8/10 | Linked requirements, steering, receiver tests and a trace that fails when the tagged assertion is removed. The automatic hook capture is pending. |
| Impact | 7/10 | The exercise shows exactly what a navigator can tell a family. No outside navigator has supplied a first answer. |
| Innovation | 8/10 | One can keep the timeout fixed, change the commit boundary, and reproduce the effect on a specific sentence. Direct SQL independently establishes the same intake result. |
| Design | 8/10 | The visible entry takes one click. The keyboard path takes three keys at both tested widths, including browsers that suppress autofocus. Independent usability evidence is pending. |
| Presentation | 8/10 | The narrated film shows the county, persisted receipt, trace failure and altered-file replay in two minutes. The on-save shot is pending. |

**39/50** is an editorial estimate for the local candidate. The public entry and official judging have separate outcomes.
