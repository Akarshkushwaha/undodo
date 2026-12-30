import { CUTS, fabric, nameplate } from "/fabric.js";
import { lessonBand, patch, skillBand } from "/knit.js";

const $ = (id) => document.getElementById(id);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

let state = { skills: [], graveyard: [], events: [], latest: null, life: 1 };
let hatched = false;
let lastEvent = 0;
let stream = null;
let myAsk = null; // The request made from this page, so only its answer is read aloud.
let queue = Promise.resolve();
let passcode = localStorage.getItem("passcode") ?? "";

// What each step looks like, and which service really did it.
const STEPS = {
  hear: { mood: "listen" },
  route: { mood: "think" },
  remember: { mood: "think", by: "Pinecone" },
  plan: { mood: "think", by: "Groq" },
  diary: { mood: "think", by: "Pinecone" },
  checkpoint: { mood: "brave", by: "Sprite checkpoint" },
  install: { mood: "brave" },
  test: { mood: "shake" },
  run: { mood: "shake" },
  check: { mood: "think", by: "Groq" },
  grow: { mood: "happy" },
  answer: { mood: "happy" },
  injury: { mood: "hurt" },
  death: { mood: "dead" },
  lesson: { mood: "dead", by: "Pinecone" },
  seal: { mood: "dead", by: "Box" },
  unseal: { mood: "think", by: "Box" },
  reborn: { mood: "reborn", by: "Sprite restore" },
  give_up: { mood: "hurt" },
  error: { mood: "hurt" },
};

