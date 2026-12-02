"""Read a serialized BLACKOUT intake database with CPython's own SQLite library.

This is deliberately independent of the sql.js build that wrote the file: a
different SQLite compilation, a different language runtime, and no shared code.

Usage: python independent_intake_reader.py DATABASE_FILE CASE_ID APPLICATION_ID
Prints one JSON object. Opens the file read-only; it never modifies evidence.
"""
import json
import sqlite3
import sys
from pathlib import Path


def read(path, case_id, application_id):
    database = Path(path).resolve()
    header = database.read_bytes()[:16]
    connection = sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)
    try:
        integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
        tables = [row[0] for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        total = connection.execute("SELECT COUNT(*) FROM intake").fetchone()[0]
        cursor = connection.execute(
            "SELECT * FROM intake WHERE case_id=? AND application_id=? ORDER BY application_id",
            (case_id, application_id))
        names = [column[0] for column in cursor.description]
        rows = [dict(zip(names, row)) for row in cursor]
        decisions = None
        if "decision" in tables:
            decisions = connection.execute(
                "SELECT COUNT(*) FROM decision WHERE case_id=? AND application_id=?",
                (case_id, application_id)).fetchone()[0]
    finally:
        connection.close()
    return {
        "reader": "python-" + sys.version.split()[0] + "/sqlite-" + sqlite3.sqlite_version,
        "file_header_ok": header == b"SQLite format 3\x00",
        "integrity_check": integrity,
        "tables": tables,
        "total_intake_rows": total,
        "matching_rows": rows,
        "decision_rows": decisions,
    }


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    print(json.dumps(read(*sys.argv[1:]), sort_keys=True))
