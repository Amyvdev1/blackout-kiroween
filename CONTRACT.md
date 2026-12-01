# BLACKOUT review kit — executable contract

The engine runs a local synthetic recovery exercise using Python 3.12+ and SQLite. The interactive browser exhibit replays the resulting evidence. All effects are SQLite rows in a local receiver. The engine runs without third-party dependencies, external APIs, payment services, Docker or a VM. Its process and filesystem separation assumes trusted code.

## Public Python interface

- `from blackout.fixture import create_fixture`
- `create_fixture(root: Path, *, cancelled_id='T-1', authorized_id='T-2', amount_cents=25000, payee='Acct-A') -> Path`: creates a new fixture directory and returns `root / 'manifest.json'`.
- `from blackout.engine import search`
- `search(manifest_path: Path, output_dir: Path) -> dict`: creates a NEW output directory, enumerates real ledger/executor snapshot pairs and both `run` and `off` policies, executes candidates in separate processes/directories, verifies them, and writes `report.json`. It must not reuse an existing output directory.
- report keys: `status` (`'acceptable'` or `'no_acceptable_candidate'`), `selected_instance` (absolute path string or None), `candidates` (list of dicts). Each candidate has `id`, `ledger_id`, `executor_id`, `policy`, `status` (`acceptable`, `rejected`, `incomplete`), `data_status` (`complete`, `partial`, `invalid`, `incompatible`, `unknown`), `reasons` (strings), `instance` (path or None), `effects` (list of receipt dicts), `restart_probe` (dict or None).
- Snapshot IDs: ledger `ledger-good`, `ledger-missing`, `ledger-wrong-payee`, `ledger-incompatible`; executor `executor-stale`, `executor-current`.
- Manifest keys: `format_version:1`, `ledger_snapshots` and `executor_snapshots` arrays of `{id,path,sha256,generation}`. Paths are relative to fixture root. `receiver_snapshot` has same shape. `contract` contains `operations`: array of `{id,amount_cents,payee,currency,state}` with state `cancelled` or `authorized`. Contract is public required input; it is not silently inferred from arbitrary databases. `reference/sealed.json` is independent final evaluation data, not an engine input and never a source of restored rows.
- Live instance files: `ledger.sqlite`, `executor.sqlite`, `receiver.sqlite`.
- `from blackout.process import ServiceClient`
- `with ServiceClient(instance_path) as client`: starts a real long-lived subprocess. `.pid` exposes child PID. `.request(action: str, **payload) -> dict`: raises `RuntimeError` on protocol/application errors; `.close()` shuts it down. Supported actions:
  - `health` -> `{pid, state:'ready'}`
  - `post`, with `id`, `amount_cents`, `payee`, optional `currency='USD'` -> `{created:bool, id, state}`. Same ID + same payload does not create another operation/job; conflicting payload rejects. A cancelled ID cannot be reactivated.
  - `drain` -> `{processed:int}`. Worker consumes actual durable executor state and writes receiver receipts. It deliberately does not independently repair old executor state from the ledger; mismatched backup recovery is what the lab demonstrates.
  - `snapshot` -> `{ledger:[...],jobs:[...],receipts:[...]}`. Ledger table `operations`, executor table `jobs`, receiver table `receipts`; IDs are column `id`, receiver has `effect_count` not needed: one receipt row equals one synthetic effect. All rows carry `id,amount_cents,payee,currency`; ledger also `state`, jobs also `state` (`pending`,`cancelled`,`done`).
  - `shutdown` -> `{state:'stopped'}`
- `from blackout.audit import audit_sealed`
- `audit_sealed(instance_path: Path, reference_path: Path) -> dict` reads the ledger and receiver against the sealed historical operations. `missing` and `mismatches` identify ledger findings. `missing_receipts`, `mismatched_receipts` and `cancelled_receipts` identify receiver findings. Each list contains sorted operation IDs. `ok` is true when every list is empty. Legitimate later operations fall outside the historical reference. The regression suite also checks that the evidence files retain their hashes across an audit.

The historical reference must have integer `format_version=1` and 1–100 well-formed operations with distinct IDs and valid payloads/states. Empty, malformed and duplicate references raise `ValueError`, never an empty-evidence approval. This validates reference structure, not authority or scope completeness.

Operation IDs permit 1–64 ASCII letters, digits, underscores, hyphens, and colons; they are SQL values, never path components. Snapshot IDs permit the same set except colons. Amounts must be positive integer cents at most `10**12` (not booleans, floats or strings); payees are nonblank strings at most 64 characters; currencies are three uppercase ASCII letters.

`search.status=acceptable` means the public contract and runtime probe passed, not that a sealed audit was performed. Reports explicitly say `acceptance_scope=public_contract_and_runtime_probe_only` and `independent_sealed_audit=not_performed_by_search`; candidate `inputs` record source SHA-256 values. The `demo` CLI additionally requires the independent historical audit to pass before returning exit code 0.

Compatible SQLite tables require the declared TEXT/INTEGER columns, `id` as the sole primary key, and NOT NULL payload/state columns. Persisted payloads and states are validated. Duplicate ledger IDs and receipt IDs are rejected explicitly, not collapsed into success by a dictionary lookup.

After a transport timeout, EOF, or invalid protocol response, `ServiceClient` terminates the child and cannot accept another request on that transport. The action outcome is unknown: no automatic retry and no late reply may be attributed to a later action. Application-level errors such as conflicting payloads do not by themselves close a healthy transport.

## Required observable behavior

1. `ledger-good` + `executor-stale` + run: actual C receipt and actual P receipt, rejected.
2. `ledger-good` + `executor-current` + off: no P work completed, incomplete, never accepted just because C did not run.
3. `ledger-good` + `executor-current` + run: C has no receipt; P has one receipt; accepted only after restart/persistence/idempotence probe passes. Winning instance remains on disk, can be started as a live process, and has P's real receipt.
4. Remove the current executor snapshot from manifest OR delete its actual file: no acceptable candidate, selected_instance=None. An earlier report/instance cannot substitute for a removed input.
5. Stale-only, missing-only, wrong-payee-only, incompatible-only, and empty candidate sets do not generate acceptable instances.
6. On selected instance post T-3, drain, close process, start a different PID, post T-3 again, drain: exactly one ledger T-3 row and one receiver T-3 row; C still absent, P still present.
7. Engine accepts new identifiers, recipients and integer amounts; no branch may special-case T-1/T-2.
8. Original backups and sealed reference are not modified. Engine still works if sealed reference is removed; an independent audit must fail if the expected historical record is actually missing.
9. Tampered hashes, path escapes, invalid formats, and unsafe output reuse are rejected or produce non-acceptable results. Missing evidence is not approval. A matching hash is consistency evidence, not proof of source authority or malware cleanliness.
10. Search is exhaustive ONLY over manifest pairs and run/off policies. Selection among acceptable candidates uses greatest documented ledger/executor generation, then stable IDs; no universal optimal recovery claim.

## Scope and honesty

New writes used by the internal restart probe occur in a clone, not in the historical cutoff's missing-row count. The judge's independent new-write test also operates the selected instance itself. Each candidate gets a fresh copy of the same initial receiver snapshot, never a shared receiver. The [README](README.md#how-kiro-contributed) records Kiro’s contribution to the already-delivered scenario and links to its specification and tests.
