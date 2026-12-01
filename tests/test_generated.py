"""Seeded generated regression tests, NOT formal verification or Kiro PBT."""
import json
import random
import tempfile
import unittest
from pathlib import Path

from blackout.db import snapshot
from blackout.engine import search
from blackout.fixture import create_fixture


class GeneratedRecoveryTests(unittest.TestCase):
    def test_twelve_seeded_scenarios_without_fixed_ids_or_snapshot_labels(self):
        for seed in range(12):
            with self.subTest(seed=seed), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                rng = random.Random(seed)
                cancelled = f"C_{rng.randrange(10000, 99999)}"
                authorized = f"P_{rng.randrange(10000, 99999)}"
                payee = f"Account_{rng.randrange(100, 999)}"
                amount = rng.randrange(1, 10000000)
                manifest_path = create_fixture(root / "fixture", cancelled_id=cancelled, authorized_id=authorized, amount_cents=amount, payee=payee)
                manifest = json.loads(manifest_path.read_text())
                # Focus the generated family on the continuation property.
                manifest["ledger_snapshots"] = [manifest["ledger_snapshots"][0]]
                for i, item in enumerate(manifest["ledger_snapshots"]):
                    item["id"] = f"opaque_ledger_{seed}_{i}"
                for i, item in enumerate(manifest["executor_snapshots"]):
                    item["id"] = f"opaque_executor_{seed}_{i}"
                rng.shuffle(manifest["executor_snapshots"])
                unsatisfiable = seed % 3 == 0
                if unsatisfiable:
                    # Remove an actual artifact, not just a UI selector.
                    (manifest_path.parent / "snapshots" / "executor-current.sqlite").unlink()
                manifest_path.write_text(json.dumps(manifest))
                report = search(manifest_path, root / "run")
                if unsatisfiable:
                    self.assertEqual(report["status"], "no_acceptable_candidate")
                    self.assertIsNone(report["selected_instance"])
                    self.assertFalse(any(c["status"] == "acceptable" for c in report["candidates"]))
                else:
                    self.assertEqual(report["status"], "acceptable")
                    state = snapshot(Path(report["selected_instance"]))
                    receipts = {r["id"]: r for r in state["receipts"]}
                    self.assertNotIn(cancelled, receipts)
                    self.assertEqual(receipts[authorized]["amount_cents"], amount)
                    self.assertEqual(receipts[authorized]["payee"], payee)
                    accepted = [c for c in report["candidates"] if c["status"] == "acceptable"]
                    self.assertTrue(all(c["restart_probe"]["ok"] for c in accepted))


if __name__ == "__main__":
    unittest.main()
