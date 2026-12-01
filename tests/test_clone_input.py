import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from blackout.db import digest
from blackout.engine import _clone_input


class CandidateCloneTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.base = Path(directory.name)
        self.source = self.base / "source.sqlite"
        self.cache = {}
        with closing(sqlite3.connect(self.source)) as db, db:
            db.execute("CREATE TABLE evidence (value TEXT)")
            db.execute("INSERT INTO evidence VALUES ('original')")

    def clone(self, name):
        path = self.base / name
        _clone_input(self.source, digest(self.source), path, self.cache)
        return path

    def values(self, path):
        with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as db:
            return [r[0] for r in db.execute("SELECT value FROM evidence ORDER BY rowid")]

    def test_writing_first_candidate_never_changes_source_or_second_candidate(self):
        initial_hash = digest(self.source)
        first = self.clone("first.sqlite")
        with closing(sqlite3.connect(first)) as db, db:
            db.execute("UPDATE evidence SET value='first only'")
        second = self.clone("second.sqlite")
        self.assertEqual(self.values(first), ["first only"])
        self.assertEqual(self.values(second), ["original"])
        self.assertEqual(digest(self.source), initial_hash)
        self.assertEqual(len(self.cache), 1)

    def test_wal_commits_are_captured_even_when_main_file_digest_is_unchanged(self):
        with closing(sqlite3.connect(self.source)) as writer:
            self.assertEqual(writer.execute("PRAGMA journal_mode=WAL").fetchone()[0], "wal")
            writer.execute("PRAGMA wal_autocheckpoint=0")
            with writer:
                writer.execute("INSERT INTO evidence VALUES ('one')")
            initial_hash = digest(self.source)
            first = self.clone("first.sqlite")
            with writer:
                writer.execute("INSERT INTO evidence VALUES ('two')")
            self.assertEqual(digest(self.source), initial_hash)
            second = self.clone("second.sqlite")
        self.assertEqual(self.values(first), ["original", "one"])
        self.assertEqual(self.values(second), ["original", "one", "two"])
        self.assertFalse(self.cache)
