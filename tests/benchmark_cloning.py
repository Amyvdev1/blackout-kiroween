"""From the project root: python tests/benchmark_cloning.py (four runs per mode)."""
import statistics
import sys
import tempfile
import time
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from blackout import engine
from blackout.db import digest
from blackout.fixture import create_fixture


def direct_backup(source, sha256, destination, cache):
    engine.backup(source, destination)


def outcomes(report):
    rows = []
    for candidate in report["candidates"]:
        probe = candidate["restart_probe"]
        rows.append((
            candidate["id"], candidate["status"], candidate["data_status"],
            candidate["reasons"], candidate["effects"], candidate["inputs"],
            probe and (probe["ok"], probe["ledger_rows"], probe["receiver_rows"],
                       probe["first_pid"] != probe["second_pid"]),
        ))
    return report["selected_candidate"], rows


def benchmark(base):
    manifest = create_fixture(base / "fixture")
    inputs = sorted(manifest.parent.rglob("*.sqlite"))
    original = [digest(path) for path in inputs]
    expected = None
    samples = {"direct": [], "cached": []}
    for index, mode in enumerate(("direct", "cached", "cached", "direct") * 2):
        with ExitStack() as controls:
            if mode == "direct":
                controls.enter_context(patch.object(engine, "_clone_input", direct_backup))
            count = controls.enter_context(patch.object(engine, "backup", wraps=engine.backup))
            started = time.perf_counter()
            report = engine.search(manifest, base / str(index))
            elapsed = time.perf_counter() - started
        current = outcomes(report)
        if expected is None:
            expected = current
        if current != expected or report["selected_candidate"] != "candidate-0003":
            raise AssertionError("Recovery outcomes changed")
        if [digest(path) for path in inputs] != original:
            raise AssertionError("Input snapshots changed")
        samples[mode].append(elapsed)
        print(f"{mode}: {elapsed:.3f} seconds, {count.call_count} SQLite backups", flush=True)
    for mode, values in samples.items():
        print(f"{mode} median: {statistics.median(values):.3f} seconds")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        benchmark(Path(directory))
