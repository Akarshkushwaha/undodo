import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = json.loads((ROOT / "config.json").read_text())
DB_PATH = os.environ.get("ANDA_DB", "/home/sprite/anda-data/anda.sqlite")
