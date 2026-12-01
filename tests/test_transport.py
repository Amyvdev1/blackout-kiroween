"""Real-process regression for timeout/desynchronization, without sleeps or mocks."""
import sqlite3
import tempfile
import unittest
from pathlib import Path

from blackout.db import backup
from blackout.fixture import create_fixture
from blackout.process import ServiceClient


class TransportTests(unittest.TestCase):
    def test_timeout_terminates_child_and_cannot_reuse_a_late_response(self):
        with tempfile.TemporaryDirectory(prefix="blackout-timeout-") as temporary:
            root = Path(temporary)
            manifest = create_fixture(root / "fixture")
            instance = root / "instance"
            instance.mkdir()
            for source, target in (("ledger-good", "ledger"), ("executor-current", "executor"), ("receiver-start", "receiver")):
                backup(manifest.parent / "snapshots" / f"{source}.sqlite", instance / f"{target}.sqlite")
            with ServiceClient(instance) as client:
                child = client.process
                client.timeout = 0.05
                lock = sqlite3.connect(instance / "ledger.sqlite")
                try:
                    lock.execute("BEGIN EXCLUSIVE")
                    with self.assertRaises(RuntimeError):
                        client.request("post", id="timeout-operation", amount_cents=9, payee="Timeout-Recipient")
                    self.assertIsNone(client.process)
                    with self.assertRaises(RuntimeError):
                        client.request("snapshot")
                    self.assertIsNotNone(child.poll())
                finally:
                    lock.rollback()
                    lock.close()


if __name__ == "__main__":
    unittest.main()
