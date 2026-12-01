"""Counterfactual scenario: receiver already recorded the cancelled transfer.

The standard fixture starts with an empty receiver snapshot.  This script
asks: what if the receiver had already committed a receipt for the cancelled
operation *before* the outage?  In that state every candidate the engine
examines carries a receipt for a cancelled action, so the engine must reject
all of them and report zero acceptable candidates.

Usage (from the workspace root):
    python scenarios/already_delivered.py

Standard-library only; no third-party packages required.
"""
from __future__ import annotations

import json
import shutil
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

# Resolve project root so this script works regardless of cwd.
_HERE = Path(__file__).resolve().parent
_ROOT = _HERE.parent
sys.path.insert(0, str(_ROOT))

from blackout.db import digest
from blackout.engine import search
from blackout.fixture import create_fixture


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _pre_seed_receiver(snapshot_path: Path, cancelled_id: str, amount_cents: int, payee: str) -> None:
    """Insert a receipt for the cancelled transfer into an existing receiver snapshot."""
    with closing(sqlite3.connect(snapshot_path)) as con:
        con.execute(
            "INSERT INTO receipts (id, amount_cents, payee, currency) VALUES (?, ?, ?, 'USD')",
            (cancelled_id, amount_cents, payee),
        )
        con.commit()


def _refresh_receiver_entry(manifest: dict, snapshot_path: Path) -> None:
    """Recompute the SHA-256 for the (now-modified) receiver snapshot in-place."""
    new_hash = digest(snapshot_path)
    manifest["receiver_snapshot"]["sha256"] = new_hash


# ---------------------------------------------------------------------------
# Main scenario
# ---------------------------------------------------------------------------

def run(*, base_dir: Path | None = None) -> dict:
    """
    Build the counterfactual fixture, run the engine, and return a result dict:

        {
            "cancelled_id":    str,     # the ID that was already delivered
            "receipt_count":   int,     # receipts for that ID in the persisted candidate
            "acceptable_count": int,    # must be 0
            "verdict":         str,     # "PASS" or "FAIL"
        }

    The result is derived from the first candidate in the engine report that
    has an instance directory (i.e. its databases were actually assembled), so
    the receipt count is read from a real persisted SQLite file.
    """
    with tempfile.TemporaryDirectory(prefix="blackout-already-delivered-") as _tmp:
        tmp = Path(_tmp) if base_dir is None else base_dir
        if base_dir is not None:
            tmp.mkdir(parents=True, exist_ok=True)

        # 1. Build the standard fixture (unchanged).
        fixture_root = tmp / "fixture"
        manifest_path = create_fixture(fixture_root)

        # 2. Narrow to the interesting snapshot pair so the run stays fast;
        #    we still need both executor variants so the engine has work to do.
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["ledger_snapshots"] = [
            e for e in manifest["ledger_snapshots"] if e["id"] == "ledger-good"
        ]
        # Keep both executor snapshots so the engine evaluates multiple candidates.

        # 3. Identify the cancelled operation from the contract.
        ops = manifest["contract"]["operations"]
        cancelled_op = next(op for op in ops if op["state"] == "cancelled")
        cancelled_id = cancelled_op["id"]
        amount_cents = cancelled_op["amount_cents"]
        payee = cancelled_op["payee"]

        # 4. Copy the original empty receiver snapshot to a new file and
        #    pre-seed it with the cancelled transfer receipt.
        snapshots_dir = fixture_root / "snapshots"
        original_receiver = snapshots_dir / "receiver-start.sqlite"
        seeded_receiver = snapshots_dir / "receiver-preseeded.sqlite"
        shutil.copy2(original_receiver, seeded_receiver)
        _pre_seed_receiver(seeded_receiver, cancelled_id, amount_cents, payee)

        # 5. Update the manifest to point at the pre-seeded snapshot with its
        #    honest (freshly computed) hash.  The path stays within the fixture
        #    root so the engine's path-escape check is satisfied.
        manifest["receiver_snapshot"] = {
            "id": "receiver-preseeded",
            "path": seeded_receiver.relative_to(fixture_root).as_posix(),
            "sha256": digest(seeded_receiver),
            "generation": manifest["receiver_snapshot"]["generation"],
        }
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

        # 6. Run the real recovery engine.
        output_dir = tmp / "recovery"
        report = search(manifest_path, output_dir)

        # 7. Derive the receipt count from the first candidate that has a
        #    persisted instance directory (the engine always creates one before
        #    it discovers the problem, so we can read the actual file).
        receipt_count = 0
        for candidate in report["candidates"]:
            instance = candidate.get("instance")
            if instance and Path(instance).is_dir():
                receiver_db = Path(instance) / "receiver.sqlite"
                if receiver_db.is_file():
                    with closing(sqlite3.connect(
                        receiver_db.as_uri() + "?mode=ro", uri=True
                    )) as con:
                        row = con.execute(
                            "SELECT COUNT(*) FROM receipts WHERE id=?", (cancelled_id,)
                        ).fetchone()
                        receipt_count = row[0] if row else 0
                break  # one representative candidate is enough for the count

        acceptable_count = sum(1 for c in report["candidates"] if c["status"] == "acceptable")
        expected_plans = {
            (ledger["id"], executor["id"], policy)
            for ledger in manifest["ledger_snapshots"]
            for executor in manifest["executor_snapshots"]
            for policy in ("off", "run")
        }
        candidates = report["candidates"]
        observed_plans = {(c["ledger_id"], c["executor_id"], c["policy"]) for c in candidates}
        rejection_reason = f"cancelled_action_executed:{cancelled_id}"
        proved = (
            bool(expected_plans)
            and observed_plans == expected_plans
            and len(candidates) == len(expected_plans)
            and report["status"] == "no_acceptable_candidate"
            and receipt_count == 1
            and all(c["status"] == "rejected" and rejection_reason in c["reasons"] for c in candidates)
        )
        verdict = "PASS" if proved else "FAIL"

        return {
            "cancelled_id": cancelled_id,
            "receipt_count": receipt_count,
            "acceptable_count": acceptable_count,
            "verdict": verdict,
        }


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main() -> int:
    result = run()
    print(
        f"cancelled_id={result['cancelled_id']}  "
        f"receipt_count={result['receipt_count']}  "
        f"acceptable={result['acceptable_count']}  "
        f"verdict={result['verdict']}"
    )
    return 0 if result["verdict"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
