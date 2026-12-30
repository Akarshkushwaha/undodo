"""Undodo's ears and voice: recorded speech in, short spoken replies out, through Deepgram."""
import hashlib
import json
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlencode

from . import guard
from .config import CONFIG, DB_PATH
from .http import connector

VOICES = Path(DB_PATH).parent / "voices"
MAX_SPOKEN = 300  # Characters. Long replies are slow, and speech is billed by length.


def _deepgram(path, params, body, content_type):
    request = urllib.request.Request(
        f"{connector('deepgram')}{path}?{urlencode(params)}", data=body, method="POST",
        headers={"Content-Type": content_type, "User-Agent": "undodo-pet/0.1"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"Deepgram said {error.code}: {error.read()[:200]!r}") from error
    except OSError as error:
        raise RuntimeError(f"Deepgram can't be reached: {error}") from error


def hear(audio, content_type):
    """Turn a recording into text."""
    reply = _deepgram("/v1/listen", {"model": CONFIG["ears_model"], "smart_format": "true"}, audio, content_type)
    return json.loads(reply)["results"]["channels"][0]["alternatives"][0]["transcript"].strip()


def speak(text):
    """Say a reply out loud. Each sentence is paid for once, then kept."""
    text = text[:MAX_SPOKEN]
    VOICES.mkdir(parents=True, exist_ok=True)
    path = VOICES / f"{hashlib.sha256(text.encode()).hexdigest()[:24]}.mp3"
    if not path.exists():
        guard.limit("voice", 20, 60)
        path.write_bytes(_deepgram("/v1/speak", {"model": CONFIG["voice_model"]},
                                   json.dumps({"text": text}).encode(), "application/json"))
    return path
