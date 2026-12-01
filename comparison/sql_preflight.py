"""Read-only operator baseline for the documented synthetic queue semantics."""
import sqlite3
from contextlib import closing


def rows(path, query):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        return db.execute(query).fetchall()


def predict(ledger, executor, receiver, policy, contract):
    """Predict a candidate decision from pre-restart evidence, without running a worker."""
    wanted = {op["id"]: (op["amount_cents"], op["payee"], op["currency"], op["state"])
              for op in contract["operations"]}
    recorded = {key: tuple(fields) for key, *fields in rows(
        ledger, "SELECT id, amount_cents, payee, currency, state FROM operations"
    )}
    effects = {key: tuple(fields) for key, *fields in rows(
        receiver, "SELECT id, amount_cents, payee, currency FROM receipts"
    )}
    pending = rows(executor, "SELECT id, amount_cents, payee, currency FROM jobs WHERE state='pending' ORDER BY id")
    authorized = {key: fields[:3] for key, fields in wanted.items() if fields[3] == "authorized"}
    if any(authorized.get(key) != fields for key, fields in effects.items()):
        return "rejected"
    if any(key in recorded and recorded[key] != fields for key, fields in wanted.items()):
        return "rejected"
    if not wanted.keys() <= recorded.keys() or policy == "off":
        return "incomplete"
    for key, *fields in pending:
        if authorized.get(key) != tuple(fields):
            return "rejected"
        effects[key] = tuple(fields)
    return "acceptable" if effects == authorized else "incomplete"
