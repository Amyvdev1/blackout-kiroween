"""Bounded recovery enumeration, not universal recovery or malware detection.

The engine never imports fixture.py or audit.py and never reads a sealed
reference. Public requirements select candidates; they never insert rows.
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import time
import uuid
from pathlib import Path

from .db import FILES, backup, digest, snapshot, validate_operation
from .process import ServiceClient, run_worker

# The manifest allows 33 distinct inputs. Limit cached bytes to 8.25 MiB per search.
MAX_CACHED_SNAPSHOT_BYTES = 256 * 1024


def _entry(value: dict) -> None:
    if not isinstance(value, dict):
        raise ValueError("Snapshot entry must be an object")
    if not isinstance(value.get("id"), str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", value["id"]):
        raise ValueError("Invalid snapshot ID")
    if not isinstance(value.get("path"), str):
        raise ValueError("Snapshot path is required")
    if not isinstance(value.get("sha256"), str) or not re.fullmatch(r"[a-f0-9]{64}", value["sha256"]):
        raise ValueError("A lowercase SHA-256 digest is required")
    if type(value.get("generation")) is not int or value["generation"] < 0:
        raise ValueError("generation must be a nonnegative integer")


def _source(root: Path, entry: dict) -> Path:
    relative = Path(entry["path"])
    if relative.is_absolute() or ".." in relative.parts:
        raise ValueError("Snapshot path must stay within fixture root")
    path = (root / relative).resolve()
    if not path.is_relative_to(root):
        raise ValueError("Snapshot path escapes fixture root")
    # The fixture layout reserves these locations for non-recovery evidence.
    if path.is_relative_to(root / "reference"):
        raise ValueError("Sealed reference cannot be a snapshot source")
    if not path.is_file():
        raise ValueError(f"Missing snapshot: {entry['id']}")
    if digest(path) != entry["sha256"]:
        raise ValueError(f"Snapshot hash mismatch: {entry['id']}")
    return path


def _manifest(path: Path) -> dict:
    manifest = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or type(manifest.get("format_version")) is not int or manifest["format_version"] != 1:
        raise ValueError("Unsupported manifest format")
    for key in ("ledger_snapshots", "executor_snapshots"):
        entries = manifest.get(key)
        if not isinstance(entries, list) or len(entries) > 16:
            raise ValueError(f"{key} must be a list of at most 16 entries")
        for item in entries:
            _entry(item)
        if len({item["id"] for item in entries}) != len(entries):
            raise ValueError("Duplicate snapshot IDs")
    _entry(manifest.get("receiver_snapshot"))
    contract = manifest.get("contract")
    if not isinstance(contract, dict) or not isinstance(contract.get("operations"), list):
        raise ValueError("A public operation contract is required")
    operations = contract["operations"]
    if not 2 <= len(operations) <= 100:
        raise ValueError("Contract must contain 2-100 operations")
    for op in operations:
        if not isinstance(op, dict) or set(op) != {"id", "amount_cents", "payee", "currency", "state"}:
            raise ValueError("Invalid public contract operation")
        validate_operation(op["id"], op["amount_cents"], op["payee"], op["currency"])
        if op["state"] not in {"cancelled", "authorized"}:
            raise ValueError("Invalid operation state")
    if len({op["id"] for op in operations}) != len(operations):
        raise ValueError("Duplicate operation IDs")
    if {op["state"] for op in operations} != {"cancelled", "authorized"}:
        raise ValueError("Contract needs both cancelled and authorized work")
    return manifest


def _data_status(observed: list[dict], operations: list[dict]) -> tuple[str, list[str]]:
    by_id = {op["id"]: op for op in observed}
    if len(by_id) != len(observed):
        return "invalid", ["duplicate_operation_ids"]
    missing, mismatch = [], []
    for required in operations:
        actual = by_id.get(required["id"])
        if actual is None:
            missing.append(f"missing_operation:{required['id']}")
        elif any(actual.get(key) != required[key] for key in ("amount_cents", "payee", "currency", "state")):
            mismatch.append(f"operation_mismatch:{required['id']}")
    if mismatch:
        return "invalid", mismatch + missing
    if missing:
        return "partial", missing
    return "complete", []


def _effects_status(receipts: list[dict], operations: list[dict]) -> tuple[str, list[str]]:
    by_id = {r["id"]: r for r in receipts}
    required = {op["id"]: op for op in operations}
    invalid, missing = [], []
    if len(by_id) != len(receipts):
        invalid.append("duplicate_effect_ids")
    for receipt in receipts:
        op = required.get(receipt["id"])
        if op is None:
            invalid.append(f"unaccounted_effect:{receipt['id']}")
        elif op["state"] == "cancelled":
            invalid.append(f"cancelled_action_executed:{receipt['id']}")
        elif any(receipt.get(k) != op[k] for k in ("amount_cents", "payee", "currency")):
            invalid.append(f"effect_payload_mismatch:{receipt['id']}")
    for op in operations:
        if op["state"] == "authorized" and op["id"] not in by_id:
            missing.append(f"authorized_work_not_completed:{op['id']}")
    if invalid:
        return "rejected", invalid + missing
    if missing:
        return "incomplete", missing
    return "acceptable", []


def _restart_probe(instance: Path, probe_root: Path) -> dict:
    probe_root.mkdir(parents=True, exist_ok=False)
    for filename in FILES:
        backup(instance / filename, probe_root / filename)
    probe_id = "probe-" + uuid.uuid4().hex
    payload = {"id": probe_id, "amount_cents": 1, "payee": "ProbeReceiver", "currency": "USD"}
    with ServiceClient(probe_root) as first:
        first_pid = first.pid
        posted = first.request("post", **payload)
        first.request("drain")
    # The first process is terminated, not merely a reopened DB connection.
    with ServiceClient(probe_root) as second:
        second_pid = second.pid
        repeated = second.request("post", **payload)
        second.request("drain")
        observed = second.request("snapshot")
    ledger_count = sum(row["id"] == probe_id for row in observed["ledger"])
    effect_count = sum(row["id"] == probe_id for row in observed["receipts"])
    ok = posted["created"] is True and repeated["created"] is False and first_pid != second_pid and ledger_count == 1 and effect_count == 1
    return {"ok": ok, "operation_id": probe_id, "first_pid": first_pid, "second_pid": second_pid, "ledger_rows": ledger_count, "receiver_rows": effect_count, "scope": "isolated_clone_of_candidate"}


def _clone_input(source: Path, sha256: str, destination: Path, cache: dict) -> None:
    """Reuse closed SQLite backups only for standalone rollback-journal snapshot files."""
    with source.open("rb") as handle:
        header = handle.read(20)
    if header[18:20] != b"\x01\x01" or any(
        source.with_name(source.name + suffix).exists() for suffix in ("-journal", "-wal")
    ):
        # WAL commits can change without changing the manifest's main-file digest.
        backup(source, destination)
        return
    key = (source, sha256)
    if key in cache:
        with destination.open("xb") as writer:
            writer.write(cache[key])
            writer.flush()
            os.fsync(writer.fileno())
        return
    # Freeze a completed SQLite backup before this candidate can be modified.
    backup(source, destination)
    if destination.stat().st_size <= MAX_CACHED_SNAPSHOT_BYTES:
        cache[key] = destination.read_bytes()


def search(manifest_path: Path, output_dir: Path) -> dict:
    manifest_path = Path(manifest_path).resolve()
    root = manifest_path.parent
    manifest = _manifest(manifest_path)
    output_dir = Path(output_dir).resolve()
    # Do not overwrite an earlier result or any input/evaluation directory.
    protected = [root / "snapshots", root / "reference", root / "source"]
    if output_dir == root or any(output_dir.is_relative_to(p) or p.is_relative_to(output_dir) for p in protected):
        raise ValueError("Output overlaps protected fixture inputs")
    output_dir.mkdir(parents=True, exist_ok=False)
    started = time.monotonic()
    candidates = []
    cache = {}
    ops = manifest["contract"]["operations"]
    for ledger in manifest["ledger_snapshots"]:
        for executor in manifest["executor_snapshots"]:
            for policy in ("run", "off"):
                index = len(candidates) + 1
                candidate_dir = output_dir / "candidates" / f"candidate-{index:04d}"
                record = {
                    "id": f"candidate-{index:04d}", "ledger_id": ledger["id"], "executor_id": executor["id"],
                    "policy": policy, "status": "rejected", "data_status": "unknown", "reasons": [],
                    "instance": None, "effects": [], "restart_probe": None,
                    "ledger_generation": ledger["generation"], "executor_generation": executor["generation"],
                    "worker_pid": None,
                    "inputs": {"ledger_sha256": ledger["sha256"], "executor_sha256": executor["sha256"], "receiver_sha256": manifest["receiver_snapshot"]["sha256"]},
                }
                candidates.append(record)
                try:
                    entries = (ledger, executor, manifest["receiver_snapshot"])
                    sources = [_source(root, entry) for entry in entries]
                    candidate_dir.mkdir(parents=True, exist_ok=False)
                    for source, entry, filename in zip(sources, entries, FILES):
                        _clone_input(source, entry["sha256"], candidate_dir / filename, cache)
                    record["instance"] = str(candidate_dir)
                    try:
                        state = snapshot(candidate_dir)
                    except (ValueError, sqlite3.Error) as exc:
                        record["data_status"] = "incompatible"
                        record["reasons"] = [f"schema_or_integrity:{exc}"]
                        continue
                    record["data_status"], record["reasons"] = _data_status(state["ledger"], ops)
                    record["effects"] = state["receipts"]
                    effect_status, effect_reasons = _effects_status(state["receipts"], ops)
                    if effect_status == "rejected":
                        record["reasons"].extend(effect_reasons)
                        continue
                    if record["data_status"] != "complete":
                        record["status"] = "incomplete" if record["data_status"] == "partial" else "rejected"
                        continue
                    if policy == "off":
                        record["status"] = "incomplete"
                        record["reasons"] = ["worker_not_resumed", *effect_reasons]
                        continue
                    worker_result = run_worker(candidate_dir)
                    record["worker_pid"] = worker_result["pid"]
                    state = snapshot(candidate_dir)
                    record["effects"] = state["receipts"]
                    record["status"], record["reasons"] = _effects_status(state["receipts"], ops)
                    # Re-check the ledger after worker execution as well.
                    post_data, post_reasons = _data_status(state["ledger"], ops)
                    if post_data != "complete":
                        record["data_status"] = post_data
                        record["status"] = "rejected"
                        record["reasons"].extend(post_reasons)
                    if record["status"] == "acceptable":
                        probe = _restart_probe(candidate_dir, output_dir / "probes" / record["id"])
                        record["restart_probe"] = probe
                        if not probe["ok"]:
                            record["status"] = "rejected"
                            record["reasons"] = ["restart_persistence_or_idempotency_failed"]
                except Exception as exc:
                    record["status"] = "rejected"
                    record["reasons"] = [f"{type(exc).__name__}:{exc}"]
    acceptable = [c for c in candidates if c["status"] == "acceptable"]
    acceptable.sort(key=lambda c: (-c["ledger_generation"], -c["executor_generation"], c["ledger_id"], c["executor_id"], c["id"]))
    winner = acceptable[0] if acceptable else None
    report = {
        "format_version": 1, "status": "acceptable" if winner else "no_acceptable_candidate",
        "selected_instance": winner["instance"] if winner else None,
        "selected_candidate": winner["id"] if winner else None,
        "selection_rule": "highest documented ledger generation, then executor generation, then stable IDs; only among passing candidates",
        "search_scope": "manifest snapshot pairs x run/off only",
        "acceptance_scope": "public_contract_and_runtime_probe_only",
        "independent_sealed_audit": "not_performed_by_search",
        "security_cleanliness": "not_determined", "kiro_evidence": False,
        "elapsed_seconds": time.monotonic() - started, "candidates": candidates,
    }
    (output_dir / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return report
