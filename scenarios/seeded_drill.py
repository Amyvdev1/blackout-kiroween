"""Generate a repeatable synthetic incident and verify its recovery on disk."""
import argparse
import hashlib
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from blackout.db import snapshot
from blackout.engine import search
from blackout.fixture import create_fixture


def drill(seed, directory):
    key = hashlib.sha256(seed.encode("utf-8")).hexdigest()
    cancelled, authorized = "C-" + key[:12], "A-" + key[12:24]
    amount = 1 + int(key[24:32], 16) % 100000
    payee = "Demo-" + key[32:40]
    manifest = create_fixture(directory / "fixture", cancelled_id=cancelled,
                              authorized_id=authorized, amount_cents=amount, payee=payee)
    result = search(manifest, directory / "run")
    selected = result["selected_instance"]
    receipts = snapshot(Path(selected))["receipts"] if selected else []
    expected = {"id": authorized, "amount_cents": amount, "payee": payee, "currency": "USD"}
    return {"cancelled": cancelled, "authorized": authorized, "candidates": len(result["candidates"]),
            "selected": result["selected_candidate"], "receipts": receipts,
            "passed": bool(selected) and receipts == [expected]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("seed", help="Public drill label, for example midnight")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="blackout-drill-") as root:
        outcome = drill(args.seed, Path(root))
    print(json.dumps(outcome, indent=2))
    return 0 if outcome["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
