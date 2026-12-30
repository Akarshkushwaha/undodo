"""The main loop: hear, route, remember, plan, risk it, then grow, get hurt or die."""
import json
import subprocess
import sys
import threading
import time

from . import blackbox, body, brain, memory, store
from .config import CONFIG

one_at_a_time = threading.Lock()


def handle(ask_id, request, owner, again=None):
    """Answer one request in its own thread. `again` is a finished skill to simply run again."""
    with one_at_a_time:
        # Without this the nest would fall asleep mid-thought when nobody is watching.
        subprocess.run(["sprite-env", "keep-awake", "--for", "15m"], capture_output=True)
        try:
            status, answer = _do_again(ask_id, request, owner, again) if again else _live(ask_id, request, owner)
        except Exception as error:
            # The page is public, so the details go to the nest's own log.
            print(f"ask {ask_id} failed: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
            status, answer = "error", (
                "My brain has run out of free thinking for now. Ask me again later." if isinstance(error, brain.BrainError)
                else "Something outside my body broke, so I couldn't finish. Ask me again.")
            store.event(ask_id, "error", answer)
            try:
                _make_sure_body_is_alive(ask_id)
            except Exception as worse:  # The request must still be closed, or the page stays busy forever.
                print(f"could not revive the body: {worse}", file=sys.stderr, flush=True)
        finally:
            remember_skills()
            subprocess.run(["sprite-env", "keep-awake", "--release"], capture_output=True)
        store.run("UPDATE asks SET status=?, answer=?, finished=? WHERE id=?",
                  status, answer, time.time(), ask_id)


def remember_skills():
    """Keep a copy of the skill list, so opening the page never has to wake the body."""
    try:
        store.note("skills", _skills_in_body())
    except Exception as error:  # Skills can write to that folder, so it may hold anything.
        print(f"could not read the skills: {error}", file=sys.stderr, flush=True)


def _skills_in_body():
    """Which skills are there comes from the body. What they are, and whose, comes from the nest's notebook:
    every skill can read and change the body's folder, so nobody's question is kept there."""
    there = {s.get("name") for s in body.skills()}
    return [{**json.loads(row["info"]), "owner": row["owner"]}
            for row in store.rows("SELECT * FROM skills ORDER BY name") if row["name"] in there]


def visible(things, owner):
    """Only what is public or belongs to this visitor."""
    return [thing for thing in things if thing["owner"] in ("", owner)]


def _do_again(ask_id, request, owner, skill):
    """Visitors may re-run a finished skill, but only with the input it already handled."""
    say = lambda kind, text, **data: store.event(ask_id, kind, text, **data)
    say("hear", f"You asked again: {request}")
    if not body.alive()[0]:
        raise body.BodyError("my body was already unwell before I started")
    outcome, answer = _use_known_skill(say, ask_id, request, owner, skill, skill["example_input"], verify=False)
    if outcome == "success":
        return "done", answer
    say("give_up", "That worked before, but not this time.")
    return "gave_up", "That worked before, but not this time."


def _live(ask_id, request, owner):
    say = lambda kind, text, **data: store.event(ask_id, kind, text, **data)
    say("hear", f"I heard: {request}")
    if not body.alive()[0]:
        raise body.BodyError("my body was already unwell before I started")

    skills = visible(_skills_in_body(), owner)
    if skills:
        name, data = brain.route(request, skills)
        if name:
            skill = next(s for s in skills if s["name"] == name)
            outcome, result = _use_known_skill(say, ask_id, request, owner, skill, data)
            if outcome == "success":
                return "done", result
    else:
        say("route", "I have no skills yet.")

    this_life = []  # Short-term memory: lost at death, like everything in the body.
    injuries = deaths = 0
    while True:
        lessons = memory.recall(request, owner)
        say("remember", f"I found {len(lessons)} related lesson{'s' * (len(lessons) > 1)} in Pinecone." if lessons
            else "I searched Pinecone and remember nothing like this.",
            lessons=[{k: m.get(k) for k in ("_score", "outcome", "life_number", "lesson")} for m in lessons])

        plan = brain.build(request, lessons, this_life, _open_black_boxes(say, lessons))
        if plan["missing"]:
            question = f"{plan['missing']} Ask me again with that in it."
            say("answer", question)
            return "done", question
        taken = {s["name"] for s in body.skills()}
        plan["name"] = _free_name(plan["name"], taken)
        say("plan", plan["approach"], skill=plan["name"], body_part=plan["body_part"],
            changed_because=plan["changed_because"], model=plan["model"], code=plan["main_py"], test=plan["test_py"])

        outcome, result, lesson = _risk(say, ask_id, request, owner, plan, lessons)
        if outcome == "success":
            return "done", result
        if outcome == "injury":
            injuries += 1
            this_life.append({"approach": plan["approach"], "error": result, "lesson": lesson})
            if injuries > CONFIG["max_injuries"]:
                say("give_up", f"I tried {injuries} times and hurt myself each time. I can't do this one.")
                return "gave_up", f"I couldn't do it. Last problem: {result}"
        else:
            deaths += 1
            injuries, this_life = 0, []
            if deaths >= CONFIG["max_deaths"]:
                say("give_up", f"I died {deaths} times trying this. I can't do it.")
                return "gave_up", f"I died {deaths} times trying and couldn't do it. Last cause: {result}"


def _save_body(say, ask_id):
    """Checkpoint the body, and write it down, because recovery uses the newest one written down."""
    checkpoint = f"ask{ask_id}-{int(time.time() * 1000)}"
    say("checkpoint", f"I saved my body in {body.checkpoint(checkpoint)} s.", checkpoint=checkpoint)
    return checkpoint


def _risk(say, ask_id, request, owner, plan, lessons):
    """Diary first, then checkpoint, then try. Returns (outcome, result, lesson)."""
    life = store.current_life()
    record = {"request": request, "approach": plan["approach"], "outcome": "trying", "cause": "",
              "lesson": "", "skill_name": plan["name"], "life_number": life, "owner": owner}
    memory_id = memory.write(record)
    say("diary", "Before any risk, I wrote down what I'm about to try.")

    checkpoint = _save_body(say, ask_id)

    outcome, result = _attempt(say, request, plan)
    if outcome == "success":
        record.update(outcome="success", lesson=f"This worked: {plan['approach']}")
        memory.write(record, memory_id)
        info = {k: plan[k] for k in ("name", "description", "inputs", "body_part", "approach")}
        info.update(created_in_life=life, example_request=request, example_input=plan["input"])
        store.run("INSERT OR REPLACE INTO skills VALUES (?,?,?)", plan["name"], owner, json.dumps(info))
        say("grow", f"It works! I {_grown(plan['body_part'], owner)}.", body_part=plan["body_part"], skill=plan["name"])
        try:
            _save_body(say, ask_id)  # So a later recovery can't lose the new skill.
        except Exception as error:
            print(f"could not save the new skill: {error}", file=sys.stderr, flush=True)
        say("answer", result)
        return outcome, result, record["lesson"]

    if outcome == "injury":
        body.post("/remove", {"name": plan["name"]})
        lesson, _ = brain.learn(request, plan, outcome, result, lessons)
        record.update(outcome=outcome, cause=result, lesson=lesson)
        memory.write(record, memory_id)
        say("injury", f"That hurt, but I'm alive: {result}", lesson=lesson)
        return outcome, result, lesson

    return outcome, result, _die(say, ask_id, request, owner, plan, result, record, memory_id, checkpoint, life, lessons)


def _attempt(say, request, plan):
    """Install, test, then do the real job. The body's health decides life or death."""
    skill = {k: plan[k] for k in ("name", "description", "inputs", "body_part", "approach")}
    steps = [
        ("install", "I'm putting the new skill into my body.", "/install",
         {"skill": skill, "main_py": plan["main_py"], "test_py": plan["test_py"]}),
        ("test", "I'm testing it.", "/test", {"name": plan["name"]}),
        ("run", "The test passed. Now the real thing.", "/run", {"name": plan["name"], "input": plan["input"]}),
    ]
    reply = {}
    for kind, text, path, data in steps:
        say(kind, text)
        status, reply = body.post(path, data)
        alive, said = body.alive()
        if not alive:
            return "death", body.cause_of_death(said, reply)
        if status != 200 or not reply.get("ok"):
            return "injury", str(reply.get("error", f"status {status}"))[:500]
    answer = str(reply["result"].get("answer") or "")
    if not answer:
        return "injury", "My skill finished without an answer."
    value = str(reply["result"].get("value", ""))
    if len(value) >= 5 and value in plan["main_py"].replace("_", ""):
        return "injury", "I wrote the answer into my code instead of working it out. That's cheating."
    say("check", "Did I answer the right question?")
    try:
        problem = brain.check(request, plan["input"], reply["result"])
    except brain.BrainError:  # Never keep a skill that nobody checked.
        body.post("/remove", {"name": plan["name"]})
        raise
    if problem:
        return "injury", f"I answered the wrong question. {problem}"
    return "success", answer


def _die(say, ask_id, request, owner, plan, cause, record, memory_id, checkpoint, life, lessons=()):
    """Save the lesson outside the body, then restore the body from its checkpoint."""
    say("death", cause, life=life, skill=plan["name"])
    try:
        lesson, epitaph = brain.learn(request, plan, "death", cause, lessons)
    except RuntimeError:  # The brain may be rate-limited. The rebirth must still happen.
        lesson, epitaph = f"This approach killed me: {plan['approach']} {cause}", ""
    record.update(outcome="death", cause=cause, lesson=lesson)
    black_box = _seal_black_box(ask_id, request, plan, cause, lesson, life)
    if black_box:
        record["black_box"] = black_box
    memory_id = memory.write(record, memory_id)
    say("lesson", lesson)
    if black_box:
        say("seal", "My last moments and the code that killed me are safe in my black box.")
    seconds = body.restore(checkpoint)
    store.run("""UPDATE lives SET died=?, request=?, skill=?, approach=?, cause=?, lesson=?,
                 epitaph=?, checkpoint=?, restore_seconds=?, black_box=?, owner=? WHERE number=?""", time.time(), request, plan["name"],
              plan["approach"], cause, lesson, epitaph, checkpoint, seconds, black_box, owner, life)
    say("reborn", f"My body was restored in {seconds} s. This is life {store.current_life()}.")
    if not memory.wait_until_findable(request, owner, memory_id):
        say("remember", "My newest lesson isn't searchable yet, so I may not recall it.")
    return lesson


def _seal_black_box(ask_id, request, plan, cause, lesson, life):
    """Send the whole flight record to Box. Trouble there must never stop the rebirth."""
    steps = store.rows("SELECT ts, kind, text FROM events WHERE ask_id=? ORDER BY id", ask_id)
    try:
        return blackbox.seal({
            "life": life, "request": request, "approach": plan["approach"], "cause": cause, "lesson": lesson,
            "code": plan["main_py"], "test": plan["test_py"],
            "steps": [{"at": round(s["ts"] - steps[0]["ts"], 1), "kind": s["kind"], "text": s["text"]} for s in steps]})
    except Exception as error:
        print(f"could not seal the black box: {error}", file=sys.stderr, flush=True)


def _open_black_boxes(say, lessons):
    """Read the code behind the two closest deaths, so the next plan can avoid exactly that."""
    wrecks = []
    for lesson in [m for m in lessons if m.get("outcome") == "death" and m.get("black_box")][:2]:
        try:
            found = blackbox.unseal(lesson["black_box"])
        except Exception as error:
            print(f"could not open a black box: {error}", file=sys.stderr, flush=True)
            continue
        if found.get("code"):
            wrecks.append({"life": found.get("life"), "cause": found.get("cause"), "code": str(found["code"])[:3000]})
            say("unseal", f"I opened the black box from life {found.get('life')} and read the code that killed me.")
    return wrecks


def _use_known_skill(say, ask_id, request, owner, skill, data, verify=True):
    """A known skill can still kill the body with a new input, so checkpoint first."""
    name = skill["name"]
    say("route", f"I already know how: {name}.", skill=name)
    checkpoint = _save_body(say, ask_id)
    status, reply = body.post("/run", {"name": name, "input": data})
    alive, said = body.alive()
    if alive and status == 200 and reply.get("ok"):
        answer = str(reply["result"]["answer"])
        problem = brain.check(request, data, reply["result"]) if verify else ""
        if problem:
            say("injury", f"My old skill answered the wrong question. {problem}")
            return "injury", None
        say("answer", answer)
        return "success", answer
    if alive:
        say("injury", f"My old skill didn't manage it: {str(reply.get('error'))[:300]}")
        return "injury", None

    plan = {"name": name, "approach": skill["approach"], "input": data, "main_py": "", "test_py": ""}
    life = store.current_life()
    record = {"request": request, "approach": plan["approach"], "skill_name": name, "life_number": life, "owner": owner}
    cause = body.cause_of_death(said, reply)
    _die(say, ask_id, request, owner, plan, cause, record, None, checkpoint, life)
    return "death", None


def _make_sure_body_is_alive(ask_id):
    """After an unexpected error, bring a dead body back from its latest checkpoint."""
    if body.alive()[0]:
        return
    last = store.rows("SELECT data FROM events WHERE kind='checkpoint' ORDER BY id DESC LIMIT 1")
    if last:
        body.restore(json.loads(last[0]["data"])["checkpoint"])
        store.event(ask_id, "reborn", "My body was restored after an error.")


def _grown(part, owner):
    """"grew a tail" or "got glasses", and "grew another tail" or "polished my glasses" the next time."""
    already = any(s["body_part"] == part for s in visible(store.read_note("skills", []), owner))
    if part == "glasses":
        return "polished my glasses" if already else "got glasses"
    if part in ("tail", "antenna"):
        return f"grew another {part}" if already else f"grew {'an' if part == 'antenna' else 'a'} {part}"
    return f"grew more {part}" if already else f"grew {part}"


def _free_name(name, taken):
    clean = "".join(c if c.isalnum() else "_" for c in name.lower()).strip("_")[:36] or "skill"
    clean = clean if clean[0].isalpha() else f"s_{clean}"
    number, unique = 2, clean
    while unique in taken:
        unique, number = f"{clean}_{number}", number + 1
    return unique
