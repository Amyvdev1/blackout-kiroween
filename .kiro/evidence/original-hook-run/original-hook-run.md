# Original Kiro hook recorded on December 3

[Continuous 72-second recording](BLACKOUT-original-hook.mp4) · [Final frame](BLACKOUT-original-hook.png) · [Windows process observations](observed-141620.jsonl) · [Kiro completion events, repository-relative paths](original-save-events-relative.json) · [Passive observer source](observe-original.py)

Kiro used two native file edits to add one blank line to the persisted-intake requirements and remove it. The IDE showed two “Run Command Hook” cards for “Verify intake evidence and plan explanations.” The original enabled PostFileSave hook ran `node exhibit/check-spec-trace.cjs && node exhibit/check-intake.cjs`. Its command was unchanged throughout. The terminal displayed a separate Windows observer that queries process ancestry and reads exit codes from process handles. The observer never launches either check. The Kiro agent's chat response reports what its edit tools returned; the hook cards and terminal are the evidence for the automatic executions.

| Save | Observed process chain | Trace exit | Intake exit | Kiro completed (UTC) | Observer noticed intake exit (UTC) |
|---|---|---:|---:|---|---|
| Append blank line | Kiro 23680 → cmd 24592 → node 31544 then 42408 | 0 | 0 | 20:17:06.855 | 20:17:06.868 |
| Remove blank line | Kiro 23680 → cmd 13704 → node 21152 then 38048 | 0 | 0 | 20:17:26.019 | 20:17:26.016 |

The recording shows both command names, parent shell PIDs and exit codes. The observer's JSONL includes the Kiro ancestor PID. Each observer timestamp records when polling detected a process state; it is not an operating-system exit-event timestamp. The first observation followed Kiro's completion event by 13 ms. The second preceded it by 3 ms.

The capture ran in the clean intake worktree at `61a90e79f6ae80a30dea7fda912958e878ff633e`. The hook, watched file and both check scripts matched public release `63d79e8` in Git. Before and after both edits the watched file's SHA-256 was `30f5dd61f4e8e52bc81913f99825e35eb190d32a98c55962ccef89f087da7f4e`, and the hook's SHA-256 was `6b06f09bca25351c73e0cbddb0f15655ddb5b69e3c8d626d789dbaa9ce2f0d1d`. Git reported a clean intake worktree afterward.

The review MP4 uses a continuous segment from the private original. Only the ends were trimmed. A fixed crop removes window chrome and a fixed rectangle covers the local shell prompt. The hook cards and process-exit lines remain visible. SHA-256: `e0d34631a1517be807ac7ac59852694710003104568b2aafb4b5beee4e78bcc8`.
