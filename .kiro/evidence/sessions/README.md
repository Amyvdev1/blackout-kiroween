# Session evidence

Kiro stores each chat locally. Its native session export can include the full conversation and tool activity. The two public indexes below were generated on December 3 from each session’s `messages.jsonl`; they omit private prompts and machine paths. An independent observer with access to the original store can run the content-receipt check below. [Kiro's session export documentation](https://kiro.dev/docs/whats-new-1-0/#export-sessions)

| File | Session | What it lists |
|---|---|---|
| [`session-2026-12-01-counterfactual-challenge.md`](session-2026-12-01-counterfactual-challenge.md) | "Build Counterfactual Challenge for BLACKOUT Recovery", 2026-12-01 to 2026-12-02, opened in the earlier BLACKOUT prototype folder | Every native file write Kiro made, in the prototype folder and in this repository: the `already-delivered` spec, its tests, the lost-acknowledgement scenario, and (in this repository) the `persisted-intake` spec, steering, hook and evidence files. Rows are marked `prototype folder` or `repository` |
| [`session-2026-12-02-debug-hook-observation.md`](session-2026-12-02-debug-hook-observation.md) | "Debug Hook Observation Documentation", 2026-12-02 to 2026-12-03, in this repository | Every native file write Kiro made in this repository: evidence notes, test additions, the `invariant-properties` spec and its checker |

## What each row is
A file-writing tool call (`fs_write`, `fs_append`, `str_replace`, `semantic_rename`, `smart_relocate`, `delete_file`)
that has a matching result in the log: its time in UTC, the tool, and the file path made relative to the folder.

## What is not here
- **Private chats and unselected tool activity.** The two session indexes list paths and times. The three selected write excerpts below also include the text of files already shipped in this repository.
- **Changes made by shell commands.** Scripts run through PowerShell or Python (for example edits made by a script,
  and every `git commit`) leave no file-write row. Git history is the record for those.
- **Other people's work.** Codex and Amy wrote parts of this project in other tools.
- **Sessions not on this machine, and any session that was not stored.** The store held four sessions under this project's folders; two, both titled "New Session", have no messages.
- **Freshness.** Each file is a snapshot taken when it was generated. The latest session was still running then.

## How to check an index
Compare any row with git: `git log --format="%h %ad %s" --date=iso -- <path>` shows when the file changed and the commit
that recorded it. The log has no signature, so these indexes show what Kiro's store recorded on this machine, and they
cannot prove it independently.

## Match a native write to a shipped file

Run `python judge/check_kiro_writes.py` from the repository root. The three entries in [content-receipts.json](content-receipts.json) record the final successful native `fs_write` for each selected path in the release workspace. The extractor paired each write with its successful result in the same session and hashed the supplied text as UTF-8 with CRLF converted to LF. It exports only repository-relative paths, UTC times, lengths and SHA-256 hashes.

The public check compares those fingerprints with the files in your checkout. On the owner's machine, `python judge/check_kiro_writes.py --session-root <private-session-directory>` also reconstructs all three receipts directly from the local logs. The receipts are unsigned. The hook's automatic execution remains unverified.

Open [the three write-event pairs](write-event-excerpts.json) to inspect what Kiro wrote. Each pair contains the native tool name, original written text, UTC timestamps and the success flag. The extractor makes paths repository-relative and replaces each private call ID with a short hash so readers can join a call to its result. These unsigned excerpts only include already-shipped file contents. The public command checks the pair, hashes the original write text and compares it with the released file. The private command additionally compares the excerpts with the original event store.
