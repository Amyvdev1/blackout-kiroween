"""Integration tests of the public subprocess-backed ServiceClient API."""

import json
import os
import tempfile
import unittest
from pathlib import Path

from blackout.engine import search
from blackout.fixture import create_fixture
from blackout.process import ServiceClient


class ServiceTests(unittest.TestCase):
    CANCELLED = "T-1"
    AUTHORIZED = "T-2"

    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="blackout-service-test-")
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name)
        manifest_path = create_fixture(self.base / "fixture")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        self.operations = {operation["id"]: operation for operation in manifest["contract"]["operations"]}
        manifest["ledger_snapshots"] = [
            entry for entry in manifest["ledger_snapshots"] if entry["id"] == "ledger-good"
        ]
        manifest["executor_snapshots"] = [
            entry for entry in manifest["executor_snapshots"] if entry["id"] == "executor-current"
        ]
        manifest_path.write_text(json.dumps(manifest) + "\n", encoding="utf-8")
        report = search(manifest_path, self.base / "recovered")
        self.assertEqual(report["status"], "acceptable")
        self.assertIsNotNone(report["selected_instance"])
        self.instance = Path(report["selected_instance"])
        self.new_operation = {
            "id": "T-3",
            "amount_cents": 81423,
            "payee": "Acct-New-Recipient",
            "currency": "USD",
        }

    def _assert_single_operation_and_receipt(self, snapshot, payload):
        for collection in ("ledger", "receipts"):
            rows = [row for row in snapshot[collection] if row["id"] == payload["id"]]
            self.assertEqual(len(rows), 1, collection)
            for key in ("id", "amount_cents", "payee", "currency"):
                self.assertEqual(rows[0][key], payload[key], f"{collection}.{key}")
        self.assertEqual(
            [row["state"] for row in snapshot["ledger"] if row["id"] == payload["id"]],
            ["authorized"],
        )

    def _assert_historical_effects(self, snapshot):
        cancelled = [row for row in snapshot["ledger"] if row["id"] == self.CANCELLED]
        self.assertEqual(len(cancelled), 1)
        self.assertEqual(cancelled[0]["state"], "cancelled")
        self.assertNotIn(self.CANCELLED, [row["id"] for row in snapshot["receipts"]])
        authorized = self.operations[self.AUTHORIZED]
        receipts = [row for row in snapshot["receipts"] if row["id"] == self.AUTHORIZED]
        self.assertEqual(len(receipts), 1)
        for key in ("id", "amount_cents", "payee", "currency"):
            self.assertEqual(receipts[0][key], authorized[key])

    def test_health_is_a_real_live_long_lived_child_not_the_test_process(self):
        with ServiceClient(self.instance) as client:
            first = client.request("health")
            self.assertEqual(first["state"], "ready")
            self.assertIsInstance(client.pid, int)
            self.assertNotEqual(client.pid, os.getpid())
            self.assertGreater(client.pid, 0)
            self.assertEqual(first["pid"], client.pid)
            self.assertIsNone(client.process.poll())
            snapshot = client.request("snapshot")
            self.assertTrue({"ledger", "jobs", "receipts"}.issubset(snapshot))
            second = client.request("health")
            self.assertEqual(second["pid"], first["pid"])
            self.assertEqual(second["state"], "ready")
            self._assert_historical_effects(snapshot)

    def test_post_drain_explicit_close_restart_and_repeat_have_one_durable_effect(self):
        # Explicit close, rather than only context exit, exercises the public API.
        original_context = ServiceClient(self.instance)
        first = original_context.__enter__()
        try:
            initial = first.request("snapshot")
            self.assertCountEqual([row["id"] for row in initial["ledger"]], [self.CANCELLED, self.AUTHORIZED])
            self.assertEqual([row["id"] for row in initial["receipts"]], [self.AUTHORIZED])
            first_pid = first.pid
            posted = first.request("post", **self.new_operation)
            self.assertTrue(posted["created"])
            self.assertEqual(posted["id"], "T-3")
            self.assertEqual(posted["state"], "authorized")
            drained = first.request("drain")
            self.assertEqual(drained["processed"], 1)
            first_snapshot = first.request("snapshot")
            self._assert_single_operation_and_receipt(first_snapshot, self.new_operation)
            self._assert_historical_effects(first_snapshot)
        finally:
            first.close()

        with ServiceClient(self.instance) as second:
            self.assertNotEqual(second.pid, first_pid)
            self.assertNotEqual(second.pid, os.getpid())
            self.assertEqual(second.request("health")["pid"], second.pid)
            before_repeat = second.request("snapshot")
            self._assert_single_operation_and_receipt(before_repeat, self.new_operation)
            repeated = second.request("post", **self.new_operation)
            self.assertFalse(repeated["created"])
            self.assertEqual(repeated["id"], "T-3")
            self.assertEqual(second.request("drain")["processed"], 0)
            final = second.request("snapshot")
            self._assert_single_operation_and_receipt(final, self.new_operation)
            self._assert_historical_effects(final)
            self.assertEqual(
                len([row for row in final["jobs"] if row["id"] == "T-3"]), 1
            )

    def test_same_payload_is_idempotent_before_and_after_drain_with_default_currency(self):
        payload = dict(self.new_operation, id="request-repeat-431", amount_cents=29)
        default_currency_payload = {key: value for key, value in payload.items() if key != "currency"}
        with ServiceClient(self.instance) as client:
            self.assertTrue(client.request("post", **default_currency_payload)["created"])
            self.assertFalse(client.request("post", **payload)["created"])
            before = client.request("snapshot")
            self.assertEqual(len([r for r in before["ledger"] if r["id"] == payload["id"]]), 1)
            self.assertEqual(len([r for r in before["jobs"] if r["id"] == payload["id"]]), 1)
            self.assertEqual([r for r in before["receipts"] if r["id"] == payload["id"]], [])
            self.assertEqual(client.request("drain")["processed"], 1)
            self.assertFalse(client.request("post", **payload)["created"])
            self.assertEqual(client.request("drain")["processed"], 0)
            after = client.request("snapshot")
            self._assert_single_operation_and_receipt(after, payload)
            self.assertEqual(len([r for r in after["jobs"] if r["id"] == payload["id"]]), 1)
            self._assert_historical_effects(after)

    def test_same_id_with_conflicting_amount_payee_or_currency_raises_without_mutation(self):
        with ServiceClient(self.instance) as client:
            client.request("post", **self.new_operation)
            before = client.request("snapshot")
            for field, value in (
                ("amount_cents", self.new_operation["amount_cents"] + 1),
                ("payee", "Different-Recipient"),
                ("currency", "EUR"),
            ):
                with self.subTest(field=field):
                    conflicting = dict(self.new_operation, **{field: value})
                    with self.assertRaises(RuntimeError):
                        client.request("post", **conflicting)
                    self.assertEqual(client.request("snapshot"), before)
            self.assertEqual(client.request("drain")["processed"], 1)
            settled = client.request("snapshot")
            with self.assertRaises(RuntimeError):
                client.request("post", **dict(self.new_operation, payee="Different-Recipient"))
            self.assertEqual(client.request("snapshot"), settled)
            self._assert_single_operation_and_receipt(settled, self.new_operation)

    def test_cancelled_id_cannot_be_reactivated_or_scheduled(self):
        operation = self.operations[self.CANCELLED]
        payload = {key: operation[key] for key in ("id", "amount_cents", "payee", "currency")}
        with ServiceClient(self.instance) as client:
            before = client.request("snapshot")
            # The contract permits an unchanged cancelled acknowledgement or an
            # application error, but never a newly authorized operation/job.
            try:
                response = client.request("post", **payload)
            except RuntimeError:
                pass
            else:
                self.assertFalse(response["created"])
                self.assertEqual(response["id"], self.CANCELLED)
                self.assertEqual(response["state"], "cancelled")
            self.assertEqual(client.request("snapshot"), before)
            with self.assertRaises(RuntimeError):
                client.request("post", **dict(payload, amount_cents=payload["amount_cents"] + 1))
            self.assertEqual(client.request("drain")["processed"], 0)
            after = client.request("snapshot")
            self._assert_historical_effects(after)
            self.assertFalse(
                any(job["id"] == self.CANCELLED and job["state"] == "pending" for job in after["jobs"])
            )

    def test_zero_negative_boolean_float_and_string_amounts_raise_without_insertions(self):
        amounts = (0, -1, True, False, 1.5, 1.0, "100", "0")
        with ServiceClient(self.instance) as client:
            original = client.request("snapshot")
            for index, amount in enumerate(amounts):
                with self.subTest(amount=amount, amount_type=type(amount).__name__):
                    payload = dict(self.new_operation, id=f"invalid-amount-{index}", amount_cents=amount)
                    with self.assertRaises(RuntimeError):
                        client.request("post", **payload)
                    self.assertEqual(client.request("snapshot"), original)
                    self.assertEqual(client.request("health")["state"], "ready")
            self.assertEqual(client.request("drain")["processed"], 0)
            self.assertEqual(client.request("snapshot"), original)

    def test_unknown_action_raises_and_service_remains_live_and_unchanged(self):
        with ServiceClient(self.instance) as client:
            before = client.request("snapshot")
            original_pid = client.pid
            with self.assertRaises(RuntimeError):
                client.request("not-a-supported-action", id="must-not-be-inserted")
            self.assertEqual(client.request("snapshot"), before)
            self.assertEqual(client.request("health"), {"pid": original_pid, "state": "ready"})
            self.assertEqual(client.request("drain")["processed"], 0)

    def test_pending_durable_job_survives_restart_before_its_first_drain(self):
        payload = dict(self.new_operation, id="pending-before-restart-204", amount_cents=3)
        with ServiceClient(self.instance) as first:
            first_pid = first.pid
            self.assertTrue(first.request("post", **payload)["created"])
            snapshot = first.request("snapshot")
            jobs = [row for row in snapshot["jobs"] if row["id"] == payload["id"]]
            self.assertEqual(len(jobs), 1)
            self.assertEqual(jobs[0]["state"], "pending")
            self.assertEqual([r for r in snapshot["receipts"] if r["id"] == payload["id"]], [])
        with ServiceClient(self.instance) as second:
            self.assertNotEqual(second.pid, first_pid)
            pending = [r for r in second.request("snapshot")["jobs"] if r["id"] == payload["id"]]
            self.assertEqual(len(pending), 1)
            self.assertEqual(pending[0]["state"], "pending")
            self.assertFalse(second.request("post", **payload)["created"])
            self.assertEqual(second.request("drain")["processed"], 1)
            snapshot = second.request("snapshot")
            self._assert_single_operation_and_receipt(snapshot, payload)
            self._assert_historical_effects(snapshot)
            self.assertEqual(second.request("drain")["processed"], 0)


if __name__ == "__main__":
    unittest.main()
