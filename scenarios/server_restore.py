"""Restore a synthetic loopback HTTP service from one of three SQLite backups."""
from __future__ import annotations

import argparse
import http.client
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
from contextlib import closing, contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from blackout.db import backup as copy_database, digest, transaction, validate_operation


class Receipt(NamedTuple):
    id: str
    amount_cents: int
    payee: str
    currency: str


# Independent reference for the outage point, held outside every backup.
CONTRACT = (Receipt("T-12", 1800, "Elm Press", "USD"),
            Receipt("T-47", 9317, "Harbor Studio", "USD"))
PROBE = Receipt("ACK-47", 125, "Elm Press", "USD")
SCHEMA_VERSION = 2
RECOVERY_POINT = 100
CHECKPOINT_STEP = 10
BACKUPS = ("current", "wrong-payee", "older")


def _initialize(db):
    with transaction(db) as con:
        con.executescript("""
            CREATE TABLE receipts (id TEXT PRIMARY KEY, amount_cents INTEGER NOT NULL,
                                   payee TEXT NOT NULL, currency TEXT NOT NULL);
            CREATE TABLE recovery (sequence INTEGER NOT NULL);
            INSERT INTO recovery VALUES (80);
            PRAGMA user_version=2;
        """)


def _state(con):
    rows = [Receipt(*row)._asdict() for row in con.execute(
        "SELECT id, amount_cents, payee, currency FROM receipts ORDER BY id")]
    return {"pid": os.getpid(), "schema_version": con.execute("PRAGMA user_version").fetchone()[0],
            "recovery_point": con.execute("SELECT sequence FROM recovery").fetchone()[0],
            "receipts": rows}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def _reply(self, status, result):
        body = json.dumps(result).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path not in ("/health", "/state"):
            return self._reply(404, {"error": "unknown route"})
        with closing(sqlite3.connect(self.server.database)) as con:
            result = _state(con)
        if self.path == "/health":
            result.pop("receipts")
            result["ready"] = True
        self._reply(200, result)

    def do_POST(self):
        if self.path not in ("/receipts", "/probe/drop-confirmation"):
            return self._reply(404, {"error": "unknown route"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= 2048:
                raise ValueError("invalid request length")
            data = json.loads(self.rfile.read(size))
            receipt = Receipt(**data)
            validate_operation(*receipt)
            if self.path == "/probe/drop-confirmation" and receipt != PROBE:
                raise ValueError("fault is reserved for the synthetic probe")
        except (TypeError, ValueError) as exc:
            return self._reply(400, {"error": str(exc)})
        with transaction(self.server.database) as con:
            con.execute("BEGIN IMMEDIATE")
            existing = con.execute("SELECT id,amount_cents,payee,currency FROM receipts WHERE id=?",
                                   (receipt.id,)).fetchone()
            if existing is None:
                con.execute("INSERT INTO receipts VALUES (?,?,?,?)", receipt)
                con.execute("UPDATE recovery SET sequence=sequence+?", (CHECKPOINT_STEP,))
        if existing is not None and existing != receipt:
            return self._reply(409, {"error": "idempotency key conflict"})
        if self.path == "/probe/drop-confirmation":
            # The transaction has committed. End this HTTP connection without a status line.
            self.close_connection = True
            return
        self._reply(201 if existing is None else 200, {"created": existing is None, "id": receipt.id})


def _serve(db, ready_file):
    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        server.database = db
        pending = ready_file.with_suffix(".tmp")
        pending.write_text(str(server.server_port), encoding="ascii")
        pending.replace(ready_file)
        server.serve_forever()


def _request(port, method, path, payload=None):
    body = json.dumps(payload).encode() if payload is not None else None
    with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=5)) as client:
        client.request(method, path, body, headers={"Content-Type": "application/json"})
        response = client.getresponse()
        return response.status, json.loads(response.read())


@contextmanager
def _server(db, ready_file):
    with subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "--serve", str(db),
                           str(ready_file)], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                          stderr=subprocess.PIPE, text=True) as child:
        try:
            deadline = time.monotonic() + 15
            while True:
                if child.poll() is not None:
                    raise RuntimeError("Service startup failed: " + child.stderr.read())
                try:
                    port = int(ready_file.read_text(encoding="ascii"))
                    break
                except (FileNotFoundError, PermissionError):
                    # On Windows the new marker may briefly be locked during publication.
                    pass
                if time.monotonic() >= deadline:
                    raise TimeoutError("Service readiness timed out")
                time.sleep(.01)
            status, health = _request(port, "GET", "/health")
            if status != 200 or health.get("ready") is not True or health["pid"] != child.pid:
                raise RuntimeError("Service readiness did not match the spawned process")
            yield port, health
        finally:
            if child.poll() is None:
                child.terminate()
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait(timeout=5)


def _read_state(port):
    status, state = _request(port, "GET", "/state")
    if status != 200:
        raise RuntimeError("Could not read restored service state")
    return state


