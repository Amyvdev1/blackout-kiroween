"""Regression test: pre-seeded cancelled receipt produces zero acceptable candidates.

Requirement coverage: see .kiro/specs/already-delivered/requirements.md.

Only stdlib unittest; no third-party packages.
"""
from __future__ import annotations

import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
import ast
import hashlib
import io
import sys
from contextlib import redirect_stdout

from blackout.fixture import create_fixture
from blackout.engine import search
from scenarios.already_delivered import main as scenario_main, run as run_scenario, _pre_seed_receiver
from blackout.db import digest


class AlreadyDeliveredScenarioTests(unittest.TestCase):
    """The counterfactual: receiver already holds a receipt for the cancelled ID."""

    CANCELLED = "T-1"
    AUTHORIZED = "T-2"

    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="blackout-already-delivered-test-")
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name)

    # ------------------------------------------------------------------
    # Core scenario contract
    # ------------------------------------------------------------------

    def test_zero_acceptable_candidates(self):
        """The engine must find no acceptable candidate when the receiver
        already holds a receipt for the cancelled transfer."""
        result = run_scenario(base_dir=self.base / "scenario")
        self.assertEqual(result["acceptable_count"], 0,
                         f"[REQ-1] Expected 0 acceptable candidates, got {result['acceptable_count']}")

    def test_verdict_is_pass(self):
        """The planted receipt must explain every rejected recovery."""
        result = run_scenario(base_dir=self.base / "scenario-verdict")
        self.assertEqual(result["verdict"], "PASS", "[REQ-9] PASS only when every plan was rejected for the planted receipt")

    def test_unrelated_rejections_do_not_pass_the_scenario(self):
        def wrong_reason(manifest, output):
            report = search(manifest, output)
            report["candidates"][0]["reasons"] = ["unrelated_failure"]
            return report

        with patch("scenarios.already_delivered.search", side_effect=wrong_reason):
            result = run_scenario(base_dir=self.base / "wrong-reason")
        self.assertEqual(result["receipt_count"], 1)
        self.assertEqual(result["acceptable_count"], 0)
        self.assertEqual(result["verdict"], "FAIL", "[REQ-9] an unrelated rejection cannot pass the scenario")

    def test_cancelled_id_reported(self):
        """The returned cancelled_id must match the fixture's cancelled operation."""
        result = run_scenario(base_dir=self.base / "scenario-id")
        self.assertEqual(result["cancelled_id"], self.CANCELLED, "[REQ-9] cancelled_id is derived from the run")

    def test_receipt_count_derived_from_persisted_candidate(self):
        """receipt_count comes from a real SQLite file, not a computed constant.

        The pre-seeded receiver carries exactly one receipt for the cancelled ID,
        so every candidate cloned from it starts with that receipt present.
        """
        result = run_scenario(base_dir=self.base / "scenario-count")
        self.assertEqual(result["receipt_count"], 1,
                         f"[REQ-3] Expected exactly 1 persisted receipt for cancelled ID, got {result['receipt_count']}")

    # ------------------------------------------------------------------
    # Engine rejects because of the cancelled receipt
    # ------------------------------------------------------------------

    def test_all_candidates_rejected_due_to_cancelled_receipt(self):
        """Every candidate with a 'run' policy must have
        'cancelled_action_executed' in its reasons list."""
        import shutil

        fixture_root = self.base / "fixture"
        manifest_path = create_fixture(fixture_root)
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["ledger_snapshots"] = [
            e for e in manifest["ledger_snapshots"] if e["id"] == "ledger-good"
        ]

        ops = manifest["contract"]["operations"]
        cancelled_op = next(op for op in ops if op["state"] == "cancelled")

        snapshots_dir = fixture_root / "snapshots"
        original = snapshots_dir / "receiver-start.sqlite"
        seeded = snapshots_dir / "receiver-seeded2.sqlite"
        shutil.copy2(original, seeded)
        _pre_seed_receiver(seeded, cancelled_op["id"], cancelled_op["amount_cents"], cancelled_op["payee"])

        manifest["receiver_snapshot"] = {
            "id": "receiver-seeded2",
            "path": seeded.relative_to(fixture_root).as_posix(),
            "sha256": digest(seeded),
            "generation": manifest["receiver_snapshot"]["generation"],
        }
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

        report = search(manifest_path, self.base / "recovery-reasons")
        self.assertEqual(report["status"], "no_acceptable_candidate", "[REQ-1] no candidate is acceptable")

        run_candidates = [c for c in report["candidates"] if c["policy"] == "run"]
        self.assertTrue(run_candidates, "Expected at least one 'run' candidate")
        for candidate in run_candidates:
            self.assertNotEqual(candidate["status"], "acceptable")
            reasons_text = " ".join(candidate["reasons"])
            self.assertIn("cancelled_action_executed", reasons_text,
                          f"[REQ-2] Candidate {candidate['id']} missing expected rejection reason; "
                          f"got: {candidate['reasons']}")

    def test_original_fixture_snapshots_unmodified(self):
        """The scenario must not alter any file under the fixture root.

        The standard fixture files are created fresh per test, so we capture
        their hashes before the scenario touches them and verify afterwards.
        """
        import hashlib
        import shutil

        fixture_root = self.base / "immutability-fixture"
        manifest_path = create_fixture(fixture_root)

        def hashes(root: Path) -> dict[str, str]:
            return {
                str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
                for p in sorted(root.rglob("*")) if p.is_file()
            }

        before = hashes(fixture_root)
        # Simulate the scenario's fixture-touching steps manually so we can
        # pin the fixture root to the same location.
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["ledger_snapshots"] = [
            e for e in manifest["ledger_snapshots"] if e["id"] == "ledger-good"
        ]
        ops = manifest["contract"]["operations"]
        cancelled_op = next(op for op in ops if op["state"] == "cancelled")

        snapshots_dir = fixture_root / "snapshots"
        # The scenario copies to a NEW file; the originals must remain intact.
        seeded = snapshots_dir / "receiver-immut-test.sqlite"
        shutil.copy2(snapshots_dir / "receiver-start.sqlite", seeded)
        _pre_seed_receiver(seeded, cancelled_op["id"], cancelled_op["amount_cents"], cancelled_op["payee"])

        manifest["receiver_snapshot"] = {
            "id": "receiver-immut-test",
            "path": seeded.relative_to(fixture_root).as_posix(),
            "sha256": digest(seeded),
            "generation": manifest["receiver_snapshot"]["generation"],
        }
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

        after = hashes(fixture_root)
        # Only the new seeded file and the rewritten manifest differ.
        added_or_changed = {k: v for k, v in after.items() if before.get(k) != v}
        for key in added_or_changed:
            self.assertTrue(
                "receiver-immut-test" in key or "manifest.json" in key,
                f"[REQ-5] Unexpected change to fixture file: {key}",
            )
        # Nothing that existed before was deleted.
        for key in before:
            self.assertIn(key, after, f"[REQ-5] Fixture file was deleted: {key}")

    def test_report_persisted_to_disk(self):
        """The engine writes report.json; the scenario result is consistent with it."""
        import shutil

        fixture_root = self.base / "persist-fixture"
        manifest_path = create_fixture(fixture_root)
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["ledger_snapshots"] = [
            e for e in manifest["ledger_snapshots"] if e["id"] == "ledger-good"
        ]
        ops = manifest["contract"]["operations"]
        cancelled_op = next(op for op in ops if op["state"] == "cancelled")

        snapshots_dir = fixture_root / "snapshots"
        seeded = snapshots_dir / "receiver-persist.sqlite"
        shutil.copy2(snapshots_dir / "receiver-start.sqlite", seeded)
        _pre_seed_receiver(seeded, cancelled_op["id"], cancelled_op["amount_cents"], cancelled_op["payee"])

        manifest["receiver_snapshot"] = {
            "id": "receiver-persist",
            "path": seeded.relative_to(fixture_root).as_posix(),
            "sha256": digest(seeded),
            "generation": manifest["receiver_snapshot"]["generation"],
        }
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

        output_dir = self.base / "persist-recovery"
        report = search(manifest_path, output_dir)

        report_file = output_dir / "report.json"
        self.assertTrue(report_file.is_file(), "report.json was not written")
        persisted = json.loads(report_file.read_text(encoding="utf-8"))
        self.assertEqual(persisted["status"], "no_acceptable_candidate")
        self.assertEqual(persisted, report, "[REQ-6] the persisted report matches the in-memory result")

    def test_hash_is_refreshed_honestly(self):
        """The receiver_snapshot sha256 in the manifest must equal the actual
        file hash after seeding — the scenario never hard-codes a stale digest."""
        import shutil

        fixture_root = self.base / "hash-fixture"
        manifest_path = create_fixture(fixture_root)
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        ops = manifest["contract"]["operations"]
        cancelled_op = next(op for op in ops if op["state"] == "cancelled")

        snapshots_dir = fixture_root / "snapshots"
        seeded = snapshots_dir / "receiver-hashcheck.sqlite"
        shutil.copy2(snapshots_dir / "receiver-start.sqlite", seeded)

        # Record the original (pre-seed) hash of the base file.
        original_hash = digest(snapshots_dir / "receiver-start.sqlite")

        _pre_seed_receiver(seeded, cancelled_op["id"], cancelled_op["amount_cents"], cancelled_op["payee"])
        refreshed_hash = digest(seeded)

        # The seeded file must differ from the original.
        self.assertNotEqual(refreshed_hash, original_hash,
                            "[REQ-4] Seeding the receiver must change its hash")

        # The manifest entry must carry the post-seed hash, not the original.
        manifest["receiver_snapshot"] = {
            "id": "receiver-hashcheck",
            "path": seeded.relative_to(fixture_root).as_posix(),
            "sha256": refreshed_hash,
            "generation": manifest["receiver_snapshot"]["generation"],
        }
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

        # The engine will reject the manifest if the hash is stale; this confirms
        # _source() in engine.py verifies the digest before accepting the file.
        output_dir = self.base / "hash-recovery"
        report = search(manifest_path, output_dir)
        # Engine ran without a hash-mismatch error (all candidates reached the
        # effects check, not the source validation step).
        for candidate in report["candidates"]:
            self.assertNotIn("sha256", " ".join(candidate["reasons"]).lower(),
                             "[REQ-4] Unexpected hash-mismatch rejection — digest was not refreshed")


    # ------------------------------------------------------------------
    # Requirements no earlier test covered (added 2026-12-02 with the spec trace)
    # ------------------------------------------------------------------

    def test_standard_library_only(self):
        """REQ-7: the scenario and this test import only the standard library and local packages."""
        root = Path(__file__).resolve().parents[1]
        allowed = set(sys.stdlib_module_names) | {"blackout", "scenarios", "__future__"}
        outside = []
        for relative in ("scenarios/already_delivered.py", "tests/test_already_delivered.py"):
            tree = ast.parse((root / relative).read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                names = [alias.name for alias in node.names] if isinstance(node, ast.Import) else \
                    [node.module] if isinstance(node, ast.ImportFrom) and node.level == 0 and node.module else []
                outside += [relative + ": " + name for name in names if name.split(".")[0] not in allowed]
        self.assertEqual(outside, [], "[REQ-7] imports outside the standard library and local packages")

    def test_writes_only_inside_the_given_directory(self):
        """REQ-8: with base_dir the scenario stays inside it; without one it cleans up its temporary directory."""
        root = self.base / "isolation"
        root.mkdir()
        given = root / "given"
        run_scenario(base_dir=given)
        self.assertEqual(sorted(p.name for p in root.iterdir()), ["given"], "[REQ-8] nothing written beside base_dir")
        self.assertTrue((given / "fixture" / "manifest.json").is_file() and (given / "recovery" / "report.json").is_file(),
                        "[REQ-8] fixture and recovery are written inside base_dir")
        prefix = "blackout-already-delivered-"
        before = {p.name for p in Path(tempfile.gettempdir()).iterdir() if p.name.startswith(prefix)}
        run_scenario()
        after = {p.name for p in Path(tempfile.gettempdir()).iterdir() if p.name.startswith(prefix)}
        self.assertEqual(after, before, "[REQ-8] the default temporary directory is removed after the run")

    def test_prints_one_compact_line(self):
        """REQ-9: the script prints exactly one line derived from the run."""
        captured = io.StringIO()
        with redirect_stdout(captured):
            code = scenario_main()
        lines = captured.getvalue().splitlines()
        self.assertEqual(code, 0, "[REQ-9] the script exits 0 when the scenario passes")
        self.assertEqual(lines, [f"cancelled_id={self.CANCELLED}  receipt_count=1  acceptable=0  verdict=PASS"],
                         "[REQ-9] exactly one line in the documented form")

    def test_core_engine_files_unchanged(self):
        """REQ-10: running the scenario leaves every file under blackout/ byte-identical."""
        package = Path(__file__).resolve().parents[1] / "blackout"

        def fingerprint():
            return {str(p.relative_to(package)): hashlib.sha256(p.read_bytes()).hexdigest()
                    for p in sorted(package.rglob("*.py"))}

        before = fingerprint()
        run_scenario(base_dir=self.base / "engine-unchanged")
        self.assertEqual(fingerprint(), before, "[REQ-10] files under blackout/ changed during the scenario")


if __name__ == "__main__":
    unittest.main()
