"""SQLite primitives. Effects are local rows, never external payments."""
from __future__ import annotations

from contextlib import closing, contextmanager
import hashlib
import os
import re
import sqlite3
from pathlib import Path
from urllib.parse import quote_from_bytes

VERSION = 2
FILES = ("ledger.sqlite", "executor.sqlite", "receiver.sqlite")
ID_RE = re.compile(r"[A-Za-z0-9_:-]{1,64}\Z")


@contextmanager
def transaction(path: Path):
    """Commit or roll back the transaction, then release its file handle."""
    with closing(sqlite3.connect(path)) as connection, connection:
        yield connection


def readonly(path: Path) -> sqlite3.Connection:
    path = Path(path).resolve()
    if not path.is_file():
        raise ValueError(f"Missing database: {path.name}")
    # Build a local SQLite URI without importing urllib.request in each short-lived worker.
    # Let pathlib retain platform-specific handling for network shares and device paths.
    filename = path.as_posix()
    if filename.startswith("//"):
        uri = path.as_uri()
    else:
        encoded = quote_from_bytes(os.fsencode(filename), safe="/:")
        uri = ("file:///" if path.drive else "file://") + encoded
    connection = sqlite3.connect(uri + "?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA query_only=ON")
    return connection


def digest(path: Path) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as source:
        for block in iter(lambda: source.read(65536), b""):
            h.update(block)
    return h.hexdigest()


def backup(source: Path, destination: Path) -> None:
    """Use SQLite's backup API, not a raw copy of a potentially active WAL file."""
    destination = Path(destination)
    if destination.exists():
        raise ValueError("Backup destination already exists")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with closing(readonly(source)) as src, closing(sqlite3.connect(destination)) as dst:
        src.backup(dst)


def validate_operation(id: str, amount_cents: int, payee: str, currency: str = "USD") -> None:
    if not isinstance(id, str) or not ID_RE.fullmatch(id):
        raise ValueError("ID must contain 1-64 ASCII letters, digits, colons, hyphens or underscores")
    if type(amount_cents) is not int or not 0 < amount_cents <= 10**12:
        raise ValueError("amount_cents must be a positive integer no greater than 10**12")
    if not isinstance(payee, str) or not payee.strip() or len(payee) > 64:
        raise ValueError("payee must be a nonempty string of at most 64 characters")
    if not isinstance(currency, str) or not re.fullmatch(r"[A-Z]{3}", currency):
        raise ValueError("currency must contain three uppercase ASCII letters")


def initialize(path: Path, kind: str) -> None:
    schemas = {
        "ledger": "CREATE TABLE operations (id TEXT PRIMARY KEY, amount_cents INTEGER NOT NULL CHECK(amount_cents>0), payee TEXT NOT NULL, currency TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('cancelled','authorized')))",
        "executor": "CREATE TABLE jobs (id TEXT PRIMARY KEY, amount_cents INTEGER NOT NULL CHECK(amount_cents>0), payee TEXT NOT NULL, currency TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('pending','cancelled','done')))",
        "receiver": "CREATE TABLE receipts (id TEXT PRIMARY KEY, amount_cents INTEGER NOT NULL CHECK(amount_cents>0), payee TEXT NOT NULL, currency TEXT NOT NULL)",
    }
    if path.exists():
        raise ValueError("Database already exists")
    path.parent.mkdir(parents=True, exist_ok=True)
    with transaction(path) as con:
        con.execute(schemas[kind])
        con.execute(f"PRAGMA user_version={VERSION}")


