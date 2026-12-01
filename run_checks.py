#!/usr/bin/env python3
"""Run BLACKOUT's local checks and preserve evidence in a NEW directory.

No network calls, LLM calls, uploads, publication, or external dependencies.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import re
import sqlite3
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="New evidence directory (must not exist)")
    args = parser.parse_args()
    if args.output is None:
        output = Path(tempfile.mkdtemp(prefix="blackout-checks-"))
    else:
        output = args.output.resolve()
        output.mkdir(parents=True, exist_ok=False)
    env = dict(os.environ)
    env["PYTHONPATH"] = str(ROOT) + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    env["PYTHONUNBUFFERED"] = "1"
    started = datetime.now(timezone.utc).isoformat()
    tests_command = [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"]
    demo_command = [sys.executable, "-m", "blackout", "demo", "--workspace", str(output / "demo")]

    def run(command: list[str], filename: str) -> subprocess.CompletedProcess:
        print("Running: " + " ".join(command), flush=True)
        result = subprocess.run(command, cwd=ROOT, env=env, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True, check=False, timeout=300)
        (output / filename).write_text(result.stdout, encoding="utf-8")
        print(f"Exit {result.returncode}; log: {output / filename}", flush=True)
        return result

    tests = run(tests_command, "tests.log")
    demo = run(demo_command, "demo.stdout.log")
    match = re.search(r"Ran (\d+) tests? in ([0-9.]+)s", tests.stdout)
    demo_file = output / "demo" / "demo-result.json"
    demo_result = json.loads(demo_file.read_text(encoding="utf-8")) if demo_file.is_file() else None
    passed = (
        tests.returncode == 0 and demo.returncode == 0 and demo_result is not None
        and demo_result["judge_restart_check"]["ok"] is True
        and demo_result["independent_sealed_audit"]["ok"] is True
    )
    source_files = sorted(ROOT.glob("blackout/*.py")) + sorted(ROOT.glob("tests/*.py")) + [ROOT / "run_checks.py"]
    summary = {
        "format_version": 1,
        "started_utc": started,
        "finished_utc": datetime.now(timezone.utc).isoformat(),
        "environment": {"python": platform.python_version(), "sqlite": sqlite3.sqlite_version,
                        "platform": platform.platform(), "executable": sys.executable},
        "tests": {"command": tests_command, "exit_code": tests.returncode,
                  "methods": int(match.group(1)) if match else None,
                  "elapsed_seconds": float(match.group(2)) if match else None,
                  "log": str(output / "tests.log")},
        "demo": {"command": demo_command, "exit_code": demo.returncode,
                 "result": demo_result, "log": str(output / "demo.stdout.log")},
        "source_sha256": {str(path.relative_to(ROOT)): hashlib.sha256(path.read_bytes()).hexdigest()
                          for path in source_files},
        "overall_ok": bool(passed),
        "evidence_scope": "local synthetic fixtures; no formal proof, production assurance or Kiro provenance",
        "kiro_evidence": False,
    }
    summary_file = output / "summary.json"
    summary_file.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"overall_ok": bool(passed), "test_methods": summary["tests"]["methods"],
                      "summary": str(summary_file)}, indent=2), flush=True)
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
