"""Compare the SQL outage-cutoff check with each restored loopback HTTP service."""
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scenarios.server_restore import run


def require(value, message):
    if not value:
        raise AssertionError(message)


def compare(backup, expected_verdict, directory, sql):
    report = run(backup, base_dir=directory)
    original = directory / "backups" / (backup + ".sqlite")
    before = sha256(original.read_bytes()).hexdigest()
    require(report["source_backup_unchanged"] and before == report["source_backup_sha256"],
            f"{backup}: selected backup changed during Python rehearsal")
    with closing(sqlite3.connect(original.as_uri() + "?mode=ro", uri=True)) as connection:
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA query_only=ON")
        rows = [dict(row) for row in connection.execute(sql)]
    require(sha256(original.read_bytes()).hexdigest() == before, f"{backup}: SQL changed the original backup")
    require({row["verdict"] for row in rows} == {expected_verdict} and report["verdict"] == expected_verdict,
            f"{backup}: SQL and the Python drill must agree with {expected_verdict}: {rows}")
    state = report["http_state"]
    header = {row["section"]: row["observed"] for row in rows if row["section"] != "receipt"}
    require(header == {"schema": state["schema_version"], "checkpoint": state["recovery_point"]},
            f"{backup}: SQL and HTTP metadata disagree")
    receipt_checks = [row for row in rows if row["section"] == "receipt"]
    for finding, key in (("missing", "missing_ids"), ("unexpected", "unexpected_ids"), ("mismatched", "mismatched_ids")):
        ids = sorted(row["item"] for row in receipt_checks if row["finding"] == finding)
        require(ids == report[key], f"{backup}: {finding} receipt IDs differ")
    for row in receipt_checks:
        for key in ("observed", "expected"):
            if row[key] is not None:
                row[key] = json.loads(row[key])
    observed = [{"id": row["item"], **row["observed"]} for row in receipt_checks if row["observed"]]
    require(observed == state["receipts"], f"{backup}: original SQL rows differ from restored HTTP rows")
    return {"backup": backup, "sql": rows[0]["verdict"], "python": report["verdict"], "source_unchanged": True,
            "discrepancies": [row for row in rows if row["finding"] != "match"]}


if __name__ == "__main__":
    query = Path(__file__).with_name("server_preflight.sql").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="blackout-server-comparison-") as folder:
        root = Path(folder).resolve()
        cases = [compare(name, verdict, root / name, query)
                 for name, verdict in (("current", "accepted"), ("wrong-payee", "rejected"), ("older", "incomplete"))]
    print(json.dumps(cases, indent=2))
