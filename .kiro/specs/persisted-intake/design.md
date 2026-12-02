# Persisted intake receipt and independent deadline check — Design

## Data flow

```
 controls (verify.html)                                   verify.js: inputs(), syncSentence()
   │  day · packet · claim · county        receiver interruption · wording
   ▼                                        ▼
 ┌───────────────────────────┐          ┌──────────────────────────────────────────────┐
 │ 1. SOURCE PACKET → DEADLINE│          │ 2. BROWSER SQLITE RECEIVER → FRESH READ → INTAKE│
 │ verify-deadline.js         │          │ verify-receiver.js  create(SQL)              │
 │  NOTICES, PACKETS          │          │  submit()  BEGIN · INSERT · [COMMIT] · export │
 │  resolve({asOf, packet,    │          │  inspect() reopen bytes as a new database,    │
 │    claimed, county})       │          │            query (case_id, application_id)   │
 │  → deadline verdict,       │          │ verify-case.js  intakeVerdict(), approvalVerdict()│
 │    coverage, programDate   │          │  → intake verdict, approval verdict           │
 └─────────────┬─────────────┘          └───────────────────────┬──────────────────────┘
               │   neither box receives the other's inputs (R-independence)
               ▼                                                ▼
          verify-case.js  assess(): correction() · buildRecord() → record + checksum
               │                                     │
               ▼                                     ▼
        verify.js render()                3. EXPORT → FRESH DATABASE → REPLAY
        (gated by createRunGate)          download → saved JSON → verify-case.js replay():
                                          checksum check, assess(saved.inputs) in a new
                                          database, field-by-field comparison
```

## 1. Source packet → deadline resolver — `exhibit/verify-deadline.js`

- `NOTICES`: three dated notices (March 6 reminder, March 7 Individual Assistance extension, March 11 Public
  Assistance notice), each with issuer, publication date, link, quoted excerpts, `counties` (or `null` when the notice
  names none) and `replaces`. `PACKETS` selects which notices a run may use. `packetFingerprint()` hashes the packet.
- `resolve({asOf, packet, claimed, county})`:
  1. available = packet notices with `published <= asOf` (no later evidence);
  2. household notices = program `individual`; Public Assistance notices are kept only as `not-applicable` (R-program);
  3. governing notice = the household notice no other available household notice `replaces`;
  4. coverage = read from the governing notice only: `listed`, `unlisted`, or `not-itemized` (no counties named);
  5. only `listed` can yield supported / outdated / unsupported. `unlisted` and `not-itemized` yield
     `coverage-unverified` whichever date is claimed (R-nocounties, R-county);
  6. `programDate` = the governing notice's published date and notice, returned separately so it stays visible beside
     an unconfirmed household verdict; `null` when no household notice governs.
  Missing evidence names a notice available on or before the simulated day, never a later one. No county is special-cased.

## 2. Browser SQLite receiver → fresh read → intake verdict — `exhibit/verify-receiver.js`, `exhibit/verify-case.js`

    intake(case_id, application_id, draft_sha256, receipt_ref, PRIMARY KEY (case_id, application_id))
    decision(case_id, application_id, outcome, PRIMARY KEY (case_id, application_id))

- `create(SQL)` wraps the bundled sql.js (`vendor/sql-asm.js`).
- `submit({caseId, application, draft, interruption, image})`: `BEGIN; INSERT … ON CONFLICT DO NOTHING`, then
  `before-commit` throws with the transaction open (no ROLLBACK, as a crashed receiver could not issue one) or
  `after-commit` runs `COMMIT` and then loses the acknowledgment. `export()` closes the connection and returns bytes.
  Both interruptions return the same applicant-visible `TIMEOUT` (R-commit). The conflict guard and primary key make
  a resubmission return `created=false` (R-retry).
- `inspect(image, {caseId, application})`: checks the SQLite header, opens the bytes as a **new** database, and returns
  matching rows, other applications, decision rows, total rows and the image hash. Anything unreadable is
  `available:false` (R-match).
- `decide()` writes a decision row; only tests use it. Nothing in the page writes one.
- `verify-case.js` `buildReceiver()` produces the four judge states (`draft` = before commit, `match` = after commit,
  `other` = another applicant's committed receipt plus this one interrupted, `unavailable` = no database).
  `intakeVerdict(observation, draftSha256)` → received only for a matching row with the same draft fingerprint
  (R-commit, R-match). `approvalVerdict(observation, wording)` → approval unconfirmed unless a decision row exists,
  naming the missing decision (R-approval).

## 3. Export → fresh database → replay — `exhibit/verify-case.js`, `exhibit/verify-hash.js`

- `assess(inputs, {SQL})` runs boxes 1 and 2 independently, then `correction()` (one plain-language sentence per
  finding, each with an evidence link) and `buildRecord()`.
- Record format `blackout-verify-replay-1`: `snapshot`, `packet_sha256`, `inputs`, `applicant`, `receipt`, `observed`
  (rows read, retry result, image bytes and sha256), `verdicts` (the deadline verdict includes `coverage` and
  `program_date`), `correction`, and `checksum = sha256(canonical(everything except checksum and engine))`.
  Verdict, correction and export are built from one `resolve()` result, so they agree (R-agree).
- `replay(saved, {SQL})`: recomputes the checksum, runs `assess(saved.inputs)` in a fresh database, and lists every
  differing field. It never returns the saved verdict (R-replay).
- `verify-hash.js`: `sha256()` and key-sorted `canonical()`, with no WebCrypto, so replay works on `file://`.

## Page wiring and freshness — `exhibit/verify.js`

- `syncSentence()` writes the claimed date, the wording and the case-header county (`#case-county`) synchronously on
  every control change, on reset and at load. It never waits for a run (R-header).
- `run()` takes a token from `createRunGate()`, calls `markStale()` (disables the download, marks `#findings` stale and
  busy), awaits `assess()`, and renders only if its token is still current. Reset invalidates in-flight runs (R-stale).
- `render()` shows the deadline verdict, the published program date (`#program-date`), coverage (`#coverage-line`),
  quoted notices, intake and approval, the receiver rows read, and the correction.
- `sql()` starts the engine once. If it cannot start, intake is unconfirmed with reason `engine-unavailable`, and the
  deadline check still works because it needs no database.
- The page keeps the original element IDs, option values and single `<summary>` (R-compat), and the scope labels (R-scope).

## Requirement → check

`exhibit/check-spec-trace.cjs` maps every `### R-…` ID to the tagged assertions that carry it and fails on a gap or
an unknown ID. The engine checks are in `exhibit/check-intake.cjs` and the browser checks in
`exhibit/check-verify-ui.cjs`. `tasks.md` names the test for each task.
