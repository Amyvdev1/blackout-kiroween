"""Construct invented fixtures. This module is never imported by the planner."""
from __future__ import annotations

import json
from pathlib import Path

from .db import backup, digest, initialize, transaction, validate_operation


def create_fixture(root: Path, *, cancelled_id: str = "T-1", authorized_id: str = "T-2", amount_cents: int = 25000, payee: str = "Acct-A") -> Path:
    root = Path(root).resolve()
    validate_operation(cancelled_id, amount_cents, payee)
    validate_operation(authorized_id, amount_cents, payee)
    if cancelled_id == authorized_id:
        raise ValueError("Cancelled and authorized IDs must differ")
    root.mkdir(parents=True, exist_ok=False)
    snapshots = root / "snapshots"
    snapshots.mkdir()
    source = root / "source"
    source.mkdir()
    ledger = source / "ledger.sqlite"
    executor = source / "executor.sqlite"
    receiver = source / "receiver.sqlite"
    for path, kind in ((ledger, "ledger"), (executor, "executor"), (receiver, "receiver")):
        initialize(path, kind)
    operations = [
        {"id": cancelled_id, "amount_cents": amount_cents, "payee": payee, "currency": "USD", "state": "cancelled"},
        {"id": authorized_id, "amount_cents": amount_cents, "payee": payee, "currency": "USD", "state": "authorized"},
    ]
    with transaction(ledger) as con:
        for op in operations:
            con.execute("INSERT INTO operations VALUES (:id,:amount_cents,:payee,:currency,:state)", op)
    # The stale executor snapshot is captured BEFORE cancellation propagation.
    with transaction(executor) as con:
        for op in operations:
            con.execute("INSERT INTO jobs VALUES (?,?,?,?,'pending')", (op["id"], amount_cents, payee, "USD"))
    backup(executor, snapshots / "executor-stale.sqlite")
    with transaction(executor) as con:
        con.execute("UPDATE jobs SET state='cancelled' WHERE id=?", (cancelled_id,))
    backup(executor, snapshots / "executor-current.sqlite")
    backup(ledger, snapshots / "ledger-good.sqlite")
    backup(receiver, snapshots / "receiver-start.sqlite")
    # These are real SQLite artifacts, not labels selecting canned verdicts.
    backup(ledger, snapshots / "ledger-missing.sqlite")
    with transaction(snapshots / "ledger-missing.sqlite") as con:
        con.execute("DELETE FROM operations WHERE id=?", (authorized_id,))
    backup(ledger, snapshots / "ledger-wrong-payee.sqlite")
    with transaction(snapshots / "ledger-wrong-payee.sqlite") as con:
        wrong_payee = "Other-Account" if payee != "Other-Account" else "Different-Account"
        con.execute("UPDATE operations SET payee=? WHERE id=?", (wrong_payee, authorized_id))
    with transaction(snapshots / "ledger-incompatible.sqlite") as con:
        con.execute("CREATE TABLE old_operations (id TEXT PRIMARY KEY, qty INTEGER)")
        con.execute("PRAGMA user_version=1")

    def entry(name: str, generation: int) -> dict:
        path = snapshots / (name + ".sqlite")
        return {"id": name, "path": path.relative_to(root).as_posix(), "sha256": digest(path), "generation": generation}

    manifest = {
        "format_version": 1,
        "ledger_snapshots": [entry("ledger-good", 2), entry("ledger-missing", 1), entry("ledger-wrong-payee", 3), entry("ledger-incompatible", 1)],
        "executor_snapshots": [entry("executor-stale", 1), entry("executor-current", 2)],
        "receiver_snapshot": entry("receiver-start", 1),
        "contract": {"operations": operations},
    }
    # A held-out audit artifact. Its location is NOT an engine manifest field.
    (root / "reference").mkdir()
    (root / "reference" / "sealed.json").write_text(json.dumps({"format_version": 1, "operations": operations}, indent=2) + "\n", encoding="utf-8")
    manifest_path = root / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest_path
