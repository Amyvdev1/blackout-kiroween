# Kiro handoff, December 3 (branch `final/dec03`, base `3f8010c`)

Point-in-time record, 2026-12-03. Nothing was pushed, merged or deployed. The branch is ready for Codex.

## Commits on `final/dec03` (oldest first)
| Commit | What | IDs |
|---|---|---|
| `878c96b` | The `invariant-properties` spec: requirements, design, tasks | PBT-independence, PBT-retry, PBT-replay, PBT-approval |
| `c9a0b3a` | `exhibit/check-properties.cjs` (seeded generator, 300 cases per property, shrinking) and its registration in `check-spec-trace.cjs` | the four PBT IDs |
| `c8d44c3` | `.kiro/evidence/pbt-fail-pass.md`: three seeded bugs caught, then the passing run | PBT-replay, PBT-retry, PBT-independence |
| `c7c39f0` | Property check added to the CI workflow and `review/run_checks.py`; README and `check_readme_reproduce.py` updated from 30 IDs to 34 IDs in 4 specs | the four PBT IDs |
| `2a3dae2` | `.kiro/evidence/sessions/` (two indexes and a README) | not requirement-specific |
| `63cf97d` | `.kiro/evidence/README.md` finder table and `WRITEUP-FACTS.md` | not requirement-specific |
| `09ab916` | Tasks marked done after the checks passed; session index refreshed | the four PBT IDs |

`2a3dae2` and `63cf97d` were not made by me. Both appeared on the branch while I was working, with different messages, and
contain the files I had written (author name Amyvdev1, as for every commit here). Their content matches my files at that
time. This file's own commit follows `09ab916`.

## Checks (Windows, Node 24, Edge via Playwright from a folder outside the repository)
- `node exhibit/check-properties.cjs`: PASS, 4 properties, 300 cases each, seed 20261203.
- `node exhibit/check-spec-trace.cjs`: "SPEC TRACE PASS: all 34 requirement IDs in 4 spec(s) ...".
- `python review/run_checks.py`: exit 0, **36 commands, 36 PASS, 0 FAIL**. That is the 34 earlier commands plus
  `review/check_readme_reproduce.py` and `exhibit/check-properties.cjs`. Every browser and portfolio check ran,
  including `judge/check-general-review.cjs` with its live lookup.
- `review/check-output.txt` was **not** updated. `run_checks.py` rewrites it, and I restored the reviewed copy with
  `git checkout`. Codex should regenerate it if the new transcript is wanted in the repository.
- Failure demonstration: `.kiro/evidence/pbt-fail-pass.md` (3 of 3 seeded bugs caught, each with seed and shrunk input).

## Skipped, and why
Nothing in the order was skipped.

## Session evidence
Exists, with limits. `.kiro/evidence/sessions/` holds two indexes of Kiro's native file writes derived from its local
session logs (172 writes in the December 1 session, 28 in the December 2 to 3 session at the time of export). They are
not transcripts and omit prompts, replies, contents and paths. Changes made through shell commands are not in them.
`sessions/README.md` lists what is missing.

## For Codex
- **Stale counts that say 30 requirements in 3 specs** (the trace now reports 34 in 4): `judge/devpost-draft.md`
  (line 29) and the film narration and captions, `presentation/BLACKOUT-recovery-drill.vtt` and
  `review/BLACKOUT-recovery-drill.vtt` ("thirty requirements across three specs", about 1:26). I did not change the
  film or the draft. The README was updated.
- `.kiro/evidence/WRITEUP-FACTS.md` is the fact list for the Kiro section. Hooks: two configured, commands ran
  manually, no automatic run captured. MCP, custom agents and powers: not used.
- Left alone: the existing uncommitted worktree files (`exhibit/check-server-ui.cjs`, untracked `judge/` and
  `presentation/` files).
