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
  cause TEXT, lesson TEXT, checkpoint TEXT, restore_seconds REAL);
CREATE TABLE IF NOT EXISTS asks (
  id INTEGER PRIMARY KEY, request TEXT, status TEXT, answer TEXT, asked REAL, finished REAL);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, ask_id INTEGER, ts REAL, kind TEXT, text TEXT, data TEXT);
""")


def run(sql, *values):
    with lock, db:
        return db.execute(sql, values).lastrowid


def rows(sql, *values):
    with lock:
        return [dict(r) for r in db.execute(sql, values).fetchall()]


def current_life():
    found = rows("SELECT * FROM lives WHERE died IS NULL ORDER BY number DESC LIMIT 1")
    if found:
        return found[0]["number"]
    return run("INSERT INTO lives (born) VALUES (?)", time.time())


def event(ask_id, kind, text, **data):
    run("INSERT INTO events (ask_id, ts, kind, text, data) VALUES (?,?,?,?,?)",
        ask_id, time.time(), kind, text, json.dumps(data))
