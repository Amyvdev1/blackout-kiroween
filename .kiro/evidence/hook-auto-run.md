# Intake save hook observed on December 3, 2026

Kiro edited the persisted-intake requirements file to add a blank line and then removed it with a second native edit. The expanded IDE activity shows two edits and two runs of **Verify intake evidence and plan explanations**. [IDE screenshot](hook-auto-run.png) · [Runtime events and check output](hook-save-log.txt)

| Trial (UTC) | What the evidence shows |
| --- | --- |
| 18:54–18:55, original enabled hook | Kiro recorded two completed run-command events for the panel-generated PostFileSave hook. The IDE screenshot shows both cards. The original events contain no per-command output. |
| 18:59–19:00, same trigger with output capture | Two more native saves invoked the hook. A temporary wrapper ran the same two scripts in order and recorded stdout, stderr and exit codes for each. Both saves returned exit 0 for both scripts. Each trace covered 34 requirement IDs across four specs. Each intake run passed all 20 tests. |

The trial ran in the intake worktree at `61a90e7`. The original enabled hook, watched requirements file and both check scripts match release `e95f4b4` in Git. Afterward the original hook was restored, the watched file matched its starting SHA-256, and the worktree was clean. The screenshot is cropped to the Kiro activity. The log includes repository-relative hook paths, four unsigned event excerpts, both configurations, the capture wrapper and both outputs. This observation covers Kiro agent saves for the intake hook. The exhibit hook is a separate trigger.

## Earlier attempts, December 2

### Historical note: hook automatic run — NOT OBSERVED (2026-12-02)

**Automatic triggering of `.kiro/hooks/verify-intake.json` was not observed, and no screenshot exists.**
There is no `hook-auto-run.png`. Do not claim in any README or submission that this hook was seen firing on its own.

## Attempt, 2026-12-02 21:39 UTC
Kiro saved two watched files in this checkout through its file-edit tool:
`.kiro/specs/persisted-intake/results.md` (a new dated results section) and `.kiro/specs/persisted-intake/tasks.md`.
Both match the hook's `.kiro/specs/**` pattern. No hook output reached the session after either save, and no
check ran on its own. The hook did not fire.

## Why it could not be observed
- The Kiro session that made these changes had a different folder open as its workspace (the earlier `BLACKOUT`
  prototype). Kiro loads hooks from the open workspace's `.kiro/hooks/`, so hooks in this checkout
  (`release/blackout-kiro-intake/.kiro/hooks/`) were not loaded, and saving a watched file here could not fire them.
- The session has no way to capture a screenshot of the IDE.
- Kiro's hook-creation tool writes into the open workspace, which here was the wrong repository. Both hook files in
  this checkout were therefore written by hand, in the schema that tool documents
  (`version: "v1"`, `hooks[].name`, `trigger`, optional `matcher`, `action: {type: "command", command}`).

## How Amy can observe it
1. Open `release/blackout-kiro-intake` as the Kiro workspace.
2. Confirm "Verify intake evidence and plan explanations" appears in the hooks panel.
3. Edit and save a watched file, for example add and remove a blank line in `exhibit/live-engine.js`.
4. Screenshot the automatic run and its output to `.kiro/evidence/hook-auto-run.png`, and record the time beside it.
If it does not fire, record that instead and leave the claim out.

## What was verified instead (manual, labelled as such)
`hook-validation.txt` records a validation run made by script. It is not an IDE event.
- Both hook files parse, use `version: "v1"`, and use documented trigger names.
- `verify-intake.json` watches `.kiro/specs/**`, `exhibit/check-*.cjs`, `exhibit/live-engine.js`,
  `blackout/engine.py`, `exhibit/verify*.js` and `exhibit/*intake*`, on Windows and POSIX paths. It ignores
  `verify.html`, `verify.css`, `plan-explanations.js`, `blackout/db.py`, `judge/`, steering, the Codex-owned pages and
  nested folders under `exhibit/`. Its command,
  `node exhibit/check-spec-trace.cjs && node exhibit/check-intake.cjs && node exhibit/check-plan-explanations.cjs --no-browser`,
  exited 0.
- `check-exhibit.json`: its trigger was changed from `PostTaskExecution`, which is not a documented trigger name, to
  `PostTaskExec`. Its command (`python exhibit/build.py --check`) exited 0 in the latest validation run.

`hook-invocation.txt` is the dated record of an earlier manual run, using the earlier test names.

