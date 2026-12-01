"""CLI entry points. All actions are local and synthetic."""
from __future__ import annotations

import argparse
import json
import tempfile
from pathlib import Path

from .audit import audit_sealed
from .engine import search
from .fixture import create_fixture
from .inspection import comparison, export_brief, inspect_candidate, read_report
from .process import ServiceClient
from .service import serve


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m blackout")
    sub = parser.add_subparsers(dest="command", required=True)
    fixture = sub.add_parser("fixture", help="Create a new invented fixture")
    fixture.add_argument("path", type=Path)
    finder = sub.add_parser("search", help="Evaluate actual snapshot pairs")
    finder.add_argument("manifest", type=Path)
    finder.add_argument("output", type=Path)
    compare = sub.add_parser("compare", help="Compare two saved candidates and reread their receiver evidence")
    compare.add_argument("report", type=Path)
    compare.add_argument("left")
    compare.add_argument("right")
    brief = sub.add_parser("brief", help="Export one candidate and verified receiver evidence as portable JSON")
    brief.add_argument("report", type=Path)
    brief.add_argument("candidate")
    brief.add_argument("--output", required=True, type=Path)
    live = sub.add_parser("serve", help="Run a persistent JSON-lines service")
    live.add_argument("instance", type=Path)
    demo = sub.add_parser("demo", help="Run recovery plus the judge's new-write restart test")
    demo.add_argument("--workspace", type=Path)
    args = parser.parse_args()
    if args.command == "fixture":
        print(create_fixture(args.path))
    elif args.command == "search":
        print(json.dumps(search(args.manifest, args.output), indent=2))
    elif args.command == "serve":
        serve(args.instance.resolve())
    elif args.command in ("compare", "brief"):
        try:
            report, report_hash = read_report(args.report)
            if args.command == "compare":
                if args.left == args.right:
                    raise ValueError("Choose two different candidates")
                left = inspect_candidate(args.report.parent, report, args.left)
                right = inspect_candidate(args.report.parent, report, args.right)
                print(comparison(left, right))
            else:
                candidate = inspect_candidate(args.report.parent, report, args.candidate)
                export_brief(report_hash, candidate, args.output)
                print(f"Exported {args.candidate}. Receipt comparison: {candidate['receiver_evidence']['verification']}")
        except FileExistsError:
            parser.error("Output already exists. Choose a new file for the incident brief.")
        except OSError:
            parser.error("Could not read the run or write the output file.")
        except (KeyError, TypeError, ValueError) as exc:
            parser.error(str(exc))
    else:
        workspace = args.workspace.resolve() if args.workspace else Path(tempfile.mkdtemp(prefix="blackout-demo-"))
        workspace.mkdir(parents=True, exist_ok=True)
        manifest = create_fixture(workspace / "fixture")
        report = search(manifest, workspace / "run")
        if report["selected_instance"] is None:
            print(json.dumps(report, indent=2))
            raise SystemExit(1)
        instance = Path(report["selected_instance"])
        payload = {"id": "T-3", "amount_cents": 1200, "payee": "JudgeAccount"}
        with ServiceClient(instance) as first:
            first_pid = first.pid
            created = first.request("post", **payload)
            first.request("drain")
        with ServiceClient(instance) as second:
            second_pid = second.pid
            repeated = second.request("post", **payload)
            second.request("drain")
            observed = second.request("snapshot")
        ledger_t3 = [r for r in observed["ledger"] if r["id"] == "T-3"]
        receipts_t3 = [r for r in observed["receipts"] if r["id"] == "T-3"]
        effects = {r["id"] for r in observed["receipts"]}
        ok = created["created"] and not repeated["created"] and first_pid != second_pid and len(ledger_t3) == len(receipts_t3) == 1 and "T-1" not in effects and "T-2" in effects
        output = {
            "workspace": str(workspace), "recovery_status": report["status"],
            "selected_instance": str(instance), "candidate_outcomes": [
                {k: c[k] for k in ("id", "ledger_id", "executor_id", "policy", "status", "data_status", "reasons")}
                for c in report["candidates"]
            ],
            "judge_restart_check": {"ok": bool(ok), "first_pid": first_pid, "second_pid": second_pid, "T3_ledger_rows": len(ledger_t3), "T3_receiver_rows": len(receipts_t3), "cancelled_C_executed": "T-1" in effects, "authorized_P_executed": "T-2" in effects},
            "independent_sealed_audit": audit_sealed(instance, workspace / "fixture" / "reference" / "sealed.json"),
            "live_command": f'python3 -m blackout serve "{instance}"',
            "service_state": "demo processes stopped; data retained; use live_command for interactive operation",
            "kiro_evidence": False, "security_cleanliness": "not_determined",
        }
        (workspace / "demo-result.json").write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(output, indent=2))
        if not ok or not output["independent_sealed_audit"]["ok"]:
            raise SystemExit(1)


if __name__ == "__main__":
    main()
