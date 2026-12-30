"""The black box: after each death, a full flight record goes to Box, outside the body.

Pinecone finds the right lesson by meaning. Box keeps the evidence behind it: every step of the last
flight and the exact code that crashed. The next life opens it before writing new code.
Box is an extra. If it is unreachable, Undodo still dies, learns and comes back without it.
"""
import json
import time
import uuid
from functools import cache

from .http import call, connector

FOLDER = "Undodo black boxes"
MAX_SIZE = 200_000


@cache
def _folder():
    """Create the folder. If it exists already, Box refuses and says which one it is."""
    status, data, _ = call("POST", f"{connector('box')}/2.0/folders", {"name": FOLDER, "parent": {"id": "0"}}, timeout=15)
    if status == 201:
        return data["id"]
    if status == 409:
        return data["context_info"]["conflicts"][0]["id"]
    raise RuntimeError(f"Box has no folder for me ({status}): {str(data)[:300]}")


def seal(record):
    """Save one flight record. Returns Box's file id."""
    name = f"life-{record['life']}-{time.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:4]}.json"
    line = f"undodo{uuid.uuid4().hex}"
    parts = [('name="attributes"', json.dumps({"name": name, "parent": {"id": _folder()}})),
             (f'name="file"; filename="{name}"', json.dumps(record, indent=2, ensure_ascii=False))]
    form = "".join(f"--{line}\r\nContent-Disposition: form-data; {head}\r\n\r\n{text}\r\n" for head, text in parts)
    status, data, _ = call("POST", f"{connector('box')}/upload/files/content", f"{form}--{line}--\r\n".encode(),
                           {"Content-Type": f"multipart/form-data; boundary={line}"}, timeout=20)
    if status != 201:
        raise RuntimeError(f"Box did not take the record ({status}): {str(data)[:300]}")
    return data["entries"][0]["id"]


@cache  # A record never changes, so visitors opening it again don't call Box again.
def unseal(file_id):
    """Read one flight record back."""
    if not str(file_id).isdigit():
        raise RuntimeError("that is not a Box file id")
    status, data, _ = call("GET", f"{connector('box')}/2.0/files/{file_id}/content", timeout=15)
    if status != 200 or "steps" not in data or len(str(data)) > MAX_SIZE:
        raise RuntimeError(f"Box could not open record {file_id} ({status})")
    return data
