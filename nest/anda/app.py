"""The nest's web API. Phase 1 is text only."""
import asyncio
import json
import threading
import time

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import body, life, memory, store

app = FastAPI(title="Anda", docs_url=None, redoc_url=None, openapi_url=None)
memory.ensure_index()
# A request cut off by a restart can never finish, so say so.
store.run("UPDATE asks SET status='error', answer='I was interrupted.' WHERE status='working'")


class Ask(BaseModel):
    request: str = Field(min_length=3, max_length=500)


@app.post("/api/ask")
def ask(ask: Ask):
    if life.one_at_a_time.locked():
        raise HTTPException(409, "Anda is busy with another request.")
    request = ask.request.strip()
    ask_id = store.run("INSERT INTO asks (request, status, asked) VALUES (?, 'working', ?)", request, time.time())
    threading.Thread(target=life.handle, args=(ask_id, request), daemon=True).start()
    return {"id": ask_id}


@app.get("/api/ask/{ask_id}")
def get_ask(ask_id: int):
    found = store.rows("SELECT * FROM asks WHERE id=?", ask_id)
    if not found:
        raise HTTPException(404)
    return found[0]


@app.get("/api/state")
def state():
    return {"life": store.current_life(), "skills": body.skills(),
            "graveyard": store.rows("SELECT * FROM lives WHERE died IS NOT NULL ORDER BY number DESC")}


@app.get("/api/events")
async def events(after: int = 0):
    """Live thoughts, as Server-Sent Events."""
    async def stream():
        last, quiet = after, 0
        while True:
            for row in store.rows("SELECT * FROM events WHERE id>? ORDER BY id LIMIT 100", last):
                last, quiet = row["id"], 0
                row["data"] = json.loads(row["data"])
                yield f"id: {last}\ndata: {json.dumps(row)}\n\n"
            quiet += 1
            if quiet % 30 == 0:
                yield ": still here\n\n"
            await asyncio.sleep(0.5)
    return StreamingResponse(stream(), media_type="text/event-stream")
