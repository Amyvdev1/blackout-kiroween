---
inclusion: always
---

# BLACKOUT — Structure

## Where things live
| Path | Contents |
|---|---|
| `blackout/` | Python recovery engine: `engine.py` (candidate search), `db.py` (SQLite primitives, drain), `fixture.py`, `worker.py`, `service.py`, `audit.py`, `inspection.py` |
| `scenarios/` | Python counterfactuals: `already_delivered.py`, `lost_ack.py`, `seeded_drill.py`, `server_restore.py` |
| `tests/` | Python `unittest` suite for the engine and scenarios |
| `comparison/` | Independent read-only SQL checks of the same decisions |
| `exhibit/` | Pages, browser engines, bundled evidence and Node checks |
| `exhibit/vendor/` | Vendored sql.js (`sql-asm.js`) and its licence |
| `.kiro/specs/<feature>/` | `requirements.md` (EARS, `### R-…` IDs), `design.md`, `tasks.md`, plus dated `baseline.md` / `results.md` |
| `.kiro/steering/` | These steering documents |
| `.kiro/hooks/` | Hooks that run checks on save or after a task |
| `.kiro/evidence/` | Captured runs: spec-trace demonstration, steering check, hook observations |

## Which file owns which verdict
| Verdict | Owner | Checked by |
|---|---|---|
| Recovery candidate acceptable / rejected / incomplete (Python) | `blackout/engine.py` | `tests/`, `comparison/` |
| Browser payment-lab plan verdict | `exhibit/live-engine.js` | `exhibit/check-live-parity.cjs`, `check-live-sweep.cjs` |
| Server restore acceptance | `exhibit/server-engine.js` | `exhibit/check-server-engine.cjs` |
| Cross-service incident decision | `exhibit/incident-engine.js`, `incident-replay.js` | `exhibit/check-incident-replay.cjs` |
| Pasted-answer claim review | `exhibit/answer-checks.js` | `exhibit/check-answer-claims.cjs` |
| Household filing deadline and county coverage | `exhibit/verify-deadline.js` `resolve()` | `exhibit/check-intake.cjs` |
| Application intake (receipt) | `exhibit/verify-receiver.js` `inspect()` → `exhibit/verify-case.js` `intakeVerdict()` | `exhibit/check-intake.cjs`, `check-verify-ui.cjs` |
| Approval (decision on the application) | `exhibit/verify-case.js` `approvalVerdict()` | `exhibit/check-intake.cjs` |
| Replay match / mismatch | `exhibit/verify-case.js` `replay()` | `exhibit/check-intake.cjs`, `check-verify-ui.cjs` |
| Which run may render (staleness) | `exhibit/verify-case.js` `createRunGate()`, used by `exhibit/verify.js` | `exhibit/check-verify-ui.cjs` |

A page script only displays verdicts. It never decides one. If a new verdict is needed, give it one owner here first.

## Ownership in the current pass
Kiro owns `.kiro/**`, `exhibit/verify*.js`, `exhibit/*intake*`, `exhibit/check-spec-trace.cjs` and
`.github/workflows/verify.yml`. Codex owns `README.md`, `exhibit/index.html`, `exhibit/answers.html`,
`exhibit/cases.html` and `presentation/`. Amy approves every push, merge, publication and submission.
