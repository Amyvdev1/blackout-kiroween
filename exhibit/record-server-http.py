"""Record or check the portable evidence from three fresh localhost HTTP restores."""
import argparse
import json
import os
from pathlib import Path
import sys
import tempfile

EXHIBIT = Path(__file__).resolve().parent
sys.path.insert(0, str(EXHIBIT.parent))
from scenarios.server_restore import BACKUPS, CONTRACT, PROBE, run

OUTPUT = EXHIBIT / "server-http-evidence.json"


def require(condition, description):
    if not condition:
        raise ValueError("HTTP evidence check failed: " + description)


def summarize(case, report):
    health = report["restored_service"]
    state = report["http_state"]
    expected = [row._asdict() for row in CONTRACT]
    source = report["source_before_outage"]
    require(report["contract"] == source["receipts"] == expected, case + " source payload")
    require(report["expected_schema"] == source["schema_version"] == 2 and
            report["expected_recovery_point"] == source["recovery_point"] == 100, case + " contract")
    require(report["backup"] == case and report["initial_service"]["ready"], case + " source service")
    require(report["source_backup_unchanged"], case + " source backup integrity")
    distinct = report["initial_service"]["pid"] != health["pid"]
    require(distinct and health["ready"] and state["pid"] == health["pid"], case + " restored process")
    require(health["schema_version"] == state["schema_version"] == 2 and
            health["recovery_point"] == state["recovery_point"], case + " HTTP health and state")
    expected_verdict, point, rows = {
        "current": ("accepted", 100, expected),
        "wrong-payee": ("rejected", 100, [expected[0], {**expected[1], "payee": "Harbor Supply"}]),
        "older": ("incomplete", 90, [expected[0]]),
    }[case]
    require(report["verdict"] == expected_verdict and state["recovery_point"] == point and
            state["receipts"] == rows, case + " observed recovery")
    require(report["missing_ids"] == (["T-47"] if case == "older" else []) and
            report["mismatched_ids"] == (["T-47"] if case == "wrong-payee" else []) and
            not report["unexpected_ids"], case + " audit findings")
    result = {
        "verdict": report["verdict"], "http_ready": health["ready"],
        "distinct_restored_process": distinct, "schema_version": state["schema_version"],
        "recovery_point": state["recovery_point"], "observed_receipts": state["receipts"],
        "missing_ids": report["missing_ids"], "mismatched_ids": report["mismatched_ids"],
        "source_backup_unchanged": report["source_backup_unchanged"], "probe": None,
    }
    probe = report["probe"]
    if case != "current":
        require(probe is None, case + " must stop before probe")
        return result

    require(probe is not None and probe["passed"] and probe["lost_confirmation_observed"], "lost response")
    restarted = probe["restarted_service"]
    distinct = len({report["initial_service"]["pid"], health["pid"], restarted["pid"]}) == 3
    require(distinct and restarted["ready"] and restarted["schema_version"] == 2 and
            restarted["recovery_point"] == 110, "new ready process after commit")
    require(probe["retry_http_status"] == 200 and probe["retry_created"] is False and
            probe["conflict_http_status"] == 409, "retry responses")
    expected_stage = sorted([*expected, PROBE._asdict()], key=lambda row: row["id"])
    counts = {}
    for stage in ("after_restart", "after_retry", "after_conflict"):
        receipts = probe["receipts_" + stage]
        require(receipts == expected_stage, stage + " receiver contents")
        counts[stage] = sum(row["id"] == PROBE.id for row in receipts)
    result["probe"] = {
        "lost_confirmation_observed": probe["lost_confirmation_observed"],
        "distinct_restarted_process": distinct, "http_ready_after_restart": restarted["ready"],
        "recovery_point_after_restart": restarted["recovery_point"],
        "observed_receipt": next(row for row in probe["receipts_after_restart"] if row["id"] == PROBE.id),
        "receipt_counts": counts, "retry_http_status": probe["retry_http_status"],
        "retry_created": probe["retry_created"], "conflict_http_status": probe["conflict_http_status"],
    }
    return result


def record():
    runs = {}
    contract = {"schema_version": 2, "recovery_point": 100, "receipts": [row._asdict() for row in CONTRACT]}
    for case in BACKUPS:
        report = run(case)
        runs[case] = summarize(case, report)
    return {"format_version": 1, "scenario": "Synthetic localhost HTTP server restore",
            "contract": contract, "runs": runs}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Rerun and compare with the saved evidence")
    options = parser.parse_args()
    evidence = record()
    if options.check:
        if not OUTPUT.is_file() or json.loads(OUTPUT.read_text(encoding="utf-8")) != evidence:
            raise SystemExit("Fresh HTTP evidence differs from server-http-evidence.json")
        print("Verified all three fresh HTTP restores against server-http-evidence.json")
        return
    handle = tempfile.NamedTemporaryFile("w", encoding="utf-8", newline="\n", dir=EXHIBIT, delete=False)
    pending = Path(handle.name)
    try:
        with handle:
            json.dump(evidence, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        os.replace(pending, OUTPUT)
    finally:
        pending.unlink(missing_ok=True)
    print("Recorded three fresh HTTP restores in server-http-evidence.json")


if __name__ == "__main__":
    main()
