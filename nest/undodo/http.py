"""One small JSON-over-HTTP helper, and the lookup for connector addresses."""
import json
import time
import urllib.error
import urllib.request
from functools import cache

GATEWAY = "http://sprite.internal/v1/gateway"


def call(method, url, body=None, headers=None, timeout=60):
    """Return (status, data, headers). Status 0 means the connection failed. A body of bytes is sent as it is."""
    request = urllib.request.Request(
        url, method=method,
        data=body if body is None or isinstance(body, bytes) else json.dumps(body).encode(),
        # Some APIs refuse Python's default client name, so say who is calling.
        headers={"Content-Type": "application/json", "User-Agent": "undodo-pet/0.1", **(headers or {})},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            status, raw, got = response.status, response.read(), response.headers
    except urllib.error.HTTPError as error:
        status, raw, got = error.code, error.read(), error.headers
    except OSError as error:
        return 0, {"error": f"{type(error).__name__}: {error}"}, {}
    try:
        return status, json.loads(raw or b"{}"), got
    except ValueError:
        return status, {"error": raw.decode(errors="replace")[:500]}, got


def call_connector(method, url, body=None, headers=None, timeout=60):
    """Like call(), but rides out brief gateway failures. Only for requests safe to repeat."""
    for pause in (1, 3, 0):
        status, data, got = call(method, url, body, headers, timeout)
        if status not in (0, 502, 503, 504) or not pause:
            return status, data, got
        time.sleep(pause)


@cache
def connector(provider, text=""):
    """Ask Fly.io where a connector lives. The nest never sees the API key itself."""
    status, data, _ = call_connector("GET", f"{GATEWAY}/list")
    for item in data.get("connections", []) if status == 200 else []:
        if item["provider"] == provider and text in json.dumps(item):
            return item["gateway_base_url"]
    raise RuntimeError(f"connector {provider} {text} is not available to this Sprite")
