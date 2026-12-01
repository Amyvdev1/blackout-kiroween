import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from blackout.engine import search
from blackout.fixture import create_fixture
from blackout.inspection import inspect_candidate, portable_reason


class InspectionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.root = Path(tmp.name)
        manifest = create_fixture(cls.root / "fixture")
        cls.report = search(manifest, cls.root / "run")
        # Move the run so the originating machine's recorded absolute paths are stale.
        cls.run_dir = cls.root / "relocated"
        (cls.root / "run").rename(cls.run_dir)
        cls.report_path = cls.run_dir / "report.json"

    def cli(self, *args):
        return subprocess.run([sys.executable, "-m", "blackout", *map(str, args)],
                              capture_output=True, text=True, timeout=30)

    def test_compare_reads_both_relocated_instances_and_reports_decisions(self):
        command = self.cli("compare", self.report_path, "candidate-0001", "candidate-0003")
        self.assertEqual(command.returncode, 0, command.stderr)
        self.assertIn("candidate-0001", command.stdout)
        self.assertIn("candidate-0003", command.stdout)
        self.assertIn("rejected", command.stdout)
        self.assertIn("acceptable", command.stdout)
        self.assertIn("T-1, T-2", command.stdout)
        self.assertNotIn(str(self.root), command.stdout)

    def test_portable_brief_includes_observed_payload_and_refuses_overwrite(self):
        output = self.root / "brief.json"
        command = self.cli("brief", self.report_path, "candidate-0001", "--output", output)
        self.assertEqual(command.returncode, 0, command.stderr)
        data = output.read_bytes()
        brief = json.loads(data)
        self.assertEqual(brief["recorded_decision"], "rejected")
        evidence = brief["receiver_evidence"]
        self.assertEqual(evidence["verification"], "match")
        self.assertEqual(evidence["recorded_receipts"], evidence["observed_receipts"])
        self.assertEqual([r["id"] for r in evidence["observed_receipts"]], ["T-1", "T-2"])
        self.assertEqual(evidence["observed_receipts"][0]["amount_cents"], 25000)
        self.assertNotIn(str(self.root), str(brief))
        repeat = self.cli("brief", self.report_path, "candidate-0001", "--output", output)
        self.assertNotEqual(repeat.returncode, 0)
        self.assertEqual(output.read_bytes(), data)

    def test_reinspection_detects_changed_payload_and_additional_receipts(self):
        candidate = "candidate-0003"
        receiver = self.run_dir / "candidates" / candidate / "receiver.sqlite"
        with closing(sqlite3.connect(receiver)) as db, db:
            db.execute("INSERT INTO receipts VALUES ('T-3', 100, 'Later', 'USD')")
        try:
            result = inspect_candidate(self.run_dir, self.report, candidate)["receiver_evidence"]
            self.assertEqual(result["verification"], "additional_receipts_observed")
            self.assertEqual([r["id"] for r in result["observed_receipts"]], ["T-2", "T-3"])
            with closing(sqlite3.connect(receiver)) as db, db:
                db.execute("UPDATE receipts SET amount_cents=amount_cents+1 WHERE id='T-2'")
            result = inspect_candidate(self.run_dir, self.report, candidate)["receiver_evidence"]
            self.assertEqual(result["verification"], "recorded_receipts_changed_or_missing")
        finally:
            with closing(sqlite3.connect(receiver)) as db, db:
                db.execute("DELETE FROM receipts WHERE id='T-3'")
                original = next(row for row in self.report["candidates"] if row["id"] == candidate)
                db.execute("UPDATE receipts SET amount_cents=? WHERE id='T-2'", (original["effects"][0]["amount_cents"],))

    def test_unavailable_receiver_cannot_create_a_verified_brief(self):
        receiver = self.run_dir / "candidates/candidate-0004/receiver.sqlite"
        receiver.rename(receiver.with_suffix(".hold"))
        try:
            output = self.root / "missing.json"
            command = self.cli("brief", self.report_path, "candidate-0004", "--output", output)
            self.assertNotEqual(command.returncode, 0)
            self.assertFalse(output.exists())
            self.assertFalse(receiver.exists())
        finally:
            receiver.with_suffix(".hold").rename(receiver)

    def test_diagnostic_paths_are_excluded_and_ids_are_confined(self):
        self.assertEqual(portable_reason("PermissionError:C:\\private\\fixture"), "PermissionError")
        with self.assertRaises(ValueError):
            inspect_candidate(self.run_dir, self.report, "../candidate-0001")

    def test_incompatible_snapshot_does_not_verify_an_unobserved_empty_receiver(self):
        row = next(row for row in self.report["candidates"] if row["data_status"] == "incompatible")
        output = self.root / "incompatible.json"
        command = self.cli("brief", self.report_path, row["id"], "--output", output)
        self.assertEqual(command.returncode, 0, command.stderr)
        brief = json.loads(output.read_bytes())
        self.assertEqual(brief["recorded_decision"], "rejected")
        self.assertEqual(brief["receiver_evidence"], {
            "verification": "no_search_receipt_observation",
            "recorded_receipts": None, "observed_receipts": [],
        })

    def test_exact_empty_match_still_requires_two_observations(self):
        candidate = inspect_candidate(self.run_dir, self.report, "candidate-0002")
        self.assertEqual(candidate["recorded_decision"], "incomplete")
        self.assertEqual(candidate["receiver_evidence"], {
            "verification": "match", "recorded_receipts": [], "observed_receipts": [],
        })