function make(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, { ...options, headers: { "X-Passcode": passcode, ...options.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Undodo couldn't take that request.");
  return data;
}

// ---- Drawing -------------------------------------------------------------

await document.fonts.load("40px Caprasimo").catch(() => {});
nameplate($("nameplate"));

// The page still works, just without the big dodo, if a browser can't draw in 3D.
let dodo = { draw() {}, mood() {}, talk() {}, wear() {}, look() {} };
try {
  const { Stage } = await import("/stage.js");
  dodo = new Stage($("stage"), $("spot"));
} catch (error) {
  console.warn("No 3D here:", error);
  document.body.classList.add("flat");
}

function feel(mood) {
  dodo.mood(mood);
  document.body.classList.toggle("dusk", mood === "dead");
}

for (const cut of Object.keys(CUTS)) {
  const swatch = make("button", "swatch");
  swatch.setAttribute("aria-label", `Cut it from ${cut} cotton`);
  swatch.style.backgroundImage = `url(${fabric(CUTS[cut][3]).toDataURL()})`;
  swatch.onclick = () => dodo.wear(cut);
  $("swatches").append(swatch);
}

/** `silent` leaves the beak shut, for words that are about to be spoken aloud. */
function say(text, silent = false) {
  $("says").textContent = text;
  $("bubble").classList.toggle("long", text.length > 140);
  if (text.length > 2 && !silent) dodo.talk(Math.min(5, 0.6 + text.length * 0.035));
}

function drawAll() {
  const { skills, graveyard: lives, life } = state;
  dodo.draw({ hatched, skills, lives, life });
  const parts = [...new Set(skills.map((skill) => skill.body_part))];
  $("stage").setAttribute("aria-label", hatched
    ? `A patchwork dodo that watches your mouse. Life ${life}, ${skills.length} skills, ${lives.length} deaths. Grown so far: ${parts.join(", ") || "nothing"}.`
    : "A patchwork egg in a woolly hat.");
  $("grave-count").textContent = lives.length ? ` (${lives.length})` : "";
  drawPatches();
}

/** Skills and lessons, newest first, each beside its own knitted patch. */
function drawPatches() {
  const learned = [
    ...state.skills.map((skill) => ({ life: skill.created_in_life ?? state.life, skill })),
    ...state.graveyard.filter((life) => life.lesson).map((life) => ({ life: life.number + 0.5, dead: life })),
  ].sort((a, b) => b.life - a.life);
  const items = learned.map(({ skill, dead }) => {
    const item = make("li"), words = make("div", "words");
    if (skill) {
      const button = make("button", "again", skill.example_request);
      button.title = skill.description;
      button.disabled = document.body.classList.contains("busy");
      button.onclick = () => send(`/skills/${skill.name}/again`);
      words.append(button, make("span", "source", `A skill that earned it ${["tail", "antenna"].includes(skill.body_part) ? "its " : ""}${skill.body_part}. Press to see it again.`));
      item.append(patch(skillBand(skill)), words);
    } else {
      const link = make("a", "", `Life ${dead.number} died for this lesson.`);
      link.href = `/graveyard#life-${dead.number}`;
      const source = make("span", "source");
      source.append(link);
      words.append(make("span", "", dead.lesson), source);
      item.append(patch(lessonBand(dead.lesson)), words);
    }
    return item;
  });
  $("patches").replaceChildren(...(items.length ? items : [make("li", "none", "Only plain cotton so far. It hasn't learned a single thing.")]));
}

function drawStep(event, asked) {
  const step = STEPS[event.kind] ?? {};
  const item = make("li", `step ${event.kind}`);
  const head = make("div", "head");
  head.append(make("span", "when", `${Math.max(0, event.ts - asked).toFixed(1)} s`), make("span", "text", event.text));
  if (step.by) head.append(make("span", "by", step.by));
  item.append(head);

  const { lesson, lessons, changed_because: changed, code, test } = event.data;
  if (changed) item.append(make("p", "note", changed));
  if (lesson) {
    const note = make("p", "note knit", lesson);
    note.prepend(patch(lessonBand(lesson), 16, 5));
    item.append(note);
  }
  for (const found of lessons ?? []) {
    const note = make("p", "note", found.lesson);
    note.append(make("span", "source", `From life ${found.life_number}, ${found.outcome}. Match ${Math.round(found._score * 100)}%.`));
    item.append(note);
  }
  if (code) {
    const details = make("details");
    details.append(make("summary", "", "The code it wrote"), make("pre", "", code), make("p", "", "Its test"), make("pre", "", test));
    item.append(details);
  }
  $("feed").append(item);
  $("feed").scrollTop = $("feed").scrollHeight;
}

// ---- Living --------------------------------------------------------------

async function live(event) {
  if (event.id <= lastEvent) return;
  lastEvent = event.id;
  if (state.latest?.id !== event.ask_id) {
    state.latest = await api(`/ask/${event.ask_id}`);
    $("feed").replaceChildren();
  }
  if (event.kind === "hear") busy(true);
  if (event.kind === "hear" && !hatched) await hatch();
  drawStep(event, state.latest.asked);
  feel(STEPS[event.kind]?.mood ?? "idle");

  if (event.kind === "grow") {
    state.skills = [...state.skills, { name: event.data.skill, body_part: event.data.body_part, example_request: state.latest.request, created_in_life: state.life }];
    drawAll();
  }
  if (["death", "lesson", "seal"].includes(event.kind)) say("…");
  else if (event.kind !== "remember" || event.data.lessons?.length) say(event.text, isAloud(event));
  if (event.kind === "reborn") {
    await refresh();
    say(event.text, isAloud(event));
  }
  if (["answer", "give_up", "error"].includes(event.kind)) await finish(event);
  // Real steps can be a few milliseconds apart. Slow the drawing down a little so people can follow.
  await pause({ death: 1800, lesson: 1200, reborn: 1500, grow: 1100 }[event.kind] ?? 450);
}

async function hatch() {
  feel("hatching");
  await pause(1100);
  hatched = true;
  drawAll();
}

async function finish(event) {
  for (let i = 0; i < 20; i++) {
    if ((await api(`/ask/${event.ask_id}`)).status !== "working") break;
    await pause(250);
  }
  await refresh();
  say(event.text, isSpoken(event));
  busy(false);
  if (isSpoken(event)) speak(event);
  setTimeout(() => { if (event.id === lastEvent) feel("idle"); }, 4000);
}

const isAloud = (event) => event.ask_id === myAsk && $("aloud").checked; // Then only its real voice moves the beak.
const isSpoken = (event) => ["answer", "give_up"].includes(event.kind) && isAloud(event);

/** Speak the answer in a small, high voice. The beak moves only while there is sound. */
function speak(event) {
  const voice = new Audio(`/api/ask/${event.ask_id}/voice`);
  voice.preservesPitch = false; // Playing it faster then also makes it higher.
  voice.playbackRate = 1.18;
  voice.onplaying = () => dodo.talk(voice.duration / voice.playbackRate);
  voice.onended = () => dodo.talk(0);
  voice.play().catch(() => say(event.text)); // No sound? Then at least move the beak.
}

async function refresh() {
  const { events, latest, ...rest } = await api("/state");
  state = { ...state, ...rest };
  drawAll();
  return { events, latest };
}

function busy(on) {
  document.body.classList.toggle("busy", on);
  for (const button of document.querySelectorAll(".again, #ask button")) button.disabled = on;
}

function complain(text) {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}

async function send(path, options) {
  complain("");
  busy(true);
  try {
    if (!stream) watch();
    myAsk = (await api(path, { method: "POST", ...options })).id;
    $("bubble").scrollIntoView({ block: "center" }); // The skill buttons are far below the dodo.
    return true;
  } catch (error) {
    busy(false);
    complain(error.message);
    $("notice").scrollIntoView({ block: "center" });
  }
}

// ---- Watching ------------------------------------------------------------
// An open stream keeps the Sprite awake and billed, so it closes when nobody is looking.

function watch() {
  $("wake").hidden = true;
  stream = new EventSource(`/api/events?after=${lastEvent}`);
  stream.onmessage = (message) => {
    const event = JSON.parse(message.data);
    queue = queue.then(() => live(event)).catch((error) => { console.error(error); busy(false); });
  };
  // The browser retries a dropped stream by itself, but gives up for good on an error reply.
  stream.onerror = () => {
    if (stream?.readyState !== EventSource.CLOSED) return;
    unwatch();
    busy(false);
    $("wake").hidden = false;
  };
  stream.addEventListener("nap", () => {
    unwatch();
    feel("sleep");
    $("wake").hidden = false;
  });
}

function unwatch() {
  stream?.close();
  stream = null;
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) unwatch();
  else if (!stream) watch();
});
$("wake").onclick = () => { feel("idle"); watch(); };

