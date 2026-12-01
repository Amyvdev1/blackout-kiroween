"""Recovery contract tests; only stdlib unittest and the public BLACKOUT API."""

import hashlib
import itertools
import json
import shutil
from contextlib import closing
import sqlite3
import tempfile
import unittest
from pathlib import Path

from blackout.audit import audit_sealed
from blackout.engine import search
from blackout.fixture import create_fixture


class RecoveryTests(unittest.TestCase):
    CANCELLED = "T-1"
    AUTHORIZED = "T-2"

    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="blackout-recovery-test-")
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name)
        self.root = self.base / "fixture"
        self.manifest_path = create_fixture(self.root)
        self.run_number = 0

    def _manifest(self):
        return json.loads(self.manifest_path.read_text(encoding="utf-8"))

    def _write_manifest(self, manifest):
        self.manifest_path.write_text(
            json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
        )

    def _restrict(self, *, ledgers=None, executors=None):
        manifest = self._manifest()
        for key, allowed in (
            ("ledger_snapshots", ledgers),
            ("executor_snapshots", executors),
        ):
            if allowed is not None:
                manifest[key] = [
                    entry for entry in manifest[key] if entry["id"] in allowed
                ]
        self._write_manifest(manifest)
        return manifest

    def _search(self):
        self.run_number += 1
        return search(self.manifest_path, self.base / f"recovery-{self.run_number}")

    def _candidate(self, report, ledger, executor, policy):
        matches = [
            candidate
            for candidate in report["candidates"]
            if (candidate["ledger_id"], candidate["executor_id"], candidate["policy"])
            == (ledger, executor, policy)
        ]
        self.assertEqual(len(matches), 1)
        return matches[0]

    def _assert_no_winner(self, report):
        self.assertEqual(report["status"], "no_acceptable_candidate")
        self.assertIsNone(report["selected_instance"])
        self.assertFalse(
            any(c["status"] == "acceptable" for c in report["candidates"])
        )

    def _assert_invalid_input_rejected(self):
        # Requirement 9 allows either an explicit validation error or a report
        # with no acceptable candidate. Arbitrary implementation crashes fail.
        try:
            report = self._search()
        except (ValueError, RuntimeError, OSError):
            return
        self._assert_no_winner(report)

    @staticmethod
    def _rows(database, table):
        with closing(sqlite3.connect(f"{database.as_uri()}?mode=ro", uri=True)) as connection, connection:
            connection.row_factory = sqlite3.Row
            return [dict(row) for row in connection.execute(f"SELECT * FROM {table}")]

    @staticmethod
    def _hashes(root):
        return {
            str(path.relative_to(root)): hashlib.sha256(path.read_bytes()).hexdigest()
            for path in sorted(root.rglob("*"))
            if path.is_file()
        }

    def test_real_stale_effects_off_incompleteness_and_current_restart_probe(self):
        self._restrict(ledgers={"ledger-good"})
        report = self._search()

        stale = self._candidate(report, "ledger-good", "executor-stale", "run")
        self.assertEqual(stale["status"], "rejected")
        self.assertEqual(stale["data_status"], "complete")
        stale_receipts = self._rows(Path(stale["instance"]) / "receiver.sqlite", "receipts")
        self.assertCountEqual([r["id"] for r in stale_receipts], [self.CANCELLED, self.AUTHORIZED])
        self.assertCountEqual(
            [r["id"] for r in stale["effects"]], [self.CANCELLED, self.AUTHORIZED]
        )

        off = self._candidate(report, "ledger-good", "executor-current", "off")
        self.assertEqual(off["status"], "incomplete")
        self.assertNotIn(self.AUTHORIZED, [r["id"] for r in off["effects"]])
        off_receipts = self._rows(Path(off["instance"]) / "receiver.sqlite", "receipts")
        self.assertNotIn(self.AUTHORIZED, [r["id"] for r in off_receipts])

        current = self._candidate(report, "ledger-good", "executor-current", "run")
        self.assertEqual(current["status"], "acceptable")
        self.assertEqual(current["data_status"], "complete")
        self.assertIsInstance(current["restart_probe"], dict)
        self.assertTrue(current["restart_probe"])
        self.assertEqual(report["status"], "acceptable")
        self.assertEqual(Path(report["selected_instance"]), Path(current["instance"]))
        self.assertTrue(Path(current["instance"]).is_absolute())
        receipts = self._rows(Path(current["instance"]) / "receiver.sqlite", "receipts")
        self.assertEqual([r["id"] for r in receipts], [self.AUTHORIZED])
        self.assertEqual([r["id"] for r in current["effects"]], [self.AUTHORIZED])
        expected = {op["id"]: op for op in self._manifest()["contract"]["operations"]}
        for receipt in stale_receipts + receipts:
            for field in ("amount_cents", "payee", "currency"):
                self.assertEqual(receipt[field], expected[receipt["id"]][field])

    def test_report_exhausts_exactly_manifest_pairs_and_both_policies(self):
        manifest = self._manifest()
        report = self._search()
        expected = set(
            itertools.product(
                [entry["id"] for entry in manifest["ledger_snapshots"]],
                [entry["id"] for entry in manifest["executor_snapshots"]],
                ("run", "off"),
            )
        )
        actual = [
            (c["ledger_id"], c["executor_id"], c["policy"])
            for c in report["candidates"]
        ]
        self.assertCountEqual(actual, expected)
        self.assertEqual(len({c["id"] for c in report["candidates"]}), len(actual))
        for candidate in report["candidates"]:
            self.assertTrue(
                {
                    "id", "ledger_id", "executor_id", "policy", "status",
                    "data_status", "reasons", "instance", "effects", "restart_probe",
                }.issubset(candidate)
            )
            self.assertIn(candidate["status"], {"acceptable", "rejected", "incomplete"})
            self.assertIn(
                candidate["data_status"],
                {"complete", "partial", "invalid", "incompatible", "unknown"},
            )
            self.assertIsInstance(candidate["reasons"], list)
            self.assertTrue(all(isinstance(reason, str) for reason in candidate["reasons"]))
            self.assertIsInstance(candidate["effects"], list)
        persisted = json.loads(
            (self.base / "recovery-1" / "report.json").read_text(encoding="utf-8")
        )
        self.assertEqual(persisted, report)

    def test_removing_current_manifest_entry_cannot_reuse_previous_winner(self):
        self._restrict(ledgers={"ledger-good"})
        first = self._search()
        self.assertEqual(first["status"], "acceptable")
        previous = Path(first["selected_instance"])
        self.assertTrue(previous.is_dir())
        self._restrict(executors={"executor-stale"})
        second = self._search()
        self._assert_no_winner(second)
        self.assertTrue(previous.is_dir())
        self.assertNotIn("executor-current", [c["executor_id"] for c in second["candidates"]])
        self.assertTrue((self.base / "recovery-2" / "report.json").is_file())

    def test_deleting_current_snapshot_file_cannot_reuse_previous_winner(self):
        manifest = self._restrict(ledgers={"ledger-good"})
        first = self._search()
        self.assertEqual(first["status"], "acceptable")
        current = next(e for e in manifest["executor_snapshots"] if e["id"] == "executor-current")
        (self.root / current["path"]).unlink()
        second = self._search()
        self._assert_no_winner(second)
        self.assertTrue(Path(first["selected_instance"]).is_dir())

    def test_stale_only_never_has_an_acceptable_candidate(self):
        self._restrict(ledgers={"ledger-good"}, executors={"executor-stale"})
        report = self._search()
        self._assert_no_winner(report)
        run = self._candidate(report, "ledger-good", "executor-stale", "run")
        self.assertEqual(run["status"], "rejected")
        self.assertIn(self.CANCELLED, [receipt["id"] for receipt in run["effects"]])

    def test_empty_snapshot_sets_never_synthesize_a_candidate(self):
        original = self._manifest()
        for empty_keys in (
            ("ledger_snapshots",),
            ("executor_snapshots",),
            ("ledger_snapshots", "executor_snapshots"),
        ):
            with self.subTest(empty_keys=empty_keys):
                manifest = json.loads(json.dumps(original))
                for key in empty_keys:
                    manifest[key] = []
                self._write_manifest(manifest)
                report = self._search()
                self._assert_no_winner(report)
                self.assertEqual(report["candidates"], [])

    def test_wrong_payee_is_invalid_even_when_ids_and_amounts_match(self):
        manifest = self._restrict(
            ledgers={"ledger-wrong-payee"}, executors={"executor-current"}
        )
        snapshot = manifest["ledger_snapshots"][0]
        rows = self._rows(self.root / snapshot["path"], "operations")
        expected = {op["id"]: op for op in manifest["contract"]["operations"]}
        wrong = [row for row in rows if row["payee"] != expected[row["id"]]["payee"]]
        self.assertTrue(wrong)
        for row in wrong:
            self.assertEqual(row["amount_cents"], expected[row["id"]]["amount_cents"])
        report = self._search()
        self._assert_no_winner(report)
        self.assertTrue(all(c["data_status"] == "invalid" for c in report["candidates"]))

    def test_missing_rows_remain_partial_and_are_never_inserted_from_reference(self):
        manifest = self._restrict(ledgers={"ledger-missing"}, executors={"executor-current"})
        snapshot = manifest["ledger_snapshots"][0]
        present = {r["id"] for r in self._rows(self.root / snapshot["path"], "operations")}
        required = {op["id"] for op in manifest["contract"]["operations"]}
        missing = required - present
        self.assertTrue(missing)
        report = self._search()
        self._assert_no_winner(report)
        for candidate in report["candidates"]:
            self.assertEqual(candidate["data_status"], "partial")
            if candidate["instance"] is not None:
                ledger = Path(candidate["instance"]) / "ledger.sqlite"
                if ledger.is_file():
                    recovered = {r["id"] for r in self._rows(ledger, "operations")}
                    self.assertTrue(missing.isdisjoint(recovered))

    def test_incompatible_schema_is_not_an_acceptable_empty_database(self):
        self._restrict(ledgers={"ledger-incompatible"}, executors={"executor-current"})
        report = self._search()
        self._assert_no_winner(report)
        self.assertTrue(report["candidates"])
        self.assertTrue(
            all(c["data_status"] == "incompatible" for c in report["candidates"])
        )

    def test_tampered_snapshot_hash_rejects_otherwise_compatible_input(self):
        manifest = self._restrict(ledgers={"ledger-good"}, executors={"executor-current"})
        entry = manifest["executor_snapshots"][0]
        with (self.root / entry["path"]).open("ab") as stream:
            stream.write(b"\nBLACKOUT-integrity-test\n")
        self.assertNotEqual(
            hashlib.sha256((self.root / entry["path"]).read_bytes()).hexdigest(),
            entry["sha256"],
        )
        self._assert_invalid_input_rejected()

    def test_candidates_have_isolated_receiver_files_and_actual_receipts(self):
        self._restrict(ledgers={"ledger-good"})
        report = self._search()
        paths = []
        inodes = []
        for candidate in report["candidates"]:
            receiver = Path(candidate["instance"]) / "receiver.sqlite"
            paths.append(receiver.resolve())
            inodes.append((receiver.stat().st_dev, receiver.stat().st_ino))
            actual = self._rows(receiver, "receipts")
            self.assertCountEqual(
                [row["id"] for row in actual],
                [row["id"] for row in candidate["effects"]],
            )
            if candidate["policy"] == "off":
                self.assertEqual(actual, [])
            elif candidate["executor_id"] == "executor-current":
                self.assertEqual([r["id"] for r in actual], [self.AUTHORIZED])
            else:
                self.assertCountEqual(
                    [r["id"] for r in actual], [self.CANCELLED, self.AUTHORIZED]
                )
        self.assertEqual(len(set(paths)), len(paths))
        self.assertEqual(len(set(inodes)), len(inodes))

    def test_original_backup_and_sealed_reference_bytes_are_immutable(self):
        self.assertTrue((self.root / "reference" / "sealed.json").is_file())
        before = self._hashes(self.root)
        report = self._search()
        self.assertEqual(report["status"], "acceptable")
        self.assertEqual(self._hashes(self.root), before)

    def test_nondefault_identifiers_payees_and_shared_integer_amounts(self):
        configurations = (
            ("cancelled-845", "approved-913", 73019, "Acct-Zeta-42"),
            ("C:invoice-884", "P:invoice-901", 17, "Beneficiary-Other"),
        )
        for index, (cancelled, authorized, amount, payee) in enumerate(configurations):
            with self.subTest(cancelled=cancelled, amount=amount, payee=payee):
                root = self.base / f"custom-fixture-{index}"
                manifest_path = create_fixture(
                    root, cancelled_id=cancelled, authorized_id=authorized,
                    amount_cents=amount, payee=payee,
                )
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                manifest["ledger_snapshots"] = [
                    e for e in manifest["ledger_snapshots"] if e["id"] == "ledger-good"
                ]
                manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
                report = search(manifest_path, self.base / f"custom-output-{index}")
                self.assertEqual(report["status"], "acceptable")
                current = self._candidate(report, "ledger-good", "executor-current", "run")
                stale = self._candidate(report, "ledger-good", "executor-stale", "run")
                self.assertEqual(current["status"], "acceptable")
                self.assertEqual(stale["status"], "rejected")
                self.assertCountEqual([r["id"] for r in stale["effects"]], [cancelled, authorized])
                receipts = self._rows(Path(report["selected_instance"]) / "receiver.sqlite", "receipts")
                self.assertEqual([r["id"] for r in receipts], [authorized])
                for receipt in stale["effects"] + receipts:
                    self.assertEqual(receipt["amount_cents"], amount)
                    self.assertEqual(receipt["payee"], payee)
                    self.assertEqual(receipt["currency"], "USD")

    def test_search_does_not_require_the_sealed_reference(self):
        self._restrict(ledgers={"ledger-good"}, executors={"executor-current"})
        (self.root / "reference" / "sealed.json").unlink()
        report = self._search()
        self.assertEqual(report["status"], "acceptable")
        self.assertFalse((self.root / "reference" / "sealed.json").exists())
        receipts = self._rows(Path(report["selected_instance"]) / "receiver.sqlite", "receipts")
        self.assertEqual([r["id"] for r in receipts], [self.AUTHORIZED])

    def test_sealed_audit_detects_a_missing_historical_row_without_repair(self):
        self._restrict(ledgers={"ledger-good"}, executors={"executor-current"})
        report = self._search()
        self.assertEqual(report["status"], "acceptable")
        instance = Path(report["selected_instance"])
        reference = self.root / "reference" / "sealed.json"
        original_reference_hash = hashlib.sha256(reference.read_bytes()).hexdigest()
        before_healthy_audit = self._hashes(instance)
        healthy = audit_sealed(instance, reference)
        self.assertTrue(healthy["ok"])
        self.assertEqual(healthy["missing"], [])
        self.assertEqual(healthy["mismatches"], [])
        self.assertEqual(self._hashes(instance), before_healthy_audit)
        with closing(sqlite3.connect(instance / "ledger.sqlite")) as connection, connection:
            connection.execute("DELETE FROM operations WHERE id = ?", (self.AUTHORIZED,))
        before_failed_audit = self._hashes(instance)
        failed = audit_sealed(instance, reference)
        self.assertFalse(failed["ok"])
        self.assertIn(self.AUTHORIZED, failed["missing"])
        self.assertEqual(self._hashes(instance), before_failed_audit)
        self.assertNotIn(
            self.AUTHORIZED,
            [r["id"] for r in self._rows(instance / "ledger.sqlite", "operations")],
        )
        self.assertEqual(hashlib.sha256(reference.read_bytes()).hexdigest(), original_reference_hash)

    def test_path_escape_is_rejected_even_with_a_matching_hash(self):
        manifest = self._restrict(ledgers={"ledger-good"}, executors={"executor-current"})
        entry = manifest["executor_snapshots"][0]
        outside = self.base / "outside-executor.sqlite"
        shutil.copyfile(self.root / entry["path"], outside)
        outside_hash = hashlib.sha256(outside.read_bytes()).hexdigest()
        entry["path"] = "../outside-executor.sqlite"
        entry["sha256"] = outside_hash
        self._write_manifest(manifest)
        self._assert_invalid_input_rejected()
        self.assertEqual(hashlib.sha256(outside.read_bytes()).hexdigest(), outside_hash)

    def test_invalid_format_and_absent_public_contract_are_not_approval(self):
        original = self._restrict(ledgers={"ledger-good"}, executors={"executor-current"})
        for mutation in ("format_version", "contract"):
            with self.subTest(mutation=mutation):
                manifest = json.loads(json.dumps(original))
                if mutation == "format_version":
                    manifest["format_version"] = 999
                else:
                    del manifest["contract"]
                self._write_manifest(manifest)
                self._assert_invalid_input_rejected()

    def test_existing_output_directory_is_never_reused(self):
        self._restrict(ledgers={"ledger-good"}, executors={"executor-current"})
        report = self._search()
        self.assertEqual(report["status"], "acceptable")
        output = self.base / "recovery-1"
        before = self._hashes(output)
        with self.assertRaises((ValueError, RuntimeError, FileExistsError)):
            search(self.manifest_path, output)
        self.assertEqual(self._hashes(output), before)
        empty = self.base / "already-existing-empty-output"
        empty.mkdir()
        with self.assertRaises((ValueError, RuntimeError, FileExistsError)):
            search(self.manifest_path, empty)
        self.assertEqual(list(empty.iterdir()), [])

    def test_selection_prefers_newest_generations_and_breaks_ties_stably(self):
        manifest = self._manifest()
        good = next(e for e in manifest["ledger_snapshots"] if e["id"] == "ledger-good")
        current = next(e for e in manifest["executor_snapshots"] if e["id"] == "executor-current")
        # These are real compatible snapshots, relabelled, not canned verdicts.
        manifest["ledger_snapshots"] = [
            dict(good, id="ledger-older", generation=3),
            dict(good, id="ledger-newest", generation=31),
        ]
        manifest["executor_snapshots"] = [
            dict(current, id="executor-older", generation=4),
            dict(current, id="executor-newest", generation=41),
        ]
        self._write_manifest(manifest)
        report = self._search()
        expected = self._candidate(report, "ledger-newest", "executor-newest", "run")
        self.assertEqual(expected["status"], "acceptable")
        self.assertEqual(report["selected_instance"], expected["instance"])

        manifest["ledger_snapshots"] = [
            dict(good, id="ledger-z", generation=31),
            dict(good, id="ledger-a", generation=31),
        ]
        manifest["executor_snapshots"] = [
            dict(current, id="executor-z", generation=41),
            dict(current, id="executor-a", generation=41),
        ]
        self._write_manifest(manifest)
        tied = self._search()
        self.assertEqual(tied["status"], "acceptable")
        first_winner = next(c for c in tied["candidates"] if c["instance"] == tied["selected_instance"])
        manifest["ledger_snapshots"].reverse()
        manifest["executor_snapshots"].reverse()
        self._write_manifest(manifest)
        reordered = self._search()
        self.assertEqual(reordered["status"], "acceptable")
        second_winner = next(
            c for c in reordered["candidates"] if c["instance"] == reordered["selected_instance"]
        )
        self.assertEqual(
            (first_winner["ledger_id"], first_winner["executor_id"], first_winner["policy"]),
            (second_winner["ledger_id"], second_winner["executor_id"], second_winner["policy"]),
        )


if __name__ == "__main__":
    unittest.main()
