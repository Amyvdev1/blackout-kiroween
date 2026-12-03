---
inclusion: always
---

# BLACKOUT — Technology

## Stack
- **Recovery engine:** Python 3.12+ standard library and SQLite (`blackout/`). No third-party Python packages.
- **Browser:** plain scripts and pages in `exhibit/`, no build step. SQLite runs in the page through the vendored
  sql.js build `exhibit/vendor/sql-asm.js`. Hashing uses `exhibit/verify-hash.js` (no WebCrypto), so pages work from `file://`.
- **Checks:** Python `unittest` in `tests/`; Node scripts `exhibit/check-*.cjs`. Browser checks use Playwright with an
  installed Chrome or Edge (`BLACKOUT_TEST_CHROME`). Playwright is a development-only dependency, never a runtime one.

## Runtime rules
- No network calls at runtime. Notice passages are bundled, dated and attributed; links are for the reader.
- Synthetic identifiers only (for example `DEMO-017`, `CASE-HELENE-NC-DEMO`, `SIM-…`). Validate every input against a
  closed list of options and refuse anything else.

## The evidence rule
**A verdict comes from a fresh read of persisted rows, never from a control label.**
- Write through a real SQLite transaction, serialize the database, close it, reopen the bytes as a new database, and
  query the exact case and application. Only that read can support "received".
- A dropdown value, an in-memory object, a local draft or an earlier result is never evidence of intake.
- An unreadable or unavailable receiver yields **unconfirmed**, with the reason shown.
- Deadline and intake are computed by separate functions that never receive each other's inputs.
- Exports carry their inputs, packet fingerprint and checksum. Replay recomputes them in a fresh database and reports
  each differing field; it never reuses a saved verdict.
- Results are point-in-time observations. Label them so.

## Testing rules
- Every requirement in `.kiro/specs/*/requirements.md` has an ID (`### R-…`). Tag at least one assertion with it:
  `assert.equal(actual, expected, "[R-retry] …")`. `node exhibit/check-spec-trace.cjs` must pass.
- Synchronise with real events (database reads, process exit, a run token). No sleeps to "let things settle".
- When a fix changes an expected result, say so in the spec and the test, and keep the dated record of the old result.