def read_table(path: Path, table: str) -> list[dict]:
    if table not in {"operations", "jobs", "receipts"}:
        raise ValueError("Unsupported table")
    con = readonly(path)
    try:
        if con.execute("PRAGMA user_version").fetchone()[0] != VERSION:
            raise ValueError("Incompatible schema version")
        if con.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise ValueError("SQLite integrity check failed")
        required = {"id": "TEXT", "amount_cents": "INTEGER", "payee": "TEXT", "currency": "TEXT"}
        if table != "receipts":
            required["state"] = "TEXT"
        schema = con.execute(f"PRAGMA table_info({table})").fetchall()
        columns = {column[1]: column[2].upper() for column in schema}
        if columns != required:
            raise ValueError("Incompatible table schema")
        if [column[1] for column in schema if column[5]] != ["id"]:
            raise ValueError("Operation ID must be the sole primary key")
        if any(not column[3] for column in schema if column[1] != "id"):
            raise ValueError("Required payload columns must be NOT NULL")
        rows = [dict(row) for row in con.execute(f"SELECT * FROM {table} ORDER BY id")]
        for row in rows:
            validate_operation(row["id"], row["amount_cents"], row["payee"], row["currency"])
            allowed_states = {"cancelled", "authorized"} if table == "operations" else {"pending", "cancelled", "done"}
            if table != "receipts" and (not isinstance(row["state"], str) or row["state"] not in allowed_states):
                raise ValueError("Invalid persisted operation state")
        return rows
    finally:
        con.close()


def snapshot(instance: Path) -> dict:
    instance = Path(instance)
    return {
        "ledger": read_table(instance / FILES[0], "operations"),
        "jobs": read_table(instance / FILES[1], "jobs"),
        "receipts": read_table(instance / FILES[2], "receipts"),
    }


def post_operation(instance: Path, *, id: str, amount_cents: int, payee: str, currency: str = "USD") -> dict:
    validate_operation(id, amount_cents, payee, currency)
    instance = Path(instance)
    # Validate files before a write connection could accidentally create one.
    read_table(instance / FILES[0], "operations")
    read_table(instance / FILES[1], "jobs")
    con = sqlite3.connect(instance / FILES[0])
    con.row_factory = sqlite3.Row
    try:
        con.execute("ATTACH DATABASE ? AS queue", (str(instance / FILES[1]),))
        con.execute("BEGIN IMMEDIATE")
        existing = con.execute("SELECT * FROM main.operations WHERE id=?", (id,)).fetchone()
        if existing is not None:
            if (existing["amount_cents"], existing["payee"], existing["currency"]) != (amount_cents, payee, currency):
                raise ValueError("Conflicting payload for existing operation ID")
            con.commit()
            return {"created": False, "id": id, "state": existing["state"]}
        values = (id, amount_cents, payee, currency)
        con.execute("INSERT INTO main.operations (id,amount_cents,payee,currency,state) VALUES (?,?,?,?,'authorized')", values)
        con.execute("INSERT INTO queue.jobs (id,amount_cents,payee,currency,state) VALUES (?,?,?,?,'pending')", values)
        con.commit()
        return {"created": True, "id": id, "state": "authorized"}
    except Exception:
        con.rollback()
        raise
    finally:
        con.close()


def drain(instance: Path) -> dict:
    """A materialized executor, intentionally not an automatic ledger repairer.

    Restoring a stale executor can revive a cancelled intent. The SAME worker
    code runs every candidate. This is a declared synthetic architecture, not
    a claim that a correctly designed transactional outbox necessarily fails.
    """
    instance = Path(instance)
    jobs = read_table(instance / FILES[1], "jobs")
    read_table(instance / FILES[2], "receipts")
    processed = 0
    for job in jobs:
        if job["state"] != "pending":
            continue
        payload = (job["id"], job["amount_cents"], job["payee"], job["currency"])
        with transaction(instance / FILES[2]) as receiver:
            old = receiver.execute("SELECT id,amount_cents,payee,currency FROM receipts WHERE id=?", (job["id"],)).fetchone()
            if old is not None and old != payload:
                raise ValueError("Receiver idempotency-key payload conflict")
            if old is None:
                receiver.execute("INSERT INTO receipts (id,amount_cents,payee,currency) VALUES (?,?,?,?)", payload)
                processed += 1
        # Receipt commits first. Repeating after a lost acknowledgement reuses
        # the stable key; no universal exactly-once distributed claim is made.
        with transaction(instance / FILES[1]) as executor:
            executor.execute("UPDATE jobs SET state='done' WHERE id=?", (job["id"],))
    return {"processed": processed}
