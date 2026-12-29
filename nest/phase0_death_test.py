"""Phase 0 proof, run INSIDE anda-nest: kill the body for real and bring it back.

Every check is an assertion, so the script stops at the first thing that isn't true.
"""
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BODY = "http://skills--anda-body.sprite.internal"
DIARY = Path("/home/sprite/diary.jsonl")


def call(path, method="GET", timeout=60):
    """Return (status, body). Status None means the connection itself failed."""
    request = urllib.request.Request(BODY + path, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, json.loads(response.read())
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode(errors="replace")[:200]
    except OSError as error:
        return None, repr(error)[:200]


def lifecycle(action, checkpoint_id):
    """Checkpoint or restore the body. Returns seconds taken."""
    start = time.monotonic()
    result = subprocess.run(
        ["sprite-env", "sprite", action, "anda-body", checkpoint_id],
        capture_output=True, text=True, timeout=120,
    )
    seconds = time.monotonic() - start
    # The platform can report success and still fail in the stream, so read every line.
    failed = result.returncode != 0 or '"type":"error"' in result.stdout.replace(" ", "")
    if failed:
        sys.exit(f"{action} FAILED: {result.stdout[-800:]} {result.stderr[-400:]}")
    return seconds


def one_life(number):
    checkpoint_id = f"phase0-{int(time.time())}-{number}"
    status, before = call("/health")
    assert status == 200 and before["learned"] is None, (status, before)

    note = {"life": number, "note": f"about to die, checkpoint {checkpoint_id}"}
    with DIARY.open("a") as diary:
        diary.write(json.dumps(note) + "\n")

    checkpoint_s = lifecycle("checkpoint", checkpoint_id)

    call("/learn", "POST")
    status, learned = call("/health")
    assert status == 200 and learned["learned"], (status, learned)

    crash = call("/crash", "POST")
    time.sleep(2)  # Long enough to notice if something quietly revived it.
    dead = call("/health", timeout=10)
    assert dead[0] != 200, f"body is still alive: {dead}"

    start = time.monotonic()
    restore_s = lifecycle("restore", checkpoint_id)
    status, after = call("/health")
    back_s = time.monotonic() - start
    assert status == 200, (status, after)
    assert after["learned"] is None, f"file survived the restore: {after}"
    assert json.loads(DIARY.read_text().splitlines()[-1]) == note

    print(json.dumps({
        "life": number, "checkpoint_s": round(checkpoint_s, 2),
        "restore_s": round(restore_s, 2), "restore_until_healthy_s": round(back_s, 2),
        "learned_before_death": learned["learned"], "crash_reply": crash,
        "health_when_dead": dead, "learned_after_restore": after["learned"],
        "nest_note_survived": True,
    }, indent=1), flush=True)


for life in range(1, 4):
    one_life(life)
print("PASS: 3 real deaths, 3 real restores")
