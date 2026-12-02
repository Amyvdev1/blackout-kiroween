"""Build a portable exhibit by executing the local synthetic recovery challenge."""
import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from blackout.db import FILES, backup, read_table
from blackout.engine import search
from blackout.fixture import create_fixture
from blackout.process import ServiceClient
from scenarios.already_delivered import run as run_already_delivered
from scenarios.lost_ack import run as run_crash_drill


def crash_evidence(root):
    operation_id, cancelled_id, cents = "CRASH-A", "CRASH-C", 9317
    result = run_crash_drill(base_dir=root, authorized_id=operation_id, cancelled_id=cancelled_id,
                             amount_cents=cents, payee="DemoReceiver")
    if result["verdict"] != "PASS":
        raise ValueError("The worker crash drill failed")
    before, killed, after, retry = result["observations"]
    if not killed["worker_exit_code"] or killed["worker_pid"] <= 0:
        raise ValueError("Missing worker termination evidence")
    observations = [
        {"stage": stage, "receipts": row["receiver_receipts_for_P"], "pending": row["pending_jobs_for_P"]}
        for stage, row in (("before-kill", before), ("after-kill", after), ("after-retry", retry))
    ]
    if [(row["receipts"], row["pending"]) for row in observations] != [(1, 1), (1, 1), (1, 0)]:
        raise ValueError("The observed crash boundary or retry has changed")
    instance = root / "instance"
    receipts = read_table(instance / "receiver.sqlite", "receipts")
    expected = {"id": operation_id, "amount_cents": cents, "payee": "DemoReceiver", "currency": "USD"}
    if receipts != [expected] or result["cancelled_receipts"] != 0:
        raise ValueError("The stored receipt does not match the synthetic transfer")
    jobs = {row["id"]: row["state"] for row in read_table(instance / "executor.sqlite", "jobs")}
    if jobs != {operation_id: "done", cancelled_id: "cancelled"}:
        raise ValueError("The persisted queue did not preserve the cancellation and complete the retry")
    return {"operation_id": operation_id, "cancelled_id": cancelled_id, "amount_cents": cents,
            "observations": observations, "cancelled_receipts": result["cancelled_receipts"],
            "verdict": result["verdict"]}


def already_delivered_evidence(root):
    result = run_already_delivered(base_dir=root)
    report = json.loads((root / "recovery" / "report.json").read_text(encoding="utf-8"))
    fixture = root / "fixture"
    manifest = json.loads((fixture / "manifest.json").read_text(encoding="utf-8"))
    ledger_op, = [op for op in manifest["contract"]["operations"] if op["state"] == "cancelled"]
    expected = {key: ledger_op[key] for key in ("id", "amount_cents", "payee", "currency")}
    seeded = read_table(fixture / manifest["receiver_snapshot"]["path"], "receipts")
    if seeded != [expected] or result != {"verdict":"PASS", "cancelled_id":ledger_op["id"],
                                         "receipt_count":1, "acceptable_count":0}:
        raise ValueError("Missing verified pre-outage receipt")
    rows = report["candidates"]
    plans = []
    reason = "cancelled_action_executed:" + expected["id"]
    for row in rows:
        receipts = read_table(Path(row["instance"]) / "receiver.sqlite", "receipts")
        matching = [r for r in receipts if r["id"] == expected["id"]]
        if matching != [expected] or row["status"] != "rejected" or reason not in row["reasons"]:
            raise ValueError("Candidate lacks the persisted receipt and recorded rejection")
        plans.append({"executor": row["executor_id"], "policy": row["policy"], "status": row["status"],
                      "cancelled_receipts": len(matching)})
    required = {(e, p) for e in ("executor-stale", "executor-current") for p in ("run", "off")}
    if len(plans) != 4 or {(p["executor"], p["policy"]) for p in plans} != required or report["selected_candidate"] is not None:
        raise ValueError("The counterfactual must exercise all four plans without selecting a candidate")
    return {"starting_receipt": seeded[0], "acceptable": result["acceptable_count"], "plans": plans}


