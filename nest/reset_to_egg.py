"""Turn Undodo back into an egg: forget every lesson, skill, life and request.

This cannot be undone. Old black boxes stay in Box, because its connector can't delete, but nothing uses them again. Run inside the nest: python3 reset_to_egg.py --yes
"""
import sys
import time

from undodo import body, memory, store

if "--yes" not in sys.argv:
    sys.exit(__doc__)
if store.rows("SELECT 1 FROM asks WHERE status='working'"):
    sys.exit("Undodo is busy. Try again when it has finished.")
memory._documents("delete", {"delete_all": True})
# Deleting takes a moment to show up in searches, so wait until several in a row are empty.
search = {"top_k": 1, "score_by": [{"type": "embed", "fields": ["text"], "query": "anything"}]}
empty, deadline = 0, time.time() + 40
while empty < 4:
    if time.time() > deadline:
        sys.exit("Pinecone still returns old lessons. Wait a little and run this again.")
    empty = 0 if memory._documents("search", search)["matches"] else empty + 1
    time.sleep(0.5)
for skill in body.skills():
    body.post("/remove", {"name": skill["name"]})
for table in ("events", "asks", "lives", "notes", "skills"):
    store.run(f"DELETE FROM {table}")
print("Undodo is an egg again. Skills:", len(body.skills()), "Life:", store.current_life())
