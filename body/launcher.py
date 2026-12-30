"""Starts the body inside a locked-down systemd unit and writes its autopsy.

The launcher lives outside the body's memory limit, so when the kernel kills the
body, this process survives just long enough to write down why.
"""
import json
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

UNIT = "undodo-body"
AUTOPSY = Path("/opt/undodo/autopsy.json")
MEMORY = "256M"

LIMITS = {
    "User": "undodo",
    "MemoryMax": MEMORY,
    "MemorySwapMax": "0",
    "TasksMax": "64",
    "LimitFSIZE": "50M",
    "NoNewPrivileges": "yes",
    "ProtectSystem": "strict",  # The whole disk is read-only...
    "ProtectHome": "yes",
    "PrivateTmp": "yes",
    "ReadWritePaths": "/srv/undodo",  # ...except Undodo's own folder.
    # Skills may not manage the Sprite. Its control API has a socket and an address, so block both.
    # The Sprite makes a new socket whenever it wakes, so hiding that one file is not enough:
    # hide its whole folder, and allow no local sockets at all.
    "InaccessiblePaths": "/.sprite",
    "RestrictAddressFamilies": "AF_INET AF_INET6",
    "IPAddressDeny": "198.18.0.1",
}


def systemctl(*args):
    return subprocess.run(["sudo", "systemctl", *args], capture_output=True, text=True).stdout


def main():
    systemctl("stop", UNIT)
    systemctl("reset-failed", UNIT)
    AUTOPSY.unlink(missing_ok=True)
    signal.signal(signal.SIGTERM, lambda *_: (systemctl("stop", UNIT), sys.exit(0)))

    command = ["sudo", "systemd-run", "--quiet", "--wait", "--pipe", f"--unit={UNIT}"]
    command += [f"--property={key}={value}" for key, value in LIMITS.items()]
    # An egress policy re-signs HTTPS, so Python needs the Sprite's certificates.
    command += [f"--setenv={k}={os.environ[k]}" for k in ("SSL_CERT_FILE",) if k in os.environ]
    command += ["/usr/bin/python3", "-I", "/opt/undodo/server.py"]  # -I ignores start-up files a skill may have left
    started = time.time()
    subprocess.run(command)

    shown = systemctl("show", UNIT, "-p", "Result,ExecMainCode,ExecMainStatus,MemoryPeak")
    facts = dict(line.split("=", 1) for line in shown.splitlines() if "=" in line)
    facts.update(memory_limit=MEMORY, lived_seconds=round(time.time() - started, 1))
    AUTOPSY.write_text(json.dumps(facts))
    sys.exit(1)


main()