// ---- Asking --------------------------------------------------------------

$("ask").onsubmit = async (submit) => {
  submit.preventDefault();
  const request = $("request").value.trim();
  if (await send("/ask", { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request }) })) {
    $("request").value = "";
  }
};

/** Anyone may ask. This shows the keeper's way in: sign in, or type the passcode once to link the account. */
async function whoAmI() {
  let me = await api("/me");
  if (me.keeper && me.signed_in && !me.linked) { // This browser already knows the passcode, so link right away.
    await api("/keeper", { method: "POST" });
    me = await api("/me");
  }
  if (me.linked) localStorage.removeItem("passcode"); // It opens nothing any more.
  $("visitor").hidden = me.keeper;
  $("sign-out").hidden = !me.signed_in;
  $("leave").hidden = !(me.keeper && me.signed_in);
  $("sign-in").hidden = me.signed_in;
  $("keeper").hidden = me.linked;
  $("who").textContent = !me.signed_in ? (me.linked ? "" : "Sign in, or use the passcode.")
    : me.linked ? "You're signed in, but Undodo only listens to its keeper."
      : "You're signed in. Type the passcode once, and only this account will be its keeper.";
  return me;
}

$("leave").onclick = $("sign-out").onclick = async () => {
  await api("/logout", { method: "POST" });
  await whoAmI();
};

$("keeper").onsubmit = async (submit) => {
  submit.preventDefault();
  passcode = $("passcode").value;
  try {
    await api("/keeper", { method: "POST" });
    localStorage.setItem("passcode", passcode);
    await whoAmI();
    complain("");
  } catch (error) {
    complain(error.message);
  }
};

// It watches you type.
$("request").addEventListener("input", ({ target }) => {
  const box = target.getBoundingClientRect();
  dodo.look({ clientX: box.x + Math.min(box.width, 14 + target.value.length * 8), clientY: box.y + box.height / 2 });
});

let recorder = null;

$("mic").onclick = async () => {
  if (recorder) return recorder.stop();
  complain("");
  let microphone;
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return complain("Undodo can't hear you. Allow the microphone for this page, or type instead.");
  }
  const pieces = [];
  recorder = new MediaRecorder(microphone);
  recorder.ondataavailable = (piece) => pieces.push(piece.data);
  recorder.onstop = async () => {
    const type = recorder.mimeType;
    recorder = null;
    microphone.getTracks().forEach((track) => track.stop());
    listening(false);
    feel("think");
    try {
      const { text } = await api("/hear", { method: "POST", headers: { "Content-Type": type }, body: new Blob(pieces, { type }) });
      if (text.length < 3) throw new Error("Undodo didn't catch that. Try again, a little closer.");
      $("request").value = text;
      $("ask").requestSubmit();
    } catch (error) {
      feel("idle");
      complain(error.message);
    }
  };
  recorder.start();
  listening(true);
  feel("listen");
  const mine = recorder;
  setTimeout(() => { if (recorder === mine) mine.stop(); }, 15000);
};

function listening(on) {
  $("mic").setAttribute("aria-pressed", on);
  $("mic-label").textContent = on ? "Stop" : "Speak";
}

// ---- Start ---------------------------------------------------------------

const { events, latest } = await refresh().catch((error) => {
  complain("Undodo is waking up. Reload the page in a moment.");
  throw error;
});
state.latest = latest;
hatched = Boolean(latest);
drawAll();
const working = latest?.status === "working";
for (const event of events) drawStep(event, latest.asked);
lastEvent = events.at(-1)?.id ?? 0;
say(!latest ? "…" : working ? events.at(-1)?.text ?? "…" : latest.answer);
if (!latest) $("feed").append(make("li", "none", "Silence. It's an egg."));
if (working) { busy(true); feel(STEPS[events.at(-1)?.kind]?.mood ?? "think"); }
const me = await whoAmI().catch(() => null);
if (location.search === "?sign-in-failed") complain("That sign-in didn't work. Try again.");
if (location.search === "?signed-in" && !me?.keeper) $("visitor").querySelector("details").open = true;
if (location.search) history.replaceState(null, "", "/");
if (!document.hidden) watch();
