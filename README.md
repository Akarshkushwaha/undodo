<p align="center"><img src="nest/web/undodo.svg" width="120" alt="Undodo's logo: an undo arrow that ends in a dodo's beak"></p>

# Undodo

**An AI dodo that builds its own skills, goes extinct when it messes up, hits undo, and remembers why.**

**[Visit Undodo](https://undodo-nest-car2r.sprites.app)**. Visitors can watch, open the graveyard and its black boxes, and re-run anything it has learned. Anyone can also ask it for something new, by typing or speaking: five new questions an hour each, because the AI allowance is small and free.

![Undodo is asked a hard question, runs out of memory, dies, is restored, reads its lesson and gets the answer right](docs/demo.gif)

*An animated film of a real run on the live Sprites, sped up. The code, the crash, the lesson, the restore time and the answer are the real ones.*

Undodo starts as an egg that can do nothing. Ask it for something and it writes a skill in Python, tests it and runs it inside its own body. If the skill works, Undodo grows a body part. If the skill kills it, Undodo really dies: its process is killed or hangs, the body fails its health check, and a [Fly.io Sprite](https://fly.io/sprites) checkpoint brings it back.

The body forgets. The memory doesn't. Every death leaves a lesson in Pinecone, outside the body, and the next life reads it before trying again.

It can't fly, but it has a black box. Every death also sends a full flight record to Box: each step, the cause and the exact code that crashed. The next life opens it before writing new code, and visitors can open it from the tombstone.

Every skill becomes a small knitted picture of its kind, and every lesson it died for becomes a pattern made from its own words. The newest 14 are sewn onto its tummy. The more it crashes, the smarter it gets.

Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas).

## How it works

1. **Hear.** You type or talk. Deepgram turns speech into text.
2. **Route.** If a skill it already has can answer, it takes a checkpoint and runs that one. Nothing new grows, but an old skill can still kill it.
3. **Remember.** It searches Pinecone for lessons from past lives on anything similar. If one of them was a death, it opens that black box in Box and reads the code that crashed.
4. **Plan.** A model on Groq writes a small skill and a test. If a past life died on something similar, it must first name what failed and what it will use instead. If you left out something it can't guess, such as a city for the weather, it asks you instead.
5. **Write a diary, then checkpoint.** It saves what it is about to try in Pinecone, then checkpoints the body. The diary comes first so a crash can't erase it.
6. **Install, test, run.** After every step the nest asks the body for its health.
7. **One of three things happens.**

| What happened | How we know | What follows |
| --- | --- | --- |
| **It worked** | The body is healthy and the answer matches the question asked | A body part grows and the lesson is saved |
| **It got hurt** | The skill failed, but the body is still healthy | A lesson is saved and it tries again, up to 3 times in one life |
| **It died** | The body failed its health check | The cause is read from systemd or the health check, a lesson is written, the flight record goes to Box, the body is restored from the checkpoint and a tombstone goes up. It gives up after 3 deaths on one request |

No death is staged. A tombstone is only written after a failed health check and a completed restore. No answer is staged either: the prompt forbids writing an answer into the code, and a skill is rejected if its code contains the result it returned. Results under 5 characters, such as 42, are too short to check this way.

Each kind of skill grows a different part: **glasses** read the web, **arms** work with files, the **antenna** is for alerts, **ears** for anything about sound, the **tail** for numbers and **wings** for automation.

## Architecture

```mermaid
flowchart LR
  you([You]) -->|text or voice| nest
  you -.->|keeper signs in| workos[WorkOS AuthKit] -.-> nest

  subgraph fly [Fly.io]
    subgraph nest [undodo-nest: the mind]
      api[Web page and API] --- loop[Life loop] --- book[(SQLite notebook)]
    end
    subgraph body [undodo-body: treated as hostile]
      launcher[Launcher: writes the autopsy] --> server[Skill server: 256 MB, 20 s]
    end
    gate{{Connector gateway: holds the API keys}}
    nest -->|"service grants: skills, exec, checkpoint, restore"| body
    nest --> gate
  end

  gate --> groq[Groq: writes and checks skills]
  gate --> pinecone[Pinecone: lessons]
  gate --> boxes[Box: black boxes]
  gate --> deepgram[Deepgram: ears and voice]
  body -->|read-only, 5 allowed sites| web[(Public web data)]
```

| Folder | What is in it |
| --- | --- |
| `nest/undodo/` | The mind. `life.py` is the main loop, `brain.py` holds the prompts, `memory.py` talks to Pinecone, `blackbox.py` keeps flight records in Box, `body.py` runs checkpoints and restores, `login.py` signs the keeper in through WorkOS, `guard.py` decides who may do what |
| `nest/web/` | The page. `dodo.js` builds the 3D dodo in code, `fabric.js` sews the quilt, `knit.js` turns words into stitches |
| `body/` | The skill server, its launcher and its network policy |
| `scripts/` | Setup and deploy |

## Why it needs Sprites

Undodo would not work as an ordinary web app.

- **Undo is real.** A checkpoint saves the whole disk before each risk. A restore replaces a dead body with the one from a moment earlier. In testing, a save took 0.3 to 0.8 seconds and a restore 1.4 to 2.7.
- **Somewhere safe to die.** AI-written code runs in a Sprite of its own, so the worst it can destroy is itself. The nest keeps running and tells the story.
- **Grants instead of passwords.** The nest may use the body's skill server and its checkpoints through service grants. The body has no grants, so it can't call back.
- **Keys that never touch the code.** Connectors add the API keys at the gateway. Neither Sprite ever holds one.
- **It sleeps.** Both Sprites pause when nobody is around, and the page closes its live stream after 5 quiet minutes so that they can.

## Connectors

Only the nest can use these. Each one is limited to Sprites whose name starts with `undodo-nest` and that carry the label `nest`.

| Connector | Used for |
| --- | --- |
| **Groq** (Custom API) | `gpt-oss-120b` writes skills and lessons, with `gpt-oss-20b` and `qwen3.8-27b` as backups. `gpt-oss-20b` also picks existing skills and checks that the answer fits the question |
| **Pinecone** | Stores one record per attempt and finds related lessons by meaning. Pinecone makes the embeddings itself |
| **Box** | Keeps one flight record per death: the steps, the cause, the code and its test. Pinecone finds the right lesson, Box holds the evidence behind it. If Box can't be reached, Undodo carries on without it |
| **Deepgram** | `nova-3` for listening, `aura-2-aurora-en` for speaking |

## Set it up from zero

You need a [Fly.io](https://fly.io) account with Sprites 2, the [`fly` command](https://fly.io/docs/flyctl/install/), and free API keys from [Groq](https://console.groq.com/keys), [Pinecone](https://app.pinecone.io) and [Deepgram](https://console.deepgram.com). Two Sprites fit in Fly.io's Free plan, which gives your personal organization $5 of usage a month once you add a card. If it goes over $5 in total, Fly.io bills the whole month. Use `fly` version 0.5.34 or later.

Replace `personal` with your organization's name if you use another one.

1. Log in and create both Sprites, their spend limits and the grants:

   ```sh
   fly auth login
   scripts/setup.sh personal
   ```

2. In the Fly.io dashboard, open **Sprites → Connectors** and add four. Paste each key there and nowhere else.

   | Provider | Settings |
   | --- | --- |
   | Custom API | Name `groq`, base URL `https://api.groq.com/openai/v1`, token in the header with the prefix `Bearer` |
   | Pinecone | Your API key |
   | Deepgram | Your API key |
   | Box | Log in with a new, empty account. The connector can read and write everything in it |

   On each one, set **Name Prefix** to `undodo-nest` and **Sprite Labels** to `nest`. Leave **Allow all sprites** off.

3. Install the body, then the nest. The nest creates its Pinecone index the first time it starts.

   ```sh
   scripts/deploy_body.sh personal
   scripts/deploy_nest.sh personal
   ```

4. Choose the keeper's passcode. The keeper has no hourly limit. To sign in instead of typing it, make a free WorkOS account, add `https://YOUR-NEST-ADDRESS/callback` under **Applications → Redirects**, and put the client ID and your address in `nest/config.json`. Then sign in on the page and type the passcode once. To undo the link, delete `/home/sprite/undodo-data/keeper-account` on the nest.

   ```sh
   scripts/set_passcode.sh personal
   ```

5. Find the address with `fly sprites url -s undodo-nest`. It is private until you decide otherwise:

   ```sh
   fly sprites config update undodo-nest --url-auth public
   ```

To start again from an egg, run `python3 reset_to_egg.py --yes` in `/home/sprite/undodo` on the nest. That erases every lesson, skill and life for good. Old flight records stay in Box until you delete them there.

## Safety choices

The body runs code that an AI wrote a second ago, so nothing in it is trusted.

- **No secrets in the body.** It has no connectors, grants or keys. Its access to the Sprite's own control API is blocked by folder, by address and by socket type, because the Sprite makes a new control socket each time it wakes.
- **Five websites, read-only.** The network policy allows `GET` and `HEAD` to Wikipedia, Open-Meteo (two addresses), Hacker News and Frankfurter. Nothing else is reachable, including private addresses.
- **Hard limits.** 256 MB of memory, no swap, 20 seconds, 64 processes, 50 MB per file and 20,000 characters of output. The disk is read-only except for its own folder.
- **It can't act on the outside world.** It can't send messages, log in, buy or delete anything.
- **Data is not instructions.** Web pages, past lessons, black boxes and requests are marked as data in every prompt, and the page shows them as plain text.
- **Anyone can ask, within limits.** Visitors get five new questions an hour each, and 40 questions and re-runs an hour between them. Skills run in the body, which holds no secrets. The keeper has no hourly limit and signs in through [WorkOS](https://workos.com) AuthKit. The login uses PKCE, so no WorkOS key exists anywhere in the project. The keeper types a passcode once to link their account, and after that the passcode opens nothing. Undodo stores a WorkOS user id and hashes of the session and passcode, never an email.
- **Questions are private, without a sign-up.** A random cookie tells browsers apart. The page, the live stream, the voice, the graveyard, the black boxes and the lessons Undodo recalls are limited to the public first run and that visitor's own. Questions aren't saved with the skills in the shared body. The keeper runs the servers, so the keeper could still read them.
- **Spend limits** on both Sprites.

## Known limits

- **It can be wrong.** Undodo checks that an answer fits the question, not that it is true. During testing it once gave a confident wrong answer that its own small test had missed. It must now compare calculations with a second, simpler method, which makes this less likely but not impossible.
- **The deadly demo question is chosen because it is risky.** The 10,000,000th term of the Recamán sequence needs more memory than the body has if you solve it the obvious way. Undodo isn't told that. Its prompt says only that nobody has told it what its body can survive. The prompts do contain general advice, such as preferring compact in-memory structures when it writes a lesson.
- **It doesn't always recover.** Some runs die twice, and some give up.
- **Free Groq limits** are 100 requests a day for each model. When they run out it can't learn anything new. Re-running a finished skill doesn't use Groq unless it kills the body, because then Groq writes the lesson. Groq also limits tokens, which can run out first.
- **It has a small monthly budget:** $2.50 for the nest and $1.50 for the body. If the nest runs out, the page is unavailable until the keeper raises the limit or a new month starts (UTC). If the body runs out, you can look around but not run skills.
- **Skills share one process and one folder,** so a badly behaved skill can read or change the code of the others. That code can hold details from the question it was written for, such as a date.
- **One request at a time.** Everyone shares one body, so its life number goes up when anyone's question kills it.
- **Skills use Python's standard library only.**
- **Speech recognition** mishears unusual words such as "Recamán".
- **The big dodo needs WebGL.** Without it the page still works, but shows only the logo.

## Licence

[MIT](LICENSE). The fonts, Caprasimo and Atkinson Hyperlegible, are under the [SIL Open Font License](nest/web/fonts), and [Three.js](nest/web/vendor/three-LICENSE.txt) is MIT.
