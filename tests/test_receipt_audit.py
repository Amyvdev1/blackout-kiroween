"""Regression cases for distinguishing recovered records from receiver effects."""
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from blackout.audit import audit_sealed
from blackout.db import FILES, digest, drain, post_operation
from blackout.engine import search
from blackout.fixture import create_fixture


class ReceiptAuditTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.base = Path(directory.name)
        self.manifest = create_fixture(self.base / "fixture", cancelled_id="C", authorized_id="P")
        self.instance = self.manifest.parent / "source"
        self.reference = self.manifest.parent / "reference/sealed.json"

    def audit_readonly(self):
        files = [self.reference, *(self.instance / name for name in FILES)]
        before = [digest(path) for path in files]
        result = audit_sealed(self.instance, self.reference)
        self.assertEqual(before, [digest(path) for path in files])
        return result

    def test_missing_receipt_fails_even_when_ledger_is_complete(self):
        result = self.audit_readonly()
        self.assertFalse(result["ok"])
        self.assertEqual(result["missing"], [])
        self.assertEqual(result["missing_receipts"], ["P"])

    def test_receiver_evidence_matches_sealed_payload(self):
        drain(self.instance)
        with closing(sqlite3.connect(self.instance / "receiver.sqlite")) as db, db:
            db.execute("UPDATE receipts SET payee='Other' WHERE id='P'")
        result = self.audit_readonly()
        self.assertFalse(result["ok"])
        self.assertEqual(result["mismatches"], [])
        self.assertEqual(result["mismatched_receipts"], ["P"])

    def test_a_later_legitimate_operation_is_outside_historical_scope(self):
        post_operation(self.instance, id="later", amount_cents=1200, payee="LaterAccount")
        drain(self.instance)
        self.assertTrue(self.audit_readonly()["ok"])

    def test_reactivated_stale_executor_fails_independent_audit(self):
        manifest = json.loads(self.manifest.read_text())
        manifest["ledger_snapshots"] = [manifest["ledger_snapshots"][0]]
        manifest["executor_snapshots"] = [manifest["executor_snapshots"][0]]
        self.manifest.write_text(json.dumps(manifest))
        report = search(self.manifest, self.base / "stale")
        candidate = next(c for c in report["candidates"] if c["policy"] == "run")
        self.assertEqual(candidate["data_status"], "complete")
        self.assertEqual(candidate["status"], "rejected")
        self.instance = Path(candidate["instance"])
        result = self.audit_readonly()
        self.assertFalse(result["ok"])
        self.assertEqual(result["cancelled_receipts"], ["C"])

    def test_worker_off_rejects_existing_wrong_effect_even_with_partial_ledger(self):
        manifest = json.loads(self.manifest.read_text())
        entry = manifest["receiver_snapshot"]
        receiver = self.manifest.parent / entry["path"]
        with closing(sqlite3.connect(receiver)) as db, db:
            db.execute("INSERT INTO receipts VALUES ('C',25000,'Acct-A','USD')")
        entry["sha256"] = digest(receiver)
        manifest["executor_snapshots"] = [manifest["executor_snapshots"][1]]
        manifest["ledger_snapshots"] = manifest["ledger_snapshots"][:2]
        self.manifest.write_text(json.dumps(manifest))
        report = search(self.manifest, self.base / "contaminated")
        off = [c for c in report["candidates"] if c["policy"] == "off"]
        self.assertEqual({c["data_status"] for c in off}, {"complete", "partial"})
        for candidate in off:
            self.assertEqual(candidate["status"], "rejected")
            self.assertIn("cancelled_action_executed:C", candidate["reasons"])
            self.assertEqual([r["id"] for r in candidate["effects"]], ["C"])
            self.assertIsNone(candidate["worker_pid"])
