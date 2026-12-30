"""The nest's web server: the pages, the API and the live stream of thoughts."""
import asyncio
import json
import sys
import threading
import time

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import blackbox, guard, life, memory, store, voice
from .config import ROOT

NAP_AFTER = 300  # Seconds of quiet before a watcher is sent away, so the Sprite can sleep.
MAX_AUDIO = 3_000_000
RUNS_PER_HOUR = 20
MAX_WATCHERS = 200  # Later visitors still get the page, just not the live stream.
watchers = set()

app = FastAPI(title="Undodo", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(GZipMiddleware, minimum_size=2000, compresslevel=5)  # Phones download a quarter of the 3D code this way.


def wake_up():
    """Runs beside the server, so the page still opens when Pinecone or the body is unreachable."""
    life.remember_skills()
    memory.ensure_index()


threading.Thread(target=wake_up, daemon=True).start()
# A request cut off by a restart can never finish, so say so.
for cut in store.rows("SELECT id FROM asks WHERE status='working'"):
    store.event(cut["id"], "error", "I was interrupted.")
store.run("UPDATE asks SET status='error', answer='I was interrupted.' WHERE status='working'")


@app.middleware("http")
async def safety_headers(request, call_next):
    # Refuse strangers before their message is read, so a giant one can't fill the memory.
    if request.url.path == "/api/ask" and not guard.is_keeper(request.headers.get("x-passcode", "")):
        response = JSONResponse({"detail": "That isn't the keeper's passcode."}, 401)
    else:
        response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; media-src 'self' blob:; img-src 'self' data:; frame-ancestors 'none'")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-cache"
    return response


class Ask(BaseModel):
    request: str = Field(min_length=3, max_length=500)


def out_of_order(error, text):
    """Tell the visitor something plain, and keep the technical details in the nest's own log."""
    print(f"{type(error).__name__}: {error}", file=sys.stderr, flush=True)
    return HTTPException(502, text)


def start(request, again=None):
    if life.one_at_a_time.locked():
        raise HTTPException(409, "Undodo is busy. Watch it finish first.")
    ask_id = store.run("INSERT INTO asks (request, status, asked) VALUES (?, 'working', ?)", request, time.time())
    threading.Thread(target=life.handle, args=(ask_id, request, again), daemon=True).start()
    return {"id": ask_id}


@app.post("/api/ask")
def ask(ask: Ask, x_passcode: str = Header("")):
    """Ask for anything. This can write new skills, so only the keeper may do it."""
    guard.require_keeper(x_passcode)
    return start(ask.request.strip())


@app.post("/api/skills/{name}/again")
def again(name: str, request: Request):
    """Anyone may re-run a finished skill, a few times a minute."""
    skill = next((s for s in store.read_note("skills", []) if s["name"] == name), None)
    if not skill:
        raise HTTPException(404, "Undodo doesn't know that skill.")
    if life.one_at_a_time.locked():
        raise HTTPException(409, "Undodo is busy. Watch it finish first.")
    # Each run costs a little money, so an hour holds only so many.
    if store.rows("SELECT COUNT(*) AS n FROM asks WHERE asked > ?", time.time() - 3600)[0]["n"] >= RUNS_PER_HOUR:
        raise HTTPException(429, "Undodo is tired. Try again within the hour.")
    guard.limit("again", 6, 60)
    return start(skill["example_request"], again=skill)


@app.post("/api/keeper")
def keeper(x_passcode: str = Header("")):
    guard.require_keeper(x_passcode)
    return {"ok": True}


@app.post("/api/hear")
async def hear(request: Request, x_passcode: str = Header("")):
    """Turn a recording into text. The page then sends the text like any other request."""
    guard.require_keeper(x_passcode)
    kind = request.headers.get("content-type", "")
    audio = bytearray()
    async for chunk in request.stream():
        audio += chunk
        if len(audio) > MAX_AUDIO:
            raise HTTPException(413, "That recording is too long.")
    if not kind.startswith("audio/") or not audio:
        raise HTTPException(400, "Send a recording.")
    try:
        text = await asyncio.to_thread(voice.hear, bytes(audio), kind)
    except RuntimeError as error:
        raise out_of_order(error, "My ears aren't working right now. Type to me instead.")
    return {"text": text}


@app.get("/api/ask/{ask_id}")
def get_ask(ask_id: int):
    found = store.rows("SELECT * FROM asks WHERE id=?", ask_id)
    if not found:
        raise HTTPException(404)
    return found[0]


@app.get("/api/ask/{ask_id}/voice")
def get_voice(ask_id: int):
    found = get_ask(ask_id)
    if found["status"] not in ("done", "gave_up"):
        raise HTTPException(404)
    try:
        return FileResponse(voice.speak(found["answer"]), media_type="audio/mpeg")
    except RuntimeError as error:
        raise out_of_order(error, "I've lost my voice for now.")


@app.get("/api/state")
def state():
    """Everything the pages need. Reads only the nest's notebook, so it never wakes the body."""
    latest = store.rows("SELECT id, request, status, answer, asked FROM asks ORDER BY id DESC LIMIT 1")
    return {
        "life": store.current_life(),
        "skills": store.read_note("skills", []),
        "graveyard": store.rows("SELECT * FROM lives WHERE died IS NOT NULL ORDER BY number DESC"),
        "latest": latest[0] if latest else None,
        "events": _events("ask_id=?", latest[0]["id"]) if latest else [],
    }


@app.get("/api/lives/{number}/blackbox")
def black_box(number: int):
    """The flight record of one death, straight from Box. Anyone may read it."""
    found = store.rows("SELECT black_box FROM lives WHERE number=? AND black_box IS NOT NULL", number)
    if not found:
        raise HTTPException(404, "That life left no black box.")
    guard.limit("black box", 60, 60)
    try:
        return blackbox.unseal(found[0]["black_box"])
    except RuntimeError as error:
        raise out_of_order(error, "The black box is jammed. Try again later.")


def _events(where, value):
    found = store.rows(f"SELECT * FROM events WHERE {where} ORDER BY id LIMIT 300", value)
    return [{**row, "data": json.loads(row["data"])} for row in found]


@app.get("/api/events")
async def events(after: int = 0):
    """Live thoughts, as Server-Sent Events. An open stream keeps the Sprite awake, so quiet ones end."""
    if len(watchers) >= MAX_WATCHERS:
        raise HTTPException(503, "Too many people are watching.")

    async def stream():
        me = object()
        watchers.add(me)
        try:
            last, quiet_since, beat = after, time.monotonic(), 0
            while time.monotonic() - quiet_since < NAP_AFTER:
                for row in _events("id>?", last):
                    last, quiet_since = row["id"], time.monotonic()
                    yield f"id: {last}\ndata: {json.dumps(row)}\n\n"
                beat += 1
                if beat % 40 == 0:
                    yield ": still here\n\n"
                await asyncio.sleep(0.4)
            yield "event: nap\ndata: {}\n\n"
        finally:
            watchers.discard(me)
    return StreamingResponse(stream(), media_type="text/event-stream")


@app.get("/graveyard")
def graveyard():
    return FileResponse(ROOT / "web/graveyard.html")


app.mount("/", StaticFiles(directory=ROOT / "web", html=True))
