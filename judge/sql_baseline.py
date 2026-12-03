"""Compare independent read-only SQL with BLACKOUT's replay on two fresh receiver images."""

import argparse
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
from tempfile import TemporaryDirectory


def require(condition, message):
    if not condition:
        raise ValueError(message)


def compare(directory):
    exporter = Path(__file__).with_name("export_sql_case.cjs")
    subprocess.run(["node", str(exporter), str(directory)], check=True)
    draft = json.loads((directory / "draft.json").read_text(encoding="utf-8"))
    canonical = json.dumps(draft, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    fingerprint = hashlib.sha256(canonical.encode()).hexdigest()
    applicant_views = []
    for name, expected in (("before-commit", 0), ("after-commit", 1)):
        image = directory / f"{name}.sqlite"
        record = json.loads((directory / f"{name}.json").read_text(encoding="utf-8"))
        observed = record["observed"]
        inputs = record["inputs"]
        identity = (inputs["caseId"], draft["application"])
        require(inputs["application"] == draft["application"], "Replay and draft identify different applications")
        require(hashlib.sha256(image.read_bytes()).hexdigest() == observed["artifact"]["sha256"],
                "Receiver image differs from the image identified in BLACKOUT's replay")
        with closing(sqlite3.connect(image.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            receipts = db.execute(
                "SELECT receipt_ref FROM intake WHERE case_id=? AND application_id=? AND draft_sha256=?",
                (*identity, fingerprint),
            ).fetchall()
            decisions = db.execute("SELECT outcome FROM decision WHERE case_id=? AND application_id=?", identity).fetchall()
        require(len(receipts) == observed["matching_rows"] == expected, f"{name}: row count mismatch")
        receipt = receipts[0][0] if receipts else None
        require(receipt == (record["receipt"] or {}).get("receipt_ref"), f"{name}: receipt disagreement")
        require(len(decisions) == observed["decision_rows"] == 0, f"{name}: unexpected award decision")
        verdicts = record["verdicts"]
        deadline = verdicts["deadline"]
        require(deadline["coverage"] == "unlisted" and deadline["program_date"]["date"] == "2025-04-07"
                and deadline["status"] == "coverage-unverified", "Unexpected Wake deadline verdict")
        require(verdicts["intake"]["status"] == ("received" if expected else "unconfirmed"),
                "Intake verdict disagrees with SQL")
        require(verdicts["approval"]["status"] == "unconfirmed", "Approval needs a decision")
        applicant_views.append(record["applicant"])
        print(f"{name}: matching rows={len(receipts)}, receipt={receipt or '(none)'}, decision rows={len(decisions)}")
        print(f"  Replay matched: {name}.json")
        for line in record["correction"]:
            print("  " + line["text"])
    require(applicant_views[0] == applicant_views[1] and "timed out" in applicant_views[0]["message"],
            "Applicant did not see the same timeout on both sides of commit")
    print(f'Both applicant screens: {applicant_views[0]["draft"]}. {applicant_views[0]["message"]}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="Retain the two databases and replay files in a new directory")
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True, exist_ok=False)
        compare(args.output)
    else:
        with TemporaryDirectory() as directory:
            compare(Path(directory))


if __name__ == "__main__":
    main()
