"""Who may do what. Anyone can watch; only the keeper, who knows the passcode, can ask for new skills."""
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from pathlib import Path

from fastapi import HTTPException

from .config import DB_PATH

DATA = Path(DB_PATH).parent
PASSCODE_HASH = DATA / "passcode.sha256"  # Written by scripts/set_passcode.sh.
LOCAL_KEY = DATA / "local-key"  # Lets scripts inside the nest ask without the passcode.

DATA.mkdir(parents=True, exist_ok=True)
LOCAL_KEY.write_text(secrets.token_hex(16))
LOCAL_KEY.chmod(0o600)

recent = defaultdict(deque)


def limit(key, times, seconds):
    """Allow only so many calls in a period."""
    now, calls = time.monotonic(), recent[key]
    while calls and now - calls[0] > seconds:
        calls.popleft()
    if len(calls) >= times:
        raise HTTPException(429, "Too many tries just now. Wait a minute.")
    calls.append(now)


def is_keeper(given):
    if not given:
        return False
    if hmac.compare_digest(given.encode(), LOCAL_KEY.read_bytes()):
        return True
    if not PASSCODE_HASH.exists():  # No passcode set means nobody gets in.
        return False
    digest = hashlib.sha256(given.encode()).hexdigest()
    return hmac.compare_digest(digest, PASSCODE_HASH.read_text().strip())


def require_keeper(given):
    if not is_keeper(given):
        limit("wrong passcode", 10, 60)
        raise HTTPException(401, "That isn't the keeper's passcode.")
