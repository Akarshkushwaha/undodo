"""Anda's body, Phase 0: the smallest server that can live, learn and die.

Standard library only, so the Sprite needs no installs.
Only Sprites with a service grant can reach it; it has no public URL.
"""
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

LEARNED = Path(os.environ.get("ANDA_LEARNED", "/home/sprite/learned.txt"))


class Body(BaseHTTPRequestHandler):
    def reply(self, status, data):
        payload = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path != "/health":
            return self.reply(404, {"error": "not found"})
        learned = LEARNED.read_text() if LEARNED.exists() else None
        self.reply(200, {"alive": True, "pid": os.getpid(), "learned": learned})

    def do_POST(self):
        if self.path == "/learn":
            LEARNED.write_text("written after the checkpoint")
            self.reply(200, {"learned": True})
        elif self.path == "/crash":
            os.abort()  # A real process crash (SIGABRT): no reply is ever sent.
        else:
            self.reply(404, {"error": "not found"})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8080"))
    ThreadingHTTPServer(("0.0.0.0", port), Body).serve_forever()
