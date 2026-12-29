"""Undodo's body: a small server that runs AI-written skills inside its own process.

That is deliberate. A bad skill can use up the memory limit, crash the process or
hang it, and then the body is really dead until the nest restores a checkpoint.
Standard library only. Reachable only by the nest, through a service grant.
"""
import importlib.util
import json
import os
import re
import shutil
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SKILLS = Path(os.environ.get("UNDODO_SKILLS", "/srv/undodo/skills"))
TIME_LIMIT = float(os.environ.get("UNDODO_TIME_LIMIT", "20"))
MAX_REQUEST = 200_000
MAX_OUTPUT = 20_000
NAME = re.compile(r"^[a-z][a-z0-9_]{1,40}$")

busy = threading.Lock()  # One skill at a time.
current = {"skill": None, "thread": None, "started": 0.0}


def skill_dir(name):
    if not isinstance(name, str) or not NAME.match(name):
        raise ValueError("bad skill name")
    return SKILLS / name


def load(name, filename):
    """Import a skill file fresh from disk every time."""
    path = skill_dir(name) / filename
    spec = importlib.util.spec_from_file_location(f"skill_{name}_{path.stem}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run_tests(name, _):
    run = load(name, "main.py").run
    module = load(name, "test.py")
    tests = [getattr(module, n) for n in dir(module) if n.startswith("test")]
    tests = [t for t in tests if callable(t)]
    if not tests:
        raise AssertionError("the skill has no tests")
    for test in tests:
        test(run)
    return {"tests_passed": len(tests)}


def run_skill(name, data):
    result = load(name, "main.py").run(data)
    if not isinstance(result, dict) or "answer" not in result:
        raise TypeError('run() must return a dict with an "answer"')
    if len(json.dumps(result)) > MAX_OUTPUT:
        raise ValueError("the result is too long")
    return result


def explain(error):
    """Name the error and the line of the skill that raised it, so the lesson can be specific."""
    frames = traceback.extract_tb(error.__traceback__)
    line = next((f"{Path(f.filename).name} line {f.lineno}: {f.line}" for f in reversed(frames)
                 if f.filename.startswith(str(SKILLS))), "")
    return f"{type(error).__name__}: {str(error)[:250]}" + (f" (at {line[:200]})" if line else "")


def execute(job, name, data=None):
    """Run a job in a thread with a time limit. Returns (http status, reply)."""
    if not busy.acquire(blocking=False):
        return 409, {"ok": False, "error": "the body is busy"}
    box = {}

    def work():
        try:
            box["result"] = job(name, data)
        except BaseException as error:  # Skills may raise anything, even SystemExit.
            box["error"] = explain(error)
            box["trace"] = traceback.format_exc()[-1500:]
        finally:
            busy.release()

    thread = threading.Thread(target=work, daemon=True)
    started = time.monotonic()
    current.update(skill=name, thread=thread, started=started)
    thread.start()
    thread.join(TIME_LIMIT)
    if thread.is_alive():
        return 504, {"ok": False, "error": f"still running after {TIME_LIMIT:.0f} seconds"}
    seconds = round(time.monotonic() - started, 2)
    if "error" in box:
        return 200, {"ok": False, "error": box["error"], "trace": box["trace"], "seconds": seconds}
    return 200, {"ok": True, "result": box["result"], "seconds": seconds}


def health():
    """Python cannot stop a runaway thread, so an overrunning skill is fatal."""
    thread = current["thread"]
    if thread and thread.is_alive():
        ran = time.monotonic() - current["started"]
        if ran > TIME_LIMIT:
            return 503, {"alive": False, "cause": f"skill {current['skill']} has been running for "
                         f"{ran:.0f} seconds (limit {TIME_LIMIT:.0f}) and cannot be stopped"}
    return 200, {"alive": True, "skills": len(list_skills())}


def list_skills():
    return [json.loads(p.read_text()) for p in sorted(SKILLS.glob("*/skill.json"))]


def install(body):
    folder = skill_dir(body["skill"]["name"])
    folder.mkdir(parents=True, exist_ok=False)
    (folder / "main.py").write_text(body["main_py"])
    (folder / "test.py").write_text(body["test_py"])
    (folder / "skill.json").write_text(json.dumps(body["skill"], indent=2))
    return 200, {"ok": True}


def remove(body):
    shutil.rmtree(skill_dir(body["name"]), ignore_errors=True)
    return 200, {"ok": True}


POST = {
    "/install": install,
    "/remove": remove,
    "/test": lambda body: execute(run_tests, skill_dir(body["name"]).name),
    "/run": lambda body: execute(run_skill, skill_dir(body["name"]).name, body["input"]),
}


class Body(BaseHTTPRequestHandler):
    def reply(self, status, data):
        payload = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == "/health":
            self.reply(*health())
        elif self.path == "/skills":
            self.reply(200, {"skills": list_skills()})
        else:
            self.reply(404, {"error": "not found"})

    def do_POST(self):
        action = POST.get(self.path)
        size = int(self.headers.get("Content-Length") or 0)
        if not action:
            return self.reply(404, {"error": "not found"})
        if size > MAX_REQUEST:
            return self.reply(413, {"ok": False, "error": "request too large"})
        try:
            self.reply(*action(json.loads(self.rfile.read(size))))
        except (KeyError, ValueError, TypeError, OSError) as error:
            self.reply(400, {"ok": False, "error": f"{type(error).__name__}: {error}"[:300]})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    SKILLS.mkdir(parents=True, exist_ok=True)
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8080"))), Body).serve_forever()
