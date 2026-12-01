"""Regression test: controlled lost-acknowledgement at the receiver/executor boundary.

An executor write lock holds back acknowledgment until a separate SQLite reader
observes the production worker's committed receipt and the worker is killed.
"""
from __future__ import annotations

import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from blackout.db import digest, snapshot, transaction
from blackout.process import ServiceClient
from scenarios import lost_ack
from scenarios.lost_ack import run as run_drill


class LostAckTests(unittest.TestCase):

    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="blackout-lost-ack-test-")
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)

    # ------------------------------------------------------------------
    # Core contract
    # ------------------------------------------------------------------

    def test_one_receipt_after_retry(self):
        """Exactly one P receipt must exist after the retry, not zero or two."""
        result = run_drill(base_dir=self.base / "core")
        self.assertEqual(result["receipt_count_after_retry"], 1,
                         f"Expected 1 receipt after retry, got {result['receipt_count_after_retry']}")

    def test_no_cancelled_receipt(self):
        """C must never receive a receipt — the current executor only had P pending."""
        result = run_drill(base_dir=self.base / "no-c")
        self.assertEqual(result["cancelled_receipts"], 0,
                         f"Expected 0 cancelled receipts, got {result['cancelled_receipts']}")

    def test_no_pending_jobs_after_retry(self):
        """The retry must complete the job; no pending job must remain."""
        result = run_drill(base_dir=self.base / "pending")
        self.assertEqual(result["pending_jobs_after_retry"], 0,
                         f"Expected 0 pending jobs after retry, got {result['pending_jobs_after_retry']}")

    def test_verdict_is_pass(self):
        """The drill must report PASS when all boundary conditions are met."""
        result = run_drill(base_dir=self.base / "verdict")
        self.assertEqual(result["verdict"], "PASS",
                         f"Drill verdict was not PASS: {result}")

    # ------------------------------------------------------------------
    # Observations are labelled, not prerecorded messages
    # ------------------------------------------------------------------

    def test_observations_include_checkpoint_and_retry(self):
        """The observations list must contain at least the four named checkpoints."""
        result = run_drill(base_dir=self.base / "obs")
        labels = [o["label"] for o in result["observations"]]
        # These are the actual observed labels from the drill.
        self.assertTrue(
            any("receipt committed" in l for l in labels),
            f"Missing checkpoint observation; got: {labels}",
        )
        self.assertTrue(
            any("terminated" in l for l in labels),
            f"Missing kill observation; got: {labels}",
        )
        self.assertTrue(
            any("acknowledgement lost" in l for l in labels),
            f"Missing post-kill observation; got: {labels}",
        )
        self.assertTrue(
            any("duplicate prevented" in l for l in labels),
            f"Missing retry observation; got: {labels}",
        )

    def test_checkpoint_observation_shows_committed_receipt_and_pending_job(self):
        """At the checkpoint: receiver has committed P; executor still has P pending."""
        result = run_drill(base_dir=self.base / "checkpoint")
        checkpoint = next(
            (o for o in result["observations"] if "receipt committed" in o["label"]),
            None,
        )
        self.assertIsNotNone(checkpoint, "Checkpoint observation missing")
        self.assertEqual(checkpoint["receiver_receipts_for_P"], 1,
                         "Receiver must have committed exactly one P receipt at checkpoint")
        self.assertEqual(checkpoint["pending_jobs_for_P"], 1,
                         "Executor must still have P pending at checkpoint (ack not written)")

    def test_post_kill_observation_shows_acknowledgement_lost(self):
        """After the kill: receipt still present, job still pending (ack was never written)."""
        result = run_drill(base_dir=self.base / "post-kill")
        after_kill = next(
            (o for o in result["observations"] if "acknowledgement lost" in o["label"]),
            None,
        )
        self.assertIsNotNone(after_kill, "Post-kill observation missing")
        self.assertEqual(after_kill["receiver_receipts_for_P"], 1)
        self.assertEqual(after_kill["pending_jobs_for_P"], 1)

    # ------------------------------------------------------------------
    # Non-default IDs and amounts
    # ------------------------------------------------------------------

    def test_non_default_ids_and_amounts(self):
        """The drill must work with arbitrary allowlisted IDs and amounts."""
        result = run_drill(
            base_dir=self.base / "custom",
            cancelled_id="cancel-888",
            authorized_id="auth-999",
            amount_cents=73019,
            payee="Zeta-Receiver",
        )
        self.assertEqual(result["verdict"], "PASS")
        self.assertEqual(result["receipt_count_after_retry"], 1)
        self.assertEqual(result["cancelled_receipts"], 0)
        final = snapshot(self.base / "custom" / "instance")
        self.assertEqual(final["receipts"], [{"id": "auth-999", "amount_cents": 73019,
                                             "payee": "Zeta-Receiver", "currency": "USD"}])
        self.assertEqual({row["id"]: row["state"] for row in final["jobs"]},
                         {"auth-999": "done", "cancel-888": "cancelled"})
        self.assertEqual(result["retry_new_receipts"], 0)
        fixture = self.base / "custom" / "fixture"
        manifest = json.loads((fixture / "manifest.json").read_text())
        sources = [*manifest["ledger_snapshots"], *manifest["executor_snapshots"],
                   manifest["receiver_snapshot"]]
        for source in sources:
            self.assertEqual(digest(fixture / source["path"]), source["sha256"])

    def test_one_wrong_payee_receipt_cannot_pass_with_correct_counts(self):
        real_request = ServiceClient.request

        def corrupt_after_retry(client, action, **kwargs):
            result = real_request(client, action, **kwargs)
            if action == "drain":
                with transaction(client.instance_path / "receiver.sqlite") as con:
                    con.execute("UPDATE receipts SET payee='Wrong account'")
            return result

        with patch.object(ServiceClient, "request", corrupt_after_retry):
            result = run_drill(base_dir=self.base / "wrong-payee")
        self.assertEqual(result["receipt_count_after_retry"], 1)
        self.assertEqual(result["pending_jobs_after_retry"], 0)
        self.assertEqual(result["cancelled_receipts"], 0)
        self.assertEqual(result["verdict"], "FAIL")

    def test_reaps_fault_worker_if_checkpoint_observation_fails(self):
        process_type = subprocess.Popen
        observe = lost_ack._observe
        children = []

        def track(*args, **kwargs):
            child = process_type(*args, **kwargs)
            children.append(child)
            return child

        def fail_at_checkpoint(instance, label, *ids):
            if label.startswith("receipt committed"):
                raise RuntimeError("observation interrupted")
            return observe(instance, label, *ids)

        with patch.object(lost_ack.subprocess, "Popen", side_effect=track), \
             patch.object(lost_ack, "_observe", side_effect=fail_at_checkpoint):
            with self.assertRaisesRegex(RuntimeError, "observation interrupted"):
                run_drill(base_dir=self.base / "cleanup")
        self.assertEqual(len(children), 1)
        self.assertIsNotNone(children[0].poll())
        self.assertTrue(children[0].stderr.closed)

    def test_existing_output_cannot_masquerade_as_fresh_evidence(self):
        sentinel = self.base / "prior.txt"
        sentinel.write_text("prior run")
        with self.assertRaisesRegex(ValueError, "empty"):
            run_drill(base_dir=self.base)
        self.assertEqual(list(self.base.iterdir()), [sentinel])


if __name__ == "__main__":
    unittest.main()