def _lost_confirmation(port):
    try:
        _request(port, "POST", "/probe/drop-confirmation", PROBE._asdict())
    except http.client.RemoteDisconnected:
        return True
    return False


def _retry(port, expected_rows):
    before = _read_state(port)
    payload = PROBE._asdict()
    retry_status, result = _request(port, "POST", "/receipts", payload)
    repeated = _read_state(port)
    conflict_status, _ = _request(port, "POST", "/receipts", {**payload, "amount_cents": PROBE.amount_cents+1})
    after_conflict = _read_state(port)
    rows_match = all(state["receipts"] == expected_rows and state["recovery_point"] == RECOVERY_POINT + CHECKPOINT_STEP
                     for state in (before, repeated, after_conflict))
    return {"receipts_after_restart": before["receipts"], "receipts_after_retry": repeated["receipts"],
            "receipts_after_conflict": after_conflict["receipts"], "retry_http_status": retry_status,
            "retry_created": result.get("created"), "conflict_http_status": conflict_status,
            "passed": rows_match and retry_status == 200 and result.get("created") is False
                      and conflict_status == 409}


def run(backup="current", *, base_dir=None):
    if backup not in BACKUPS:
        raise ValueError("Unsupported backup")
    if base_dir is None:
        with tempfile.TemporaryDirectory(prefix="blackout-http-") as folder:
            return run(backup, base_dir=Path(folder))
    root = Path(base_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    if any(root.iterdir()):
        raise ValueError("Server restore output directory must be empty")
    source = root / "source.sqlite"
    archives = root / "backups"
    archives.mkdir()
    _initialize(source)
    with _server(source, root / "initial.ready") as (port, initial):
        for receipt, point in zip(CONTRACT, ("older", "current")):
            status, _ = _request(port, "POST", "/receipts", receipt._asdict())
            if status != 201:
                raise RuntimeError("Could not seed synthetic source service")
            copy_database(source, archives / (point + ".sqlite"))
        source_state = _read_state(port)
    copy_database(archives / "current.sqlite", archives / "wrong-payee.sqlite")
    with transaction(archives / "wrong-payee.sqlite") as con:
        con.execute("UPDATE receipts SET payee=? WHERE id=?", ("Harbor Supply", CONTRACT[-1].id))
    selected = archives / (backup + ".sqlite")
    before_hash = digest(selected)
    restored = root / "restored" / "service.sqlite"
    copy_database(selected, restored)
    contract = [entry._asdict() for entry in CONTRACT]
    expected = {row["id"]: row for row in contract}
    probe = None
    with _server(restored, root / "restored.ready") as (port, health):
        state = _read_state(port)
        actual = {row["id"]: row for row in state["receipts"]}
        missing = sorted(expected.keys() - actual.keys())
        extra = sorted(actual.keys() - expected.keys())
        mismatched = sorted(key for key in expected.keys() & actual.keys() if expected[key] != actual[key])
        schema = state["schema_version"] == SCHEMA_VERSION
        point = state["recovery_point"] == RECOVERY_POINT
        if extra or mismatched or not schema or state["recovery_point"] > RECOVERY_POINT:
            verdict = "rejected"
        elif missing or not point:
            verdict = "incomplete"
        else:
            verdict = "accepted"
            probe = {"lost_confirmation_observed": _lost_confirmation(port)}
    if probe is not None:
        with _server(restored, root / "restarted.ready") as (port, restarted):
            probe.update(_retry(port, sorted([*contract, PROBE._asdict()], key=lambda row: row["id"])))
            probe["restarted_service"] = restarted
            probe["passed"] = (probe["passed"] and probe["lost_confirmation_observed"]
                               and restarted["pid"] != health["pid"])
        if not probe["passed"]:
            verdict = "rejected"
    unchanged = digest(selected) == before_hash
    if not unchanged or source_state["receipts"] != contract or health["pid"] == initial["pid"]:
        verdict = "rejected"
    return {"backup": backup, "verdict": verdict, "contract": contract, "expected_schema": SCHEMA_VERSION,
            "expected_recovery_point": RECOVERY_POINT, "initial_service": initial,
            "source_before_outage": source_state, "restored_service": health, "http_state": state,
            "matching_schema": schema, "matching_recovery_point": point, "missing_ids": missing,
            "unexpected_ids": extra, "mismatched_ids": mismatched, "source_backup_sha256": before_hash,
            "source_backup_unchanged": unchanged, "probe": probe}


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "--serve":
        _serve(Path(sys.argv[2]), Path(sys.argv[3]))
    else:
        parser = argparse.ArgumentParser(description=__doc__)
        parser.add_argument("--backup", choices=BACKUPS, default="current")
        outcome = run(parser.parse_args().backup)
        print(json.dumps(outcome, indent=2))
        raise SystemExit(0 if outcome["verdict"] == "accepted" else 1)
