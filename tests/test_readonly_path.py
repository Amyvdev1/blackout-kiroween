"""Exercise URI escaping against actual SQLite files and a real write attempt."""
from contextlib import closing
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest

from blackout.db import readonly


class ReadOnlyPathTests(unittest.TestCase):
    def test_uri_reserved_characters_select_the_exact_file_read_only(self):
        name = "café %23 #.sqlite" if os.name == "nt" else "café %23 #?.sqlite"
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / name
            with closing(sqlite3.connect(path)) as writer, writer:
                writer.execute("CREATE TABLE marker (value TEXT)")
                writer.execute("INSERT INTO marker VALUES ('right file')")
            with closing(readonly(path)) as reader:
                self.assertEqual(reader.execute("SELECT value FROM marker").fetchone()[0], "right file")
                # The URI must keep the underlying handle read-only even without query_only.
                reader.execute("PRAGMA query_only=OFF")
                with self.assertRaises(sqlite3.OperationalError):
                    reader.execute("DELETE FROM marker")
            self.assertEqual(list(Path(directory).iterdir()), [path])
