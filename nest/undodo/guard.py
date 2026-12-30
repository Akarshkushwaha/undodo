"""Who may do what. Anyone can watch and ask; visitors get a fair share, the keeper has no limit."""
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from pathlib import Path

from fastapi import HTTPException

from . import store
from .config import DB_PATH

DATA = Path(DB_PATH).parent
PASSCODE_HASH = DATA / "passcode.sha256"  # Written by scripts/set_passcode.sh.
KEEPER = DATA / "keeper-account"  # The WorkOS user id of the keeper. Delete it to go back to the passcode.
SESSION = "__Host-session"
VISITOR = "__Host-visitor"  # A random number that tells one browser from another. No sign-up needed.
LOCAL_KEY = DATA / "local-key"  # Lets scripts inside the nest ask without the passcode.

DATA.mkdir(parents=True, exist_ok=True)
LOCAL_KEY.write_text(secrets.token_hex(16))
LOCAL_KEY.chmod(0o600)

recent = defaultdict(deque)


def limit(key, times, seconds, sorry="Too many tries just now. Wait a minute."):
    """Allow only so many calls in a period."""
    now, calls = time.monotonic(), recent[key]
    while calls and now - calls[0] > seconds:
        calls.popleft()
    if len(calls) >= times:
        raise HTTPException(429, sorry)
    calls.append(now)


def address(request):
    """The address the Sprite's proxy saw, so one visitor can't use up everyone's share."""
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    return request.headers.get("fly-client-ip") or forwarded or "someone"


def owner(request):
    """Whose browser this is, or None. Only a hash is stored, so the notebook can't be used to pose as someone."""
    cookie = request.cookies.get(VISITOR, "")
    return fingerprint(cookie) if len(cookie) >= 32 else None


def fingerprint(secret):
    """Only hashes are stored, so reading the notebook doesn't let anyone in."""
    return hashlib.sha256(secret.encode()).hexdigest()


def signed_in(request):
    """Who WorkOS says this browser is, or None."""
    # Other sites can make a browser send its cookie along, so only our own page may use it.
    if request.headers.get("sec-fetch-site", "same-origin") != "same-origin":
        return None
    found = store.rows("SELECT person FROM sessions WHERE token_hash=? AND expires>?",
                       fingerprint(request.cookies.get(SESSION, "")), time.time())
    return found[0]["person"] if found else None


def keeper_account():
    return KEEPER.read_text().strip() if KEEPER.exists() else None


def knows_passcode(request):
    given = request.headers.get("x-passcode", "")
    if not given or not PASSCODE_HASH.exists():  # No passcode set means nobody gets in.
        return False
    return hmac.compare_digest(fingerprint(given), PASSCODE_HASH.read_text().strip())


def is_keeper(request):
    if hmac.compare_digest(request.headers.get("x-passcode", "").encode(), LOCAL_KEY.read_bytes()):
        return True
    keeper = keeper_account()
    # Once an account is linked, the passcode opens nothing. It can no longer be guessed.
    return signed_in(request) == keeper if keeper else knows_passcode(request)


def require_keeper(request):
    if not is_keeper(request):
        limit("wrong passcode", 10, 60)
        raise HTTPException(401, "Only its keeper can do that.")


def link(request):
    """The first time, the passcode proves that this account belongs to the keeper."""
    person = signed_in(request)
    if person and not keeper_account() and knows_passcode(request):
        KEEPER.write_text(person)
        KEEPER.chmod(0o600)
