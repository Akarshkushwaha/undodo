"""Memory that survives death: lessons live in Pinecone, outside the body.

Pinecone turns the text into vectors itself, so lessons are found by meaning.
"""
import time
import uuid

from .config import CONFIG
from .http import call_connector, connector

HEADERS = {"X-Pinecone-Api-Version": "2026-10"}
INDEX = CONFIG["pinecone_index"]
FIELDS = ["request", "approach", "outcome", "cause", "lesson", "skill_name", "life_number", "timestamp", "black_box"]


def _documents(action, body):
    url = f"{connector('pinecone')}/indexes/{INDEX}/namespaces/{CONFIG['pinecone_namespace']}/documents/{action}"
    status, data, _ = call_connector("POST", url, body, HEADERS)
    if status not in (200, 201, 202):
        raise RuntimeError(f"Pinecone {action} failed ({status}): {str(data)[:300]}")
    return data


def ensure_index():
    base = connector("pinecone")
    status, _, _ = call_connector("GET", f"{base}/indexes/{INDEX}", headers=HEADERS)
    if status == 404:
        status, data, _ = call_connector("POST", f"{base}/indexes", {
            "name": INDEX,
            "deployment": {"deployment_type": "managed", "cloud": "aws", "region": "us-east-1"},
            "schema": {"fields": {"text": {"type": "string", "embed": {"model": "llama-text-embed-v2"}}}},
        }, HEADERS)
        if status != 201:
            raise RuntimeError(f"could not create the memory index: {data}")


def write(record, record_id=None):
    """Save or replace one memory. `text` is the part Pinecone searches by meaning."""
    record_id = record_id or uuid.uuid4().hex
    text = " ".join(str(record.get(k, "")) for k in ("request", "approach", "lesson"))
    _documents("upsert", {"documents": [{
        "_id": record_id, "text": text[:8000], "timestamp": int(time.time()), **record}]})
    return record_id


def recall(request, owner, top_k=5):
    """Find finished lessons related to a request, best match first: this visitor's own and the public ones."""
    data = _documents("search", {
        "top_k": top_k,
        "score_by": [{"type": "embed", "fields": ["text"], "query": request[:2000]}],
        "filter": {"outcome": {"$in": ["success", "injury", "death"]}, "owner": {"$in": ["everyone", owner]}},
        "include_fields": FIELDS,
    })
    return [m for m in data["matches"] if m["_score"] >= CONFIG["recall_min_score"]]


def wait_until_findable(request, owner, record_id, seconds=15):
    """New lessons take about a second to become searchable. Don't be reborn before then."""
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if any(m["_id"] == record_id for m in recall(request, owner, top_k=20)):
            return True
        time.sleep(0.5)
    return False
