"""Everything the nest can do to the body: talk to it, checkpoint it, restore it."""
import json
import subprocess
import time

from .config import CONFIG
from .http import call

SPRITE = CONFIG["body_sprite"]
URL = f"http://skills--{SPRITE}.sprite.internal"


class BodyError(RuntimeError):
    """The platform, not a skill, went wrong."""


def _lifecycle(action, checkpoint_id):
    started = time.monotonic()
    done = subprocess.run(["sprite-env", "sprite", action, SPRITE, checkpoint_id],
                          capture_output=True, text=True, timeout=180)
    # These commands can start well and still fail, so check every line of output.
    if done.returncode != 0 or '"type":"error"' in done.stdout.replace(" ", ""):
        raise BodyError(f"{action} failed: {(done.stdout + done.stderr)[-400:]}")
    return round(time.monotonic() - started, 2)


def checkpoint(checkpoint_id):
    return _lifecycle("checkpoint", checkpoint_id)


def restore(checkpoint_id):
    seconds = _lifecycle("restore", checkpoint_id)
    for _ in range(10):
        if alive()[0]:
            return seconds
        time.sleep(1)
    raise BodyError("the body did not wake up after the restore")


def alive():
    """The health check that decides life or death. Returns (alive, what it said)."""
    status, data, _ = call("GET", f"{URL}/health", timeout=8)
    if status == 200 and data.get("alive"):
        return True, "healthy"
    said = data.get("cause") or data.get("error") or "no answer"
    return False, f"health check failed ({status or 'no connection'}): {said}"


def post(path, data):
    status, reply, _ = call("POST", URL + path, data, timeout=45)
    return status, reply


def skills():
    status, data, _ = call("GET", f"{URL}/skills")
    if status != 200:
        raise BodyError(f"could not list skills: {data}")
    return data["skills"]


def autopsy():
    """Read what the launcher wrote down when the body's process ended."""
    for _ in range(6):
        done = subprocess.run(
            ["sprite-env", "sprite", "exec", SPRITE, "--no-stream", "--", "cat", "/opt/undodo/autopsy.json"],
            capture_output=True, text=True, timeout=40)
        for line in done.stdout.splitlines():
            try:
                event = json.loads(line)
            except ValueError:
                continue
            if event.get("type") == "exec" and event.get("exit_status") == 0:
                return json.loads(event["stdout"])
        time.sleep(0.5)
    return {}


def cause_of_death(health_said, last_reply):
    """Turn the real evidence into one plain sentence."""
    if "cannot be stopped" in health_said:
        return health_said.split("): ", 1)[-1]
    facts = autopsy()
    if facts.get("Result") == "oom-kill":
        return (f"The Linux kernel killed the body: it tried to use more than its "
                f"{facts['memory_limit'].replace('M', ' MB')} of memory.")
    if facts:
        return (f"The body's process ended ({facts.get('Result')}, "
                f"status {facts.get('ExecMainStatus')}). {health_said}")
    return f"{health_said}. Last reply: {str(last_reply)[:200]}"
