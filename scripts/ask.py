"""Ask Undodo something and print every real step. Run inside the nest:
python3 ask.py "how many primes are there below 1000?"
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

API = "http://localhost:8080/api"
KEY = Path("/home/sprite/undodo-data/local-key").read_text()


def get(path, body=None):
    data = json.dumps(body).encode() if body else None
    request = urllib.request.Request(API + path, data, {
        "Content-Type": "application/json", "X-Passcode": KEY, "Cookie": f"__Host-visitor={KEY}"})
    return urllib.request.urlopen(request, timeout=60)


ask_id = json.load(get("/ask", {"request": sys.argv[1]}))["id"]
started = time.time()
for line in get("/events"):
    if not line.startswith(b"data: "):
        continue
    event = json.loads(line[6:])
    if event["ask_id"] != ask_id:
        continue
    print(f"{event['ts'] - started:6.1f}s  {event['kind']:<10} {event['text']}", flush=True)
    extra = {k: v for k, v in event["data"].items() if v and k in ("changed_because", "lesson", "lessons", "model")}
    if extra:
        print("          ", json.dumps(extra)[:900], flush=True)
    if event["kind"] in ("answer", "give_up", "error"):
        break
while (done := json.load(get(f"/ask/{ask_id}")))["status"] == "working":
    time.sleep(0.2)
print(f"\n{done['status'].upper()}: {done['answer']}")
