import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from scenarios import server_restore as drill


class ServerRestoreTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="blackout-server-test-")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_restart_recovers_unconfirmed_commit_and_rejects_conflict(self):
        result = drill.run(base_dir=self.root)
        self.assertEqual(result["verdict"], "accepted")
        self.assertEqual(result["http_state"]["receipts"], [r._asdict() for r in drill.CONTRACT])
        self.assertEqual(result["http_state"]["recovery_point"], 100)
        self.assertEqual(result["restored_service"]["schema_version"], 2)
        probe = result["probe"]
        self.assertEqual(len({r["pid"] for r in (result["initial_service"],
                             result["restored_service"], probe["restarted_service"])}), 3)
        self.assertTrue(probe["lost_confirmation_observed"])
        self.assertTrue(probe["passed"])
        self.assertEqual(probe["retry_http_status"], 200)
        self.assertFalse(probe["retry_created"])
        self.assertEqual(probe["conflict_http_status"], 409)
        expected_after = sorted([r._asdict() for r in (*drill.CONTRACT, drill.PROBE)], key=lambda r:r["id"])
        for stage in ("receipts_after_restart", "receipts_after_retry", "receipts_after_conflict"):
            self.assertEqual(probe[stage], expected_after)
        with closing(sqlite3.connect(self.root / "restored" / "service.sqlite")) as con:
            self.assertEqual(con.execute("SELECT COUNT(*) FROM receipts").fetchone()[0], 3)
            self.assertEqual(con.execute("SELECT sequence FROM recovery").fetchone()[0], 110)
        with closing(sqlite3.connect(self.root / "backups" / "current.sqlite")) as con:
            self.assertEqual(con.execute("SELECT COUNT(*) FROM receipts").fetchone()[0], 2)
        self.assertTrue(result["source_backup_unchanged"])

    def test_ready_current_point_wrong_payee_is_rejected(self):
        result = drill.run("wrong-payee", base_dir=self.root)
        self.assertTrue(result["restored_service"]["ready"])
        self.assertTrue(result["matching_schema"])
        self.assertTrue(result["matching_recovery_point"])
        self.assertEqual(result["mismatched_ids"], ["T-47"])
        self.assertEqual(result["http_state"]["receipts"][-1]["payee"], "Harbor Supply")
        self.assertEqual(result["verdict"], "rejected")
        self.assertIsNone(result["probe"])

    def test_ready_older_backup_is_incomplete(self):
        result = drill.run("older", base_dir=self.root)
        self.assertTrue(result["restored_service"]["ready"])
        self.assertEqual(result["missing_ids"], ["T-47"])
        self.assertEqual(result["http_state"]["recovery_point"], 90)
        self.assertFalse(result["matching_recovery_point"])
        self.assertEqual(result["verdict"], "incomplete")
        self.assertIsNone(result["probe"])

    def test_server_is_stopped_on_caller_failure(self):
        database = self.root / "database.sqlite"
        drill._initialize(database)
        with self.assertRaisesRegex(ValueError, "interrupt"):
            with drill._server(database, self.root / "ready") as (port, _):
                raise ValueError("interrupt")
        with self.assertRaises(OSError):
            drill._request(port, "GET", "/health")

    def test_existing_output_is_preserved(self):
        sentinel = self.root / "prior"
        sentinel.write_text("prior")
        with self.assertRaisesRegex(ValueError, "empty"):
            drill.run(base_dir=self.root)
        self.assertEqual(list(self.root.iterdir()), [sentinel])


if __name__ == "__main__":
    unittest.main()
