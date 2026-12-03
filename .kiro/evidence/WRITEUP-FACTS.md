# Facts for the Kiro write-up

For Codex to turn into the Devpost section. Every line names the file that proves it. Where something did not happen,
it says so. Point-in-time, written 2026-12-03 on branch `final/dec03` (from `3f8010c`).

## Spec-driven development
- **Used:** four specs under `.kiro/specs/`: `already-delivered` (REQ-1 to REQ-10), `persisted-intake` (14 R-IDs),
  `first-visit-clarity` (FV-1 to FV-6) and `invariant-properties` (4 PBT-IDs).
- **Proof:** `exhibit/check-spec-trace.cjs` fails unless each ID is carried by a tagged assertion. It reports
  "all 34 requirement IDs in 4 spec(s)". `.kiro/evidence/spec-trace-demo.md` and `trace-fail-pass.md` show it failing
  when an assertion is removed and passing after a restore.
- **Result:** every requirement ID has at least one tagged assertion. Removing the last tagged assertion for the wrong-program rule made the trace fail and name the missing rule.
- **The R-nocounties correction.** The domain rule came from Amy: a notice that lists no counties establishes coverage
  for none, and the program date is not household coverage. The Kiro requirement `R-nocounties`
  (`.kiro/specs/persisted-intake/requirements.md`, commit `2a04ee1`), the implementation in `exhibit/verify-deadline.js`
  (commit `19c42f7`) and the tests in `exhibit/check-intake.cjs` implemented it. `R-compat` asserts that exactly 6 of the 24
  original preview combinations change and 18 do not. Story and line references: `.kiro/evidence/kiro-story.md`.
  The matching expectation in `judge/check-answer-preview.cjs` was committed later (`17f02bc`), outside the Kiro branch.
  Git author names do not show which tool wrote which commit.

## Steering docs
All three are in `.kiro/steering/` with `inclusion: always`.
- `product.md`: missing evidence makes a claim **unconfirmed**, never denied, and "received" is not "approved".
  Behavior it constrained: in the steering spot check, both shortcuts offered (show "received" from a dropdown label; fall back to a local draft) were refused.
- `tech.md`: the evidence rule, a verdict comes from a fresh read of persisted rows, with no network calls at runtime.
  Behavior it constrained: the same spot check quoted this rule when it rejected the shortcuts.
- `structure.md`: which file owns which verdict. Behavior it constrained: the steered answer pointed to the run gate
  rather than a render shortcut.
- **Proof and limits:** `.kiro/evidence/steering-check.md`. A control answer without these files reached the same
  yes/no from the earlier prototype's own steering, so the check does not show that this steering caused the answer. It is one question to one model.

## Property-based testing
- **Used:** four properties in `exhibit/check-properties.cjs`, from `.kiro/specs/invariant-properties/`:
  `PBT-independence`, `PBT-retry`, `PBT-replay`, `PBT-approval`. Seeded generator (mulberry32), 300 cases per property
  by default, `--seed` and `--cases` options, and shrinking by resetting one input at a time.
- **Proof:** `.kiro/evidence/pbt-fail-pass.md`.
- **Result:** three seeded bugs were each caught with a seed and a shrunk input: replay reusing the saved verdict
  (`PBT-replay`), a retry inserting a second row (`PBT-retry`), the intake verdict reading the county (`PBT-independence`).
  The bugs were put in a disposable copy, never in the branch. Three bugs is a sample, not proof that every defect is caught.

## Agent hooks
- **Used:** two hooks are configured. `.kiro/hooks/check-exhibit.json` specifies `python exhibit/build.py --check`
  after a spec task, and `.kiro/hooks/verify-intake-evidence-and-plan-explanations.json` specifies the on-save commands
  `check-spec-trace.cjs` and `check-intake.cjs`; enabled). An older hand-written `.kiro/hooks/verify-intake.json` is
  disabled so it does not run twice.
- **Proof:** `.kiro/evidence/hook-auto-run.md` and `hook-validation.txt`.
- **Result:** the hook commands ran manually and passed. **No automatic run was captured.** Two manual editor saves and
  two native agent edits showed no hook output or error. There is no `hook-auto-run.png`. Whether the save hook ran
  silently is unknown.

## MCP, custom agents, Kiro powers
- **MCP:** not used. This repository has no MCP configuration.
- **Custom agents:** not used. One built-in sub-agent (`general-task-execution`) ran the steering spot check; it is not a custom agent.
- **Kiro powers:** not used.

## Session evidence
- `.kiro/evidence/sessions/` holds two indexes of Kiro's native file writes, derived from local session logs. They list
  when Kiro wrote specs, steering, hook files, tests and evidence, and omit prompts, replies, file contents and personal
  paths. They are not transcripts. See `sessions/README.md` for what is missing, including every change made through shell commands.

## Not Kiro
Codex and Manus contributed other parts (incident desk, HTTP server drill, visual redesign, the film, the judge pages),
as the repository README and `.kiro/evidence/README.md` ("Not Kiro") say.
