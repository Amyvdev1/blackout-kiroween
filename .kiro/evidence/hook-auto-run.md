# Intake save hook observed on December 3, 2026

At 20:17 UTC, two native saves triggered the original enabled hook. A passive Windows process observer recorded exit code 0 for both checks on each save. [Watch the continuous 72-second recording](original-hook-run/BLACKOUT-original-hook.mp4) · [Inspect the process logs, Kiro events and file hashes](original-hook-run/original-hook-run.md)

Kiro edited the persisted-intake requirements file to add a blank line and then removed it with a second native edit. The expanded IDE activity shows two edits and two runs of **Verify intake evidence and plan explanations**. [IDE screenshot](hook-auto-run.png) · [Runtime events and check output](hook-save-log.txt)

| Trial (UTC) | What the evidence shows |
| --- | --- |
| 18:54–18:55, original enabled hook | Kiro recorded two completed run-command events for the panel-generated PostFileSave hook. The IDE screenshot shows both cards. The original events contain no per-command output. |
| 18:59–19:00, same trigger with output capture | Two more native saves invoked the hook. A temporary wrapper ran the same two scripts in order and recorded stdout, stderr and exit codes for each. Both saves returned exit 0 for both scripts. Each trace covered 34 requirement IDs across four specs. Each intake run passed all 20 tests. |

The trial ran in the intake worktree at `61a90e7`. The original enabled hook, watched requirements file and both check scripts match release `e95f4b4` in Git. Afterward the original hook was restored, the watched file matched its starting SHA-256, and the worktree was clean. The screenshot is cropped to the Kiro activity. The log includes repository-relative hook paths, four unsigned event excerpts, both configurations, the capture wrapper and both outputs. This observation covers Kiro agent saves for the intake hook. The exhibit hook is a separate trigger.

[December 2 attempts (superseded)](hook-attempts-dec02.md) documents the earlier trials.
