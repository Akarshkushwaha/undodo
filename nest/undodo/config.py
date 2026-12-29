import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = json.loads((ROOT / "config.json").read_text())
DB_PATH = os.environ.get("UNDODO_DB", "/home/sprite/undodo-data/undodo.sqlite")
