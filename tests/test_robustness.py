"""Additional negative controls found while preparing the review package."""
import json
import shutil
from contextlib import closing
import sqlite3
import tempfile
import unittest
from pathlib import Path

from blackout.audit import audit_sealed
from blackout.db import digest, drain, read_table
from blackout.engine import _data_status, _effects_status, search
from blackout.fixture import create_fixture


class RobustnessTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="blackout-robustness-")
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name)
        self.manifest_path = create_fixture(self.base / "fixture")
        self.instance = self.base / "instance"
        self.instance.mkdir()
        snapshots = self.manifest_path.parent / "snapshots"
        for source, dest in (("ledger-good", "ledger"), ("executor-current", "executor"), ("receiver-start", "receiver")):
            shutil.copyfile(snapshots / f"{source}.sqlite", self.instance / f"{dest}.sqlite")
        drain(self.instance)
        self.reference = self.base / "fixture/reference/sealed.json"

    def test_empty_malformed_duplicate_and_boolean_version_references_are_not_approval(self):
        original = json.loads(self.reference.read_text(encoding="utf-8"))
        bad_references = [
            {"format_version": 1, "operations": []},
            {"format_version": True, "operations": original["operations"]},
            {"format_version": 1, "operations": [{"id": "T-1"}]},
            {"format_version": 1, "operations": [original["operations"][0]] * 2},
            {"format_version": 1, "operations": [dict(original["operations"][0], amount_cents=True)]},
        ]
        for index, reference in enumerate(bad_references):
            with self.subTest(case=index):
                self.reference.write_text(json.dumps(reference), encoding="utf-8")
                before = (self.instance / "ledger.sqlite").read_bytes()
                with self.assertRaises(ValueError):
                    audit_sealed(self.instance, self.reference)
                self.assertEqual((self.instance / "ledger.sqlite").read_bytes(), before)

    def test_sealed_audit_detects_wrong_payee_without_changing_totals_or_repairing(self):
        self.assertTrue(audit_sealed(self.instance, self.reference)["ok"])
        database = self.instance / "ledger.sqlite"
        with closing(sqlite3.connect(database)) as connection, connection:
            total_before = connection.execute("SELECT sum(amount_cents) FROM operations").fetchone()[0]
            connection.execute("UPDATE operations SET payee='Unexpected-Recipient' WHERE id='T-2'")
            total_after = connection.execute("SELECT sum(amount_cents) FROM operations").fetchone()[0]
        self.assertEqual(total_before, total_after)
        before = database.read_bytes()
        result = audit_sealed(self.instance, self.reference)
        self.assertFalse(result["ok"])
        self.assertEqual(result["missing"], [])
        self.assertEqual(result["mismatches"], ["T-2"])
        self.assertEqual(database.read_bytes(), before)

    def test_wrong_payee_fixture_is_wrong_for_the_sentinel_payee_too(self):
        manifest_path = create_fixture(self.base / "custom", payee="Other-Account")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        rows = read_table(manifest_path.parent / "snapshots/ledger-wrong-payee.sqlite", "operations")
        self.assertNotEqual(next(row["payee"] for row in rows if row["id"] == "T-2"), "Other-Account")
        manifest["ledger_snapshots"] = [entry for entry in manifest["ledger_snapshots"] if entry["id"] == "ledger-wrong-payee"]
        manifest["executor_snapshots"] = [entry for entry in manifest["executor_snapshots"] if entry["id"] == "executor-current"]
        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
        report = search(manifest_path, self.base / "custom-search")
        self.assertEqual(report["status"], "no_acceptable_candidate")
        self.assertTrue(all(candidate["data_status"] == "invalid" for candidate in report["candidates"]))

    def test_duplicate_rows_fail_closed_in_both_status_checks(self):
        manifest = json.loads(self.manifest_path.read_text(encoding="utf-8"))
        operations = manifest["contract"]["operations"]
        repeated_ledger = operations + [dict(operations[0])]
        data_status, _ = _data_status(repeated_ledger, operations)
        self.assertEqual(data_status, "invalid")
        authorized = next(operation for operation in operations if operation["state"] == "authorized")
        receipt = {key: authorized[key] for key in ("id", "amount_cents", "payee", "currency")}
        effect_status, _ = _effects_status([receipt, dict(receipt)], operations)
        self.assertEqual(effect_status, "rejected")

    def test_real_snapshots_without_primary_keys_cannot_pass_with_duplicates(self):
        for kind, table in (("ledger", "operations"), ("receiver", "receipts")):
            with self.subTest(kind=kind):
                manifest_path = create_fixture(self.base / f"bad-schema-{kind}")
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                manifest["ledger_snapshots"] = [entry for entry in manifest["ledger_snapshots"] if entry["id"] == "ledger-good"]
                manifest["executor_snapshots"] = [entry for entry in manifest["executor_snapshots"] if entry["id"] == "executor-current"]
                entry = manifest["ledger_snapshots"][0] if kind == "ledger" else manifest["receiver_snapshot"]
                database = manifest_path.parent / entry["path"]
                with closing(sqlite3.connect(database)) as connection, connection:
                    connection.execute(f"ALTER TABLE {table} RENAME TO previous_table")
                    state = ", state TEXT NOT NULL" if kind == "ledger" else ""
                    connection.execute(f"CREATE TABLE {table} (id TEXT, amount_cents INTEGER NOT NULL, payee TEXT NOT NULL, currency TEXT NOT NULL{state})")
                    if kind == "ledger":
                        connection.execute(f"INSERT INTO {table} SELECT * FROM previous_table")
                        connection.execute(f"INSERT INTO {table} SELECT * FROM previous_table")
                    else:
                        authorized = next(op for op in manifest["contract"]["operations"] if op["state"] == "authorized")
                        values = tuple(authorized[key] for key in ("id", "amount_cents", "payee", "currency"))
                        connection.executemany(f"INSERT INTO {table} VALUES (?,?,?,?)", [values, values])
                    connection.execute("DROP TABLE previous_table")
                entry["sha256"] = digest(database)
                manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
                report = search(manifest_path, self.base / f"bad-schema-output-{kind}")
                self.assertEqual(report["status"], "no_acceptable_candidate")
                self.assertIsNone(report["selected_instance"])
                self.assertTrue(all(candidate["data_status"] == "incompatible" for candidate in report["candidates"]))


if __name__ == "__main__":
    unittest.main()
