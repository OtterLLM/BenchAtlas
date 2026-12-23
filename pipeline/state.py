"""Persistent memory between runs. It stores indices and vectors, no question text."""

import sqlite3

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS probe (
  slug TEXT PRIMARY KEY, status TEXT NOT NULL, modified TEXT, tried TEXT NOT NULL,
  configs INT NOT NULL DEFAULT 0, rows_read INT NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS piece (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL, config TEXT NOT NULL, split TEXT NOT NULL,
  revision TEXT, row_no INT NOT NULL, field TEXT, size INT, options INT,
  rules TEXT, vector BLOB, UNIQUE(slug, config, split, row_no)
);
CREATE TABLE IF NOT EXISTS card (
  slug TEXT PRIMARY KEY, digest TEXT NOT NULL, vector BLOB NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
"""


def connect(path=None):
    path = path or config.STATE
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=120)
    db.executescript(SCHEMA)
    # The cache may sit on a network disk, where write-ahead logging is unsafe.
    db.execute("PRAGMA journal_mode=TRUNCATE")
    db.execute("PRAGMA cache_size=-512000")  # half a gigabyte; the default 2 MB thrashes on such a disk
    return db
