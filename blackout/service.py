"""Long-lived local service using newline-delimited JSON on stdin/stdout."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from .db import drain, post_operation, snapshot


def serve(instance: Path) -> None:
    # Refuse readiness if any database/schema is unavailable.
    snapshot(instance)
    print(json.dumps({"ready": True, "pid": os.getpid()}), flush=True)
    for line in sys.stdin:
        stopping = False
        try:
            request = json.loads(line)
            if not isinstance(request, dict):
                raise ValueError("Request must be a JSON object")
            action = request.get("action")
            if action == "health":
                result = {"pid": os.getpid(), "state": "ready"}
            elif action == "post":
                allowed = {"action", "id", "amount_cents", "payee", "currency"}
                if set(request) - allowed:
                    raise ValueError("Unexpected post fields")
                result = post_operation(instance, **{k: v for k, v in request.items() if k != "action"})
            elif action == "drain":
                result = drain(instance)
            elif action == "snapshot":
                result = snapshot(instance)
            elif action == "shutdown":
                result = {"state": "stopped"}
                stopping = True
            else:
                raise ValueError("Unknown action")
            response = {"ok": True, "result": result}
        except Exception as exc:
            response = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
        print(json.dumps(response, ensure_ascii=False), flush=True)
        if stopping:
            return


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -m blackout.service INSTANCE_DIRECTORY")
    serve(Path(sys.argv[1]).resolve())
