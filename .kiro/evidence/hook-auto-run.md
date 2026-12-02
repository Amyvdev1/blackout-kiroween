# Hook automatic run — NOT OBSERVED (2026-12-02)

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
