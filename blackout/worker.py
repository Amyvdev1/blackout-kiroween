"""Finite worker subprocess. No simulated verdicts or network effects."""
import json
import os
import sys
from pathlib import Path

from .db import drain

if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -m blackout.worker INSTANCE_DIRECTORY")
    try:
        result = drain(Path(sys.argv[1]).resolve())
        print(json.dumps({"ok": True, "pid": os.getpid(), **result}))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"}))
        raise SystemExit(1)
