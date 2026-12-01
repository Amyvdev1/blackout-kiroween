"""Independent final audit; never imported by the recovery engine."""
import json
from pathlib import Path

from .db import read_table, validate_operation


def audit_sealed(instance_path: Path, reference_path: Path) -> dict:
    reference = json.loads(Path(reference_path).read_text(encoding="utf-8"))
    if not isinstance(reference, dict) or type(reference.get("format_version")) is not int or reference["format_version"] != 1:
        raise ValueError("Invalid sealed reference")
    operations = reference.get("operations")
    if not isinstance(operations, list) or not 1 <= len(operations) <= 100:
        raise ValueError("Sealed reference requires 1-100 historical operations")
    for operation in operations:
        if not isinstance(operation, dict) or set(operation) != {"id", "amount_cents", "payee", "currency", "state"}:
            raise ValueError("Invalid sealed reference operation")
        validate_operation(operation["id"], operation["amount_cents"], operation["payee"], operation["currency"])
        if operation["state"] not in {"authorized", "cancelled"}:
            raise ValueError("Invalid historical operation state")
    if len({operation["id"] for operation in operations}) != len(operations):
        raise ValueError("Duplicate historical operation IDs")
    instance = Path(instance_path)
    actual = {row["id"]: row for row in read_table(instance / "ledger.sqlite", "operations")}
    receipts = {row["id"]: row for row in read_table(instance / "receiver.sqlite", "receipts")}
    findings = {
        "missing": [], "mismatches": [],
        "missing_receipts": [], "mismatched_receipts": [], "cancelled_receipts": [],
    }
    # This reference records a historical cutoff. Later operation IDs are outside its scope.
    for expected in operations:
        operation_id = expected["id"]
        row = actual.get(operation_id)
        if row is None:
            findings["missing"].append(operation_id)
        elif any(row.get(key) != expected.get(key) for key in ("amount_cents", "payee", "currency", "state")):
            findings["mismatches"].append(operation_id)
        receipt = receipts.get(operation_id)
        if expected["state"] == "cancelled":
            if receipt is not None:
                findings["cancelled_receipts"].append(operation_id)
        elif receipt is None:
            findings["missing_receipts"].append(operation_id)
        elif any(receipt[key] != expected[key] for key in ("amount_cents", "payee", "currency")):
            findings["mismatched_receipts"].append(operation_id)
    for ids in findings.values():
        ids.sort()
    return {"ok": not any(findings.values()), **findings}
