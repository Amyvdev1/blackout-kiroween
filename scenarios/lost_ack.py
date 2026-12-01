"""Kill a real BLACKOUT drain after its receiver commit and before executor acknowledgment.

Run with python scenarios/lost_ack.py. A SQLite write lock on the executor makes
the checkpoint observable without inserting a fault hook in the production worker.
This synthetic drill covers one commit boundary.
"""
from __future__ import annotations

import json
import sqlite3
import subprocess
import sys
import tempfile
import time
from contextlib import closing, nullcontext
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from blackout.db import backup, readonly, snapshot
from blackout.fixture import create_fixture
from blackout.process import PROJECT_ROOT, ServiceClient, child_environment


def _build_instance(base, cancelled_id, authorized_id, amount_cents, payee):
    fixture = base / "fixture"
    create_fixture(fixture, cancelled_id=cancelled_id, authorized_id=authorized_id,
                   amount_cents=amount_cents, payee=payee)
    instance = base / "instance"
    for kind, source in (("ledger", "ledger-good"), ("executor", "executor-current"),
                         ("receiver", "receiver-start")):
        backup(fixture / "snapshots" / (source + ".sqlite"), instance / (kind + ".sqlite"))
    return instance


def _observe(instance, label, authorized_id, cancelled_id):
    state = snapshot(instance)
    return {
        "label": label,
        "receiver_receipts_for_P": sum(row["id"] == authorized_id for row in state["receipts"]),
        "pending_jobs_for_P": sum(row["id"] == authorized_id and row["state"] == "pending"
                                  for row in state["jobs"]),
        "receiver_receipts_for_C": sum(row["id"] == cancelled_id for row in state["receipts"]),
        "receipts": state["receipts"],
        "jobs": state["jobs"],
        "ledger": state["ledger"],
    }


def _kill_at_commit(instance, authorized_id, cancelled_id):
    # Holding a RESERVED lock still permits ordinary readers of the executor.
    # Only its write is blocked. The receiver has its own database and commits.
    with closing(sqlite3.connect(instance / "executor.sqlite")) as gate:
        gate.execute("BEGIN IMMEDIATE")
        with subprocess.Popen(
            [sys.executable, "-c",
             "from pathlib import Path; import sys; from blackout.db import drain; drain(Path(sys.argv[1]))",
             str(instance)],
            cwd=PROJECT_ROOT, env=child_environment(), stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True,
        ) as worker:
            try:
                deadline = time.monotonic() + 15
                with closing(readonly(instance / "receiver.sqlite")) as receiver:
                    while not receiver.execute(
                        "SELECT 1 FROM receipts WHERE id=?", (authorized_id,)
                    ).fetchone():
                        if worker.poll() is not None:
                            raise RuntimeError("Worker exited before receiver commit: " + worker.stderr.read())
                        if time.monotonic() >= deadline:
                            raise TimeoutError("No committed receipt observed at checkpoint")
                        time.sleep(.005)
                checkpoint = _observe(instance, "receipt committed, acknowledgement not yet written",
                                      authorized_id, cancelled_id)
                if worker.poll() is not None:
                    raise RuntimeError("Worker exited before controlled termination: " + worker.stderr.read())
                worker.kill()
                worker.wait(timeout=5)
            finally:
                if worker.poll() is None:
                    worker.kill()
                worker.wait(timeout=5)
            terminated = {"label": "worker terminated at checkpoint", "worker_pid": worker.pid,
                          "worker_exit_code": worker.returncode}
    return checkpoint, terminated


def run(*, base_dir: Path | None = None, cancelled_id="C-1", authorized_id="P-1",
        amount_cents=25000, payee="Acct-Demo") -> dict:
    directory = (tempfile.TemporaryDirectory(prefix="blackout-lost-ack-")
                 if base_dir is None else nullcontext(base_dir))
    with directory as name:
        base = Path(name).resolve()
        base.mkdir(parents=True, exist_ok=True)
        if any(base.iterdir()):
            raise ValueError("Lost-ack output directory must be empty")
        instance = _build_instance(base, cancelled_id, authorized_id, amount_cents, payee)
        before = _observe(instance, "before first delivery", authorized_id, cancelled_id)
        if before["receipts"]:
            raise ValueError("Lost-ack drill requires an initially empty receiver")
        checkpoint, terminated = _kill_at_commit(instance, authorized_id, cancelled_id)
        after = _observe(instance, "after kill: receiver committed, acknowledgement lost",
                         authorized_id, cancelled_id)
        with ServiceClient(instance) as retry:
            delivery = retry.request("drain")
            retry_pid = retry.pid
        final = _observe(instance, "after retry: duplicate prevented, one receipt retained",
                         authorized_id, cancelled_id)
        authorized = {"id": authorized_id, "amount_cents": amount_cents, "payee": payee, "currency": "USD"}
        cancelled = {**authorized, "id": cancelled_id, "state": "cancelled"}
        def ordered(rows):
            return sorted(rows, key=lambda row: row["id"])
        expected_ledger = ordered([cancelled, {**authorized, "state": "authorized"}])
        expected_pending = ordered([cancelled, {**authorized, "state": "pending"}])
        passed = (
            terminated["worker_exit_code"] != 0
            and all(obs["ledger"] == expected_ledger for obs in (before, checkpoint, after, final))
            and all(obs["jobs"] == expected_pending for obs in (before, checkpoint, after))
            and all(obs["receipts"] == [authorized] for obs in (checkpoint, after, final))
            and final["jobs"] == ordered([cancelled, {**authorized, "state": "done"}])
            and delivery == {"processed": 0}
        )
        return {
            "observations": [checkpoint, terminated, after, final],
            "initial_receipts": before["receipts"], "retry_worker_pid": retry_pid,
            "retry_new_receipts": delivery["processed"],
            "receipt_count_after_retry": final["receiver_receipts_for_P"],
            "pending_jobs_after_retry": final["pending_jobs_for_P"],
            "cancelled_receipts": final["receiver_receipts_for_C"],
            "verdict": "PASS" if passed else "FAIL",
        }


def main():
    result = run()
    print(json.dumps(result, indent=2))
    print(f"\nreceipt_count_after_retry={result['receipt_count_after_retry']}  "
          f"pending_jobs_after_retry={result['pending_jobs_after_retry']}  "
          f"cancelled_receipts={result['cancelled_receipts']}  verdict={result['verdict']}")
    return 0 if result["verdict"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())