def restart_evidence(instance, clone, candidate_id, probe):
    """Run a repeatable, inspectable second probe on its own selected-candidate clone."""
    clone.mkdir()
    for filename in FILES:
        backup(instance / filename, clone / filename)
    operation = {"id": "JUDGE-RETRY-01", "amount_cents": 1, "payee": "ProbeReceiver", "currency": "USD"}

    def rows_for_transfer():
        rows = {}
        for database, table in (("ledger", "operations"), ("receiver", "receipts")):
            observed = read_table(clone / (database + ".sqlite"), table)
            rows[database] = [row for row in observed if row["id"] == operation["id"]]
        return rows

    initial = rows_for_transfer()
    with ServiceClient(clone) as first:
        first_id = first.pid
        posted = first.request("post", **operation)
        first.request("drain")
    after_post = rows_for_transfer()
    with ServiceClient(clone) as second:
        changed_process = first_id != second.pid
        after_restart = rows_for_transfer()
        repeated = second.request("post", **operation)
        second.request("drain")
    after_retry = rows_for_transfer()
    expected = {"ledger": [dict(operation, state="authorized")], "receiver": [operation]}
    if (initial != {"ledger": [], "receiver": []} or not changed_process
            or posted["created"] is not True or repeated["created"] is not False
            or any(state != expected for state in (after_post, after_restart, after_retry))
            or probe["ok"] is not True or (probe["ledger_rows"], probe["receiver_rows"]) != (1, 1)):
        raise ValueError("The judge replay and recovery probe must pass before publishing")
    stages = (("Before first post", initial), ("After first post", after_post),
              ("After service restart", after_restart), ("After same-ID retry", after_retry))
    return {
        "ok": probe["ok"], "candidate_id": candidate_id, "scope": "isolated candidate copy",
        "operation": operation, "new_process": changed_process,
        "first_post_created": posted["created"], "retry_created": repeated["created"],
        "stages": [{"stage": name, "ledger_rows": len(rows["ledger"]), "receiver_rows": len(rows["receiver"])}
                   for name, rows in stages],
        "ledger_rows": len(after_retry["ledger"]), "receiver_rows": len(after_retry["receiver"]),
        "persisted_ledger": after_retry["ledger"][0], "persisted_receipt": after_retry["receiver"][0],
    }


def record(root):
    manifest_path = create_fixture(root / "fixture")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    report = search(manifest_path, root / "run")
    cases = []
    for executor, policy in (("executor-stale", "run"), ("executor-current", "off"), ("executor-current", "run")):
        row, = [r for r in report["candidates"]
                if (r["ledger_id"], r["executor_id"], r["policy"]) == ("ledger-good", executor, policy)]
        instance = Path(row["instance"])
        ledger = read_table(instance / "ledger.sqlite", "operations")
        receipts = read_table(instance / "receiver.sqlite", "receipts")
        if receipts != row["effects"] or ledger != manifest["contract"]["operations"]:
            raise ValueError(f"Stored candidate evidence diverges from its report or contract: {row['id']}")
        probe = row["restart_probe"]
        cases.append({
            "id": row["id"], "executor": executor, "policy": policy,
            "status": row["status"], "reasons": row["reasons"], "receipts": receipts,
            "restart": restart_evidence(instance, root / ("replay-" + row["id"]), row["id"], probe) if probe else None,
        })
    return {
        "format": 3, "operations": manifest["contract"]["operations"],
        "counts": dict(sorted(Counter(row["status"] for row in report["candidates"]).items())),
        "cases": cases, "already_delivered": already_delivered_evidence(root / "already-delivered"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare a fresh run with the published files")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="blackout-exhibit-") as scratch:
        evidence = record(Path(scratch))
        crash = crash_evidence(Path(scratch) / "crash")
    payload = json.dumps(evidence, indent=2, ensure_ascii=True) + "\n"
    crash_payload = json.dumps(crash, indent=2, ensure_ascii=True) + "\n"
    page = (HERE / "template.html").read_text(encoding="utf-8")
    for marker, data in (("{{RUN_DATA}}", payload), ("{{CRASH_DATA}}", crash_payload)):
        if page.count(marker) != 1:
            raise ValueError(f"Missing or repeated exhibit data marker {marker}")
        page = page.replace(marker, data.replace("<", "\\u003c"))
    for name, content in (("evidence.json", payload), ("crash-evidence.json", crash_payload), ("index.html", page)):
        path = HERE / name
        if args.check:
            if path.read_text(encoding="utf-8") != content:
                raise SystemExit(f"{name} differs from a fresh recovery run")
        else:
            path.write_text(content, encoding="utf-8", newline="\n")
    print("Verified" if args.check else "Built", evidence["counts"])


if __name__ == "__main__":
    main()
