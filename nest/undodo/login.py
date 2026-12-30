"""The keeper signs in through WorkOS, which checks who they are, so Undodo never sees a password.

This uses PKCE: the browser that started the login proves it by holding a secret made for that one
login. So no WorkOS key is needed anywhere.
"""
import base64
import hashlib
import hmac
import secrets
import time
from urllib.parse import urlencode

from . import guard, store
from .config import CONFIG
from .http import call

API = "https://api.workos.com/user_management"
CLIENT = CONFIG["workos_client_id"]
COMING_BACK = CONFIG["page_url"] + "/callback"
STAYS = 7 * 86400  # Seconds before the keeper has to sign in again.


def start():
    """Returns (where to send the browser, what it must remember until it comes back)."""
    state, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return f"{API}/authorize?" + urlencode({
        "response_type": "code", "provider": "authkit", "client_id": CLIENT, "redirect_uri": COMING_BACK,
        "state": state, "code_challenge": challenge, "code_challenge_method": "S256"}), f"{state}.{verifier}"


def finish(code, state, remembered):
    """Swap WorkOS's one-time code for a session of our own. Returns its token, or None."""
    expected, _, verifier = (remembered or "").partition(".")
    if not (code and expected and verifier and hmac.compare_digest(expected.encode(), state.encode())):
        return None  # This browser didn't start this login.
    status, data, _ = call("POST", f"{API}/authenticate", {
        "grant_type": "authorization_code", "client_id": CLIENT, "code": code, "code_verifier": verifier}, timeout=15)
    person = data.get("user", {}).get("id") if status == 200 else None
    if not person:
        return None
    token = secrets.token_urlsafe(32)
    store.run("DELETE FROM sessions WHERE expires < ?", time.time())
    store.run("INSERT INTO sessions VALUES (?,?,?)", guard.fingerprint(token), person, time.time() + STAYS)
    return token
