# Kiro evidence — what was built when

## Find it in under a minute
| What | Where |
|---|---|
| Steering docs (3) | [`../steering/product.md`](../steering/product.md), [`tech.md`](../steering/tech.md), [`structure.md`](../steering/structure.md). Spot check: [`steering-check.md`](steering-check.md) |
| The four specs | [`already-delivered`](../specs/already-delivered/requirements.md), [`persisted-intake`](../specs/persisted-intake/requirements.md), [`first-visit-clarity`](../specs/first-visit-clarity/requirements.md), [`invariant-properties`](../specs/invariant-properties/requirements.md) |
| The trace check | `node exhibit/check-spec-trace.cjs`. Failing and passing: [`spec-trace-demo.md`](spec-trace-demo.md), [`trace-fail-pass.md`](trace-fail-pass.md). Requirement-to-test map: [`pi-id-map.md`](pi-id-map.md) |
| The R-nocounties correction | [`kiro-story.md`](kiro-story.md) |
| Property-based tests | [`pbt-fail-pass.md`](pbt-fail-pass.md), spec [`invariant-properties`](../specs/invariant-properties/design.md), checker `exhibit/check-properties.cjs` |
| Hook record | [`hook-auto-run.md`](hook-auto-run.md): four automatic intake hook completions across two trials, with output captured during the second trial |
| Session evidence | [`sessions/README.md`](sessions/README.md): indexes of Kiro's file writes from two session logs (not transcripts) |
| Write-up facts | [`WRITEUP-FACTS.md`](WRITEUP-FACTS.md) |

Point-in-time record, 2026-12-02. Amy owns the public eligibility wording and has asked Devpost about it.
**Column 1 rests on Amy's disclosure.** This checkout's git history starts on 2026-12-01, so commit dates cannot show
what existed before October 30.

| Before October 30 (disclosed) | Built with Kiro during the event, before this pass | Changed in this pass (final order, 2026-12-02) |
|---|---|---|
| Python recovery engine `blackout/` (candidate search, SQLite primitives, worker, audit) | Dec 1: already-delivered scenario, its requirements (`.kiro/specs/already-delivered/`) and initial tests | Requirements rewritten in EARS with 14 named IDs (`R-commit` … `R-compat`) and a map from the old R1–R11 |
| Original browser recovery exhibit | Dec 1: original lost-acknowledgement drill and its tests | `design.md` rewritten as the three-path data flow, naming files and functions |
| SQL comparison (`comparison/`) | Dec 1: hook `check-exhibit.json` (runs `build.py --check`) | `tasks.md` with requirement IDs and the covering test for each task |
| | Dec 2 (first session): persisted-intake verifier. Receiver on real SQLite with a commit-boundary interruption, fresh-read verdicts, independent deadline resolver, replay with checksum, run gate (`exhibit/verify-*.js`, `verify.html`, `verify.js`, `verify.css`) | `exhibit/check-spec-trace.cjs`, demonstrated failing and passing (`spec-trace-demo.md`) |
| | Dec 2: commit-boundary experiment with an independent CPython read; engine and browser suites; mutation check, 10 of 10 | Every test name leads with its requirement ID; one essential assertion per ID is tagged `[R-…]` |
| | Dec 2: spec `persisted-intake` (`baseline.md`, requirements, design, tasks, results); hook `verify-intake.json` | Steering: `product.md`, `tech.md`, `structure.md`; steering spot check (`steering-check.md`) |
| | Dec 2, same chat, earlier: county coverage rule (a notice that lists no counties establishes none), program date shown separately, case header follows the county, regressions | Hook "Verify intake evidence" rewritten (matcher and command per the order); `check-exhibit.json` trigger name corrected; hook validation (`hook-validation.txt`) |
| | | CI: experiment and trace steps added; browser-check load wait fixed; dated results (`results.md`) |

## Not Kiro
Per the repository README and the git history, Codex and Manus contributed other parts: the incident desk and HTTP
server restore drill, adaptation of the released lost-acknowledgement drill, and the visual redesign. During this pass
Codex was editing `README.md`, `index.html`, `exhibit/index.html`, `exhibit/answers.html`, `exhibit/cases.html` and
adding `exhibit/check-judge-*.cjs` and `judge/` in the same worktree. None of those are counted above.

## Files in this folder
| File | What it shows | How it was produced |
|---|---|---|
| `spec-trace-demo.md`, `spec-trace-fail.txt`, `spec-trace-pass.txt` | The trace fails when the only `[R-program]` assertion is removed and passes after a byte-identical restore | script run, 2026-12-02 |
| `steering-check.md` | A fresh Kiro sub-agent given the steering answers an implementation question in line with it; includes a control and its limits | Kiro sub-agent, 2026-12-02 |
| `hook-validation.txt` | Hook files parse, triggers are documented names, the matcher fires on the intended paths, commands run | script run (manual, not IDE-fired) |
| [hook-auto-run.md](hook-auto-run.md) | December 3 native agent edits triggered the enabled intake hook. The IDE screenshot, runtime events and two sets of check outputs are linked in the observation. | Kiro Agent Hooks panel and save trials |
| `HANDOFF.md` | The changed 24-combination row and its requirement (R-nocounties), checks edited for FV-4/FV-5, judge scripts Codex must update, re-recorded evidence, pre-existing failures, staging boundary | written by Kiro, later pass, 2026-12-02 |
| `kiro-story.md` | The March 6 R-nocounties correction: program date vs household coverage, 6 of 24 combinations, with requirement, commits and regression tests | written by Kiro, 2026-12-02 |
| `pi-id-map.md` | Nine original PI-* IDs mapped to spec requirements and test assertions, with gaps marked | manual reading of the tests, 2026-12-02 |
| `pbt-fail-pass.md` | Three bugs introduced one at a time into a disposable copy are each caught by a property, with seed and shrunk input; then the passing run | script run, 2026-12-03 |
| `sessions/` | Indexes of Kiro's native file writes from two local session logs, and what they leave out | script over Kiro's session store, 2026-12-03 |
| `WRITEUP-FACTS.md` | Facts for the write-up, by Kiro topic, each with the file that proves it | written by Kiro, 2026-12-03 |
| `reason-coverage-fail-pass.md` | The reason-coverage check (FV-3) fails on an engine copy that emits an unmapped code and passes on the real engines | script run, 2026-12-02 |
| `trace-fail-pass.md` | The trace fails when a tagged `[REQ-2]` assertion is removed from a copy and passes on the repository | script run, 2026-12-02 |

Later pass, 2026-12-02: plan explanations from engine reasons (FV-1 to FV-3), decision before outcomes (FV-4, FV-5),
first-visit briefing check (FV-6, spec `.kiro/specs/first-visit-clarity/`), the already-delivered spec traced as
`REQ-1` to `REQ-10`, CI browser steps on ubuntu-latest, and the widened hook. FV-6's page text (the case briefing)
is Codex's; Kiro wrote only its check.
