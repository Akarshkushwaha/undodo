"""The nest's own notebook (SQLite): lives, requests and every step taken."""
import json
import sqlite3
import threading
import time
from pathlib import Path

from .config import DB_PATH

lock = threading.Lock()
Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)
db = sqlite3.connect(DB_PATH, check_same_thread=False)
db.row_factory = sqlite3.Row
db.executescript("""
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS lives (
  number INTEGER PRIMARY KEY, born REAL, died REAL, request TEXT, skill TEXT, approach TEXT,
  cause TEXT, lesson TEXT, epitaph TEXT, checkpoint TEXT, restore_seconds REAL);
CREATE TABLE IF NOT EXISTS asks (
  id INTEGER PRIMARY KEY, request TEXT, status TEXT, answer TEXT, asked REAL, finished REAL);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, ask_id INTEGER, ts REAL, kind TEXT, text TEXT, data TEXT);
CREATE TABLE IF NOT EXISTS notes (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, person TEXT, expires REAL);
CREATE TABLE IF NOT EXISTS skills (name TEXT PRIMARY KEY, owner TEXT, info TEXT);
""")
if "black_box" not in [column["name"] for column in db.execute("PRAGMA table_info(lives)")]:
    db.execute("ALTER TABLE lives ADD COLUMN black_box TEXT")  # The flight record's file id in Box.
# Whose question it was. Empty means everyone may see it.
for table in ("asks", "lives"):
    if "owner" not in [column["name"] for column in db.execute(f"PRAGMA table_info({table})")]:
        db.execute(f"ALTER TABLE {table} ADD COLUMN owner TEXT DEFAULT ''")


def run(sql, *values):
    with lock, db:
        return db.execute(sql, values).lastrowid


def rows(sql, *values):
    with lock:
        return [dict(r) for r in db.execute(sql, values).fetchall()]


def note(key, value):
    run("INSERT OR REPLACE INTO notes VALUES (?,?)", key, json.dumps(value))


def read_note(key, default):
    found = rows("SELECT value FROM notes WHERE key=?", key)
    return json.loads(found[0]["value"]) if found else default


def current_life():
    found = rows("SELECT * FROM lives WHERE died IS NULL ORDER BY number DESC LIMIT 1")
    if found:
        return found[0]["number"]
    return run("INSERT INTO lives (born) VALUES (?)", time.time())


def event(ask_id, kind, text, **data):
    run("INSERT INTO events (ask_id, ts, kind, text, data) VALUES (?,?,?,?,?)",
        ask_id, time.time(), kind, text, json.dumps(data))
