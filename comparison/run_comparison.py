"""Run from BLACKOUT with python comparison/run_comparison.py."""
import hashlib
import json
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

from sql_preflight import predict

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from blackout.engine import search
from blackout.fixture import create_fixture


def fingerprint(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def evaluate(directory, variants, *, cancelled_receipt=False):
    manifest_path = create_fixture(directory / "fixture")
    root = manifest_path.parent
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    ledger = next(x for x in manifest["ledger_snapshots"] if x["id"] == "ledger-good")
    manifest["ledger_snapshots"] = [ledger]
    executors = [x for x in manifest["executor_snapshots"] if x["id"] in variants]
    manifest["executor_snapshots"] = executors
    receiver = root / manifest["receiver_snapshot"]["path"]
    if cancelled_receipt:
        cancelled = next(op for op in manifest["contract"]["operations"] if op["state"] == "cancelled")
        with closing(sqlite3.connect(receiver)) as db, db:
            db.execute("INSERT INTO receipts VALUES (:id,:amount_cents,:payee,:currency)", cancelled)
        manifest["receiver_snapshot"]["sha256"] = fingerprint(receiver)
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
    sources = [manifest_path, root / ledger["path"], receiver, *(root / x["path"] for x in executors)]
    initial = [fingerprint(path) for path in sources]
    sql = {}
    for executor in executors:
        for policy in ("run", "off"):
            sql[executor["id"], policy] = predict(
                root / ledger["path"], root / executor["path"], receiver, policy, manifest["contract"]
            )
    report = search(manifest_path, directory / "run")
    if initial != [fingerprint(path) for path in sources]:
        raise RuntimeError("The input evidence changed during comparison")
    return sql, report


def run(base):
    stale, current = "executor-stale", "executor-current"
    # Expectations are fixed from the planted fixture before either approach is scored.
    standard, standard_report = evaluate(base / "standard", [stale, current])
    preexisting, preexisting_report = evaluate(base / "preexisting", [current], cancelled_receipt=True)
    scenarios = [
        ("Stale executor resumes", standard, standard_report, stale, "run", "rejected"),
        ("Current executor disabled", standard, standard_report, current, "off", "incomplete"),
        ("Current executor resumes", standard, standard_report, current, "run", "acceptable"),
        ("Canceled receipt already present, executor disabled", preexisting, preexisting_report, current, "off", "rejected"),
    ]
    candidates = []
    for title, predictions, report, executor, policy, expected in scenarios:
        candidate = next(c for c in report["candidates"] if (c["executor_id"], c["policy"]) == (executor, policy))
        receipt_db = Path(candidate["instance"]) / "receiver.sqlite"
        with closing(sqlite3.connect(receipt_db.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            receipt_ids = [row[0] for row in db.execute("SELECT id FROM receipts ORDER BY id")]
        candidates.append({
            "case": title, "expected": expected, "sql_prediction": predictions[executor, policy],
            "blackout": candidate["status"], "observed_receiver_ids": receipt_ids,
            "restart_probe_passed": candidate["restart_probe"] and candidate["restart_probe"]["ok"],
        })
    only_stale, restricted_report = evaluate(base / "no-current", [stale])
    portfolio = {
        "case": "Current executor absent from inventory",
        "available_choices": len(only_stale),
        "expected": "no_acceptable_candidate",
        "sql_prediction": "acceptable" if "acceptable" in only_stale.values() else "no_acceptable_candidate",
        "blackout": restricted_report["status"],
    }
    totals = {
        method: {
            "correct_candidate_decisions": sum(row[method] == row["expected"] for row in candidates),
            "candidate_decisions": len(candidates),
            "correct_inventory_decisions": int(portfolio[method] == portfolio["expected"]),
            "inventory_decisions": 1,
        }
        for method in ("sql_prediction", "blackout")
    }
    return {"candidate_cases": candidates, "inventory_case": portfolio, "counts": totals}


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="blackout-comparison-") as tmp:
        result = run(Path(tmp))
    print(json.dumps(result, indent=2))
    sys.exit(int(any(
        x["correct_candidate_decisions"] != x["candidate_decisions"]
        or x["correct_inventory_decisions"] != x["inventory_decisions"]
        for x in result["counts"].values()
    )))
