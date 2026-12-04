"""Rebuild the machine comparison and check the published table against fresh results."""

import argparse
from contextlib import closing
import hashlib
from itertools import product
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory


HERE = Path(__file__).resolve().parent
NOTICE = "https://www.ncdps.gov/news/press-releases/2025/03/07/governor-stein-announces-30-day-fema-extension-individual-assistance"
# Independent hand transcription, scoped to these two counties and March 10, 2025.
HOUSEHOLD_DEADLINE = {"Buncombe": "2025-04-07", "Wake": "Unconfirmed"}
EXPECTED_DELTA = {
    "base": ("Starting case", None, set()),
    "county": ("Buncombe → Wake", "base", {0}),
    "timing": ("Timeout moves before save", "base", {1}),
    "other": ("Add another applicant's approval", "base", set()),
    "approved": ("Move that approval to this applicant", "other", {2}),
    "denied": ("Change the matching decision to denied", "approved", {2}),
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_matrix(directory, fingerprint):
    data = json.loads((directory / "runs.json").read_text(encoding="utf-8"))
    expected_keys = set(product(HOUSEHOLD_DEADLINE, ("received", "approved"), ("before-commit", "after-commit"),
                                ("none", "other-approved", "other-denied", "self-approved", "self-denied")))
    expected_keys -= {key for key in expected_keys if key[2] == "before-commit" and key[3].startswith("self-")}
    seen = set()
    seen_awards = set()
    images = set()
    for row in data["runs"]:
        key = tuple(row[k] for k in ("county", "wording", "timing", "decision"))
        county, wording, timing, decision = key
        require(key in expected_keys and key not in seen, f"{key}: unexpected or repeated combination")
        seen.add(key)
        path = directory / row["name"]
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        require(digest == row["hash"], f"{key}: different receiver bytes")
        images.add(digest)
        with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as db:
            received = db.execute("SELECT COUNT(*) FROM intake WHERE case_id=? AND application_id=? AND draft_sha256=?",
                                  (data["caseId"], data["application"], fingerprint)).fetchone()[0]
            records = dict(db.execute("SELECT application_id, outcome FROM decision WHERE case_id=?", (data["caseId"],)))
            other_intake = db.execute("SELECT COUNT(*) FROM intake WHERE case_id=? AND application_id=?",
                                      (data["caseId"], data["other"])).fetchone()[0]
        require(received == int(timing == "after-commit") and other_intake == 1, f"{key}: invalid receipt fixture")
        expected_records = {}
        if decision != "none":
            owner, outcome = decision.split("-")
            expected_records[data["application"] if owner == "self" else data["other"]] = outcome
        require(records == expected_records, f"{key}: invalid decision fixture")
        expected_award = "not-claimed"
        if wording == "approved":
            expected_award = {None: "unconfirmed", "approved": "supported", "denied": "different"}[records.get(data["application"])]
        expected = (HOUSEHOLD_DEADLINE[county], "received" if received else "unconfirmed", expected_award)
        household = {"supported": row["programDate"], "coverage-unverified": "Unconfirmed"}[row["deadline"]]
        require((household, row["intake"], row["award"]) == expected, f"{key}: matrix differs from independent evidence")
        seen_awards.add(row["award"])
    require(seen == expected_keys and len(seen) == 32 and len(images) == 8, "Matrix coverage differs")
    require(seen_awards == {"not-claimed", "unconfirmed", "supported", "different"}, "Missing award outcome")
    return len(seen)


def compare(directory):
    subprocess.run(["node", str(HERE / "export.cjs"), str(directory)], check=True)
    exported = json.loads((directory / "results.json").read_text(encoding="utf-8"))
    canonical = json.dumps(exported["draft"], sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    fingerprint = hashlib.sha256(canonical.encode()).hexdigest()
    matrix_count = check_matrix(directory / "matrix", fingerprint)
    rows = {}
    snapshots = {}
    screens = []
    for case in exported["cases"]:
        name, inputs = case["name"], case["inputs"]
        require(inputs["asOf"] == "2025-03-10" and inputs["claimed"] == "2025-04-07", "Notice scope changed")
        deadline = HOUSEHOLD_DEADLINE[inputs["county"]]
        image = directory / (name + ".sqlite")
        snapshots[name] = hashlib.sha256(image.read_bytes()).hexdigest()
        require(snapshots[name] == case["hash"], f"{name}: different receiver bytes")
        identity = (inputs["caseId"], inputs["application"])
        require(identity[1] == exported["draft"]["application"], "Draft identity changed")
        with closing(sqlite3.connect(image.as_uri() + "?mode=ro", uri=True)) as db:
            receipts = db.execute(
                "SELECT receipt_ref FROM intake WHERE case_id=? AND application_id=? AND draft_sha256=?",
                (*identity, fingerprint),
            ).fetchall()
            decisions = db.execute("SELECT outcome FROM decision WHERE case_id=? AND application_id=?", identity).fetchall()
            other_approvals = db.execute(
                "SELECT count(*) FROM decision WHERE case_id=? AND application_id<>? AND outcome='approved'", identity
            ).fetchone()[0]
        require(other_approvals == int(name == "other"), f"{name}: wrong applicant control failed")
        require(len(receipts) == int(name != "timing"), f"{name}: unexpected intake fixture")
        require(decisions == ([(name,)] if name in {"approved", "denied"} else []), f"{name}: unexpected decision fixture")
        combined = (deadline, "Received" if receipts else "Unconfirmed",
                    decisions[0][0].capitalize() if decisions else "Unconfirmed")
        approval = case["approval"]
        if approval["status"] == "different":
            require("“denied”" in approval["reason"], f"{name}: explanation omitted the recorded denial")
        blackout = (
            {"supported": case["deadline"]["program_date"]["date"], "coverage-unverified": "Unconfirmed"}[case["deadline"]["status"]],
            {"received": "Received", "unconfirmed": "Unconfirmed"}[case["intake"]],
            {"supported": "Approved", "different": "Denied", "unconfirmed": "Unconfirmed"}[approval["status"]],
        )
        require(blackout == combined, f"{name}: BLACKOUT {blackout} differs from independent evidence {combined}")
        screens.append(case["applicant"])
        rows[name] = combined
    require(rows.keys() == EXPECTED_DELTA.keys(), "Missing or extra control")
    require(all(screen == screens[0] for screen in screens) and "timed out" in screens[0]["message"], "Applicant views differ")
    require(snapshots["base"] == snapshots["county"], "Changing the county altered the database")
    lines = []
    for name, (label, parent, changed) in EXPECTED_DELTA.items():
        if parent:
            actual = {i for i, pair in enumerate(zip(rows[name], rows[parent])) if pair[0] != pair[1]}
            require(actual == changed, f"{name}: unexpected claim changes {actual}")
        lines.append("| " + " | ".join([label, parent or "—", name, *rows[name]]) + " |")
    base = rows["base"]
    return f"""# What does each piece of evidence buy you?

A fictional North Carolina household sees a timeout on March 10, 2025. An AI says its filing deadline was April 7 and its application was approved. Which parts can the navigator defend?

| Evidence available, Buncombe after save | Household deadline | Intake | Award |
| --- | --- | --- | --- |
| March 7 state notice alone | {base[0]} | Unconfirmed | Unconfirmed |
| Native SQLite queries alone | Unconfirmed | {base[1]} | {base[2]} |
| Notice and native SQL together | {" | ".join(base)} |
| BLACKOUT using the same evidence | {" | ".join(base)} |

The state notice names Buncombe and gives the Individual Assistance deadline as April 7. It omits Wake. A matching receipt establishes that the fictional application arrived. A matching program decision is needed to say it was approved. [Read the historical notice](%s).

### Change one thing and repeat

Read each row against its named comparison case. All six runs give the applicant the same timeout. The first three run the public verifier and replay. The last three use its underlying receiver and verdict functions to test stored decisions that the website does not offer as choices.

| Change | Compared with | Case | Household deadline | Intake | Award |
| --- | --- | --- | --- | --- | --- |
{chr(10).join(lines)}

The combined notice-and-SQL baseline agrees with BLACKOUT on all 18 claim results. BLACKOUT puts both kinds of evidence into a replayable explanation. Someone reading the same notice and querying the same database can reach the same conclusion.

The full engine check crosses two counties, both sides of the save, both wordings (*received* or *approved*), and five award states (none, approval or denial for either applicant). It checks all **{matrix_count} valid combinations and {matrix_count * 3} claim results** against native SQL and the notice. Eight combinations are excluded because the target cannot legitimately receive an award before its only intake. The other applicant already has a receipt in every case. All runs use one historical date and synthetic records.

### Four held-out receiver lookups

[Read the external AI reviewer's four predictions, the two original failures and the repair results](held-out-review.md). Run `node judge/machine-comparison/check-held-out.cjs` to reproduce them.

### Reproduce

Run `python judge/machine-comparison/compare.py --check` from the repository root with Node and Python. The command creates fresh SQLite files, checks their hashes against BLACKOUT, opens them read-only with Python's SQLite driver, and verifies this page. The receipt query matches case, application and draft fingerprint. The decision query matches case and application. The notice baseline is a manual transcription for two counties on one date.

To inspect the evidence, append `--artifacts LOCAL_DIRECTORY` with a new directory name. It retains six walkthrough databases, three public-verifier replay files, and the recorded verdicts. The `matrix/` directory holds eight additional databases and every engine result.

This is a machine-generated comparison with synthetic transactions. It measures neither reader speed nor human accuracy. “Unconfirmed” describes what the supplied evidence establishes.
""" % NOTICE


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="require README.md to match the reproduced comparison")
    parser.add_argument("--artifacts", type=Path, help="save database images and replay/engine results to a new directory")
    args = parser.parse_args()
    if args.artifacts:
        args.artifacts.mkdir(parents=True, exist_ok=False)
        report = compare(args.artifacts.resolve())
    else:
        with TemporaryDirectory() as tmp:
            report = compare(Path(tmp).resolve())
    if args.check:
        require((HERE / "README.md").read_text(encoding="utf-8") == report, "Published comparison differs")
        print("PASS: 6 fresh receiver images, 18 claim results, equal combined baseline, 5 single-change controls.")
        print("PASS: full matrix, 32 distinct combinations, 96 claim results against the independent baseline.")
    else:
        sys.stdout.buffer.write(report.encode("utf-8"))


if __name__ == "__main__":
    main()
