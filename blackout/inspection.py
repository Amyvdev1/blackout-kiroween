"""Read saved candidate decisions and independently inspect their local receipts."""
import hashlib
import json
import re
import sqlite3
import textwrap
from datetime import datetime, timezone
from itertools import zip_longest
from pathlib import Path

from .db import read_table


def read_report(path: Path):
    raw = path.read_bytes()
    report = json.loads(raw)
    if not isinstance(report, dict) or report.get("format_version") != 1 or not isinstance(report.get("candidates"), list):
        raise ValueError("Expected a BLACKOUT search report from format version 1")
    return report, hashlib.sha256(raw).hexdigest()


def portable_reason(reason: str) -> str:
    # Errors can include the machine's absolute paths. Preserve stable engine reason codes.
    if re.fullmatch(r"[a-z_]+(?::[A-Za-z0-9_:-]{1,64})?", reason):
        return reason
    return reason.partition(":")[0] if re.fullmatch(r"\w+", reason.partition(":")[0]) else "error"


def inspect_candidate(directory: Path, report: dict, candidate_id: str) -> dict:
    if not re.fullmatch(r"candidate-[0-9]{4}", candidate_id):
        raise ValueError("Use the candidate ID shown in the report")
    matches = [row for row in report["candidates"] if row["id"] == candidate_id]
    if len(matches) != 1:
        raise ValueError(f"Expected exactly one record for {candidate_id}")
    row, = matches
    root = directory.resolve()
    receiver = (root / "candidates" / candidate_id / "receiver.sqlite").resolve()
    if not receiver.is_relative_to(root):
        raise ValueError("Receiver must be inside the saved run")

    # Format 1 initializes effects to [] before the first snapshot read.
    # These two states mean the search never obtained that observation.
    recorded = None if row["data_status"] in {"unknown", "incompatible"} else row["effects"]
    observed = None
    verification = "unavailable"
    if row["instance"] is not None and receiver.is_file():
        try:
            observed = read_table(receiver, "receipts")
        except (OSError, sqlite3.Error, ValueError):
            pass
        else:
            current = {item["id"]: item for item in observed}
            if recorded is None:
                verification = "no_search_receipt_observation"
            elif any(current.get(item["id"]) != item for item in recorded):
                verification = "recorded_receipts_changed_or_missing"
            elif len(observed) > len(recorded):
                verification = "additional_receipts_observed"
            else:
                verification = "match"

    probe = row["restart_probe"]
    return {
        "candidate": candidate_id, "ledger_snapshot": row["ledger_id"],
        "executor_snapshot": row["executor_id"], "worker_policy": row["policy"],
        "recorded_decision": row["status"], "recorded_ledger_state": row["data_status"],
        "recorded_reasons": [portable_reason(r) for r in row["reasons"]],
        "recorded_input_sha256": row["inputs"],
        "recorded_restart_probe": None if probe is None else {
            "passed": probe["ok"], "ledger_rows": probe["ledger_rows"],
            "receiver_rows": probe["receiver_rows"],
            "distinct_processes": probe["first_pid"] != probe["second_pid"],
        },
        "receiver_evidence": {
            "verification": verification, "recorded_receipts": recorded, "observed_receipts": observed,
        },
    }


def comparison(left: dict, right: dict) -> str:
    def cells(item):
        evidence = item["receiver_evidence"]
        receipts = evidence["observed_receipts"]
        ids = "unavailable" if receipts is None else ", ".join(row["id"] for row in receipts) or "(none)"
        probe = item["recorded_restart_probe"]
        return (
            item["candidate"], item["ledger_snapshot"], item["executor_snapshot"],
            item["worker_policy"], item["recorded_ledger_state"], item["recorded_decision"],
            ids, evidence["verification"], ", ".join(item["recorded_reasons"]) or "(none)",
            "unattempted" if probe is None else ("passed" if probe["passed"] else "failed"),
        )

    labels = ("Candidate", "Ledger snapshot", "Executor snapshot", "Policy", "Ledger at search",
              "Decision at search", "Receipt IDs now", "Receipt comparison", "Recorded reasons", "Restart probe")
    lines = []
    for label, a, b in zip(labels, cells(left), cells(right)):
        for i, (x, y) in enumerate(zip_longest(textwrap.wrap(a, 33), textwrap.wrap(b, 33), fillvalue="")):
            lines.append(f"{label if i == 0 else '':<20} | {x:<33} | {y}")
    return "\n".join(lines)


def export_brief(report_hash: str, candidate: dict, output: Path) -> None:
    if candidate["receiver_evidence"]["verification"] == "unavailable":
        raise ValueError("A readable candidate receiver is required to export this brief")
    brief = {
        "format": "blackout-incident-brief-v1", "report_sha256": report_hash,
        "inspected_at_utc": datetime.now(timezone.utc).isoformat(),
        "scope": "Synthetic local recovery. Decision and restart probe were recorded during search; receiver rows were reread for this export.",
        **candidate,
    }
    data = json.dumps(brief, indent=2, ensure_ascii=False) + "\n"
    with output.open("x", encoding="utf-8") as stream:
        stream.write(data)