## Attempt in the correct workspace, 2026-12-02 (Codex, branch `review/dec02-candidate`)
Codex opened this intake workspace (`release/blackout-kiro-intake`) as the Kiro workspace and observed:
- Both Agent Hooks were listed in the hooks panel, each with a crossed-eye icon.
- The status bar showed Restricted Mode.
- Codex added a blank line to `.kiro/specs/persisted-intake/requirements.md` and saved, then removed it and saved again.
  That file matches the `.kiro/specs/**` pattern of `verify-intake.json`.
- No automatic output appeared after either save.

Status: automatic execution is still **unverified**. No run was seen, no screenshot was taken, and there is no
`hook-auto-run.png`. This note does not show that the hook fired, and it does not show why it did not. The crossed-eye
icons and Restricted Mode were observed alongside the missing output. No link between them was tested. Trust settings
were not changed.

## Follow-up check after Amy's panel step, 2026-12-02 (Kiro)
Status: **awaits a capture.** Automatic execution is still unverified.

Amy reported that the workspace trust and panel steps were done. What could be verified afterward:
- `.kiro/evidence/hook-auto-run.png` does not exist. A search of the project found only this note.
- `.kiro/hooks/` holds the same two hand-written files with their earlier modification times
  (`check-exhibit.json` 12:36, `verify-intake.json` 15:37). No panel-generated hook file or other new hook
  configuration is present.
- Codex's report from the intake workspace: the Agent Hooks panel still shows two crossed-eye icons, and the terminal
  shows manual test output. That is a person-run or tool-run command. It is not a hook run, and it is not evidence of
  automatic execution. Kiro did not see the panel or the terminal.

Not observed running: any hook. The command in `verify-intake.json` ends with
`node exhibit/check-plan-explanations.cjs --no-browser`. That extra third command is part of the file as written and
has not been seen running from a hook. The two checks this evidence requires are
`node exhibit/check-spec-trace.cjs` and `node exhibit/check-intake.cjs`. `exhibit/check-verify-ui.cjs` is not part of
the hook and stays in CI (draft PR #3, green at `2581f22`, which shows CI only).

Missing evidence: a screenshot or log showing a hook name and output produced by a save, a panel-generated hook file,
and an enabled (not crossed-eye) hook state. The README and Devpost wording should stay at "awaits a capture".
Not done, because no run was captured: choosing a source-of-truth hook file, recreating `check-exhibit.json` through
the panel, and the `.kiro/evidence/README.md` and `HANDOFF.md` updates.

## Guided hook and agent-edit trial, December 2, 2026 (Chicago)

Codex used the Agent Hooks panel in the intake workspace to create
[the active save hook](../hooks/verify-intake-evidence-and-plan-explanations.json).
The form showed **Hook enabled**, **File Saved** and **Run Command**. It generated
a two-check command for spec trace and intake. The earlier hand-written
`verify-intake.json` is explicitly disabled to avoid duplicate execution.
`check-verify-ui.cjs` remains in CI.

Two ordinary editor saves added and removed a trailing blank line in
`.kiro/specs/persisted-intake/requirements.md`. No automatic output appeared.
Kiro's [File Save trigger documentation](https://kiro.dev/docs/hooks/types/)
describes an agent edit. In the existing Debug Hook Observation Documentation
session, Kiro then made the same reversible change using two native Replace in
File operations. It reported successful edits and no attached check output or
hook error. Codex verified the specification had no Git diff at the end, at
18:21 Chicago. No checks were invoked manually during that agent trial.

The enabled configuration and both kinds of saves were observed. Whether the
command ran silently remains unknown. Automatic execution still awaits a capture.

## Reconciliation and closure, 2026-12-02 (Kiro, checked against commits `b460e05` and `2f46e9b`)
Facts the sections above did not state together:
- The "Follow-up check" section is dated before the guided trial. Its statements that no panel-generated hook file
  existed and that the hand-written files were unchanged were true then and are superseded by the guided trial section.
- Current hook files: `verify-intake-evidence-and-plan-explanations.json` has `enabled: true`, trigger `PostFileSave`
  and the command `node exhibit/check-spec-trace.cjs && node exhibit/check-intake.cjs`. The older
  `verify-intake.json` has `enabled: false`. Its command also ended with `check-plan-explanations.cjs --no-browser`,
  which was never seen running and is not part of the active hook.
- Observed with no visible output or error: two manual editor saves and two native agent edits (each a pair of add
  and remove) of `.kiro/specs/persisted-intake/requirements.md`. None showed hook output, check results or an error.
  The native edits were made without running any check manually.
- No screenshot, log or other capture of an automatic run exists, and `hook-auto-run.png` does not exist. Whether the
  hook ran silently is unknown.
- The experiment is closed. No further hook trials are planned. Automatic execution **awaits a capture**.
  `README.md` (line 21) and `judge/devpost-draft.md` (line 27) say the same, in different words.
