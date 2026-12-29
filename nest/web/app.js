import { Creature } from "/creature.js";

const $ = (id) => document.getElementById(id);
const creature = new Creature($("creature"));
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
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Anda couldn't take that request.");
  return data;
}

// ---- Drawing -------------------------------------------------------------

function say(text) {
  $("says").textContent = text;
  $("bubble").classList.toggle("long", text.length > 140);
}

function drawAll() {
  creature.draw({ hatched, skills: state.skills, lives: state.graveyard });
  const skills = state.skills.length, deaths = state.graveyard.length;
  $("plaque").textContent = hatched
    ? `Life ${state.life}. ${skills || "No"} skill${skills === 1 ? "" : "s"}, ${deaths || "no"} death${deaths === 1 ? "" : "s"}.`
    : "An egg. It knows nothing yet.";
  $("grave-count").textContent = deaths ? ` (${deaths})` : "";
  drawSkills();
}

function drawSkills() {
  const items = state.skills.map((skill) => {
    const item = make("li");
    const button = make("button", "again", skill.example_request);
    button.title = skill.description;
    button.onclick = () => send(`/skills/${skill.name}/again`);
    item.append(button, make("span", "part-name", skill.body_part));
    return item;
  });
  $("skills").replaceChildren(...(items.length ? items : [make("li", "none", "Nothing. It hasn't learned a single thing.")]));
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
  if (lesson) item.append(make("p", "note", lesson));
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
  creature.mood(STEPS[event.kind]?.mood ?? "idle");

  if (event.kind === "grow") {
    state.skills = [...state.skills, { name: event.data.skill, body_part: event.data.body_part, example_request: state.latest.request }];
    drawAll();
  }
  if (event.kind === "death") say("…");
  else if (event.kind === "lesson") say("…");
  else if (event.kind !== "remember" || event.data.lessons?.length) say(event.text);
  if (event.kind === "reborn") {
    await refresh();
    say(event.text);
  }
  if (["answer", "give_up", "error"].includes(event.kind)) await finish(event);
  // Real steps can be a few milliseconds apart. Slow the drawing down a little so people can follow.
  await pause({ death: 1800, lesson: 1200, reborn: 1500, grow: 1100 }[event.kind] ?? 450);
}

async function hatch() {
  creature.mood("hatching");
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
  say(event.text);
  busy(false);
  if (event.ask_id === myAsk && event.kind !== "error" && $("aloud").checked) {
    new Audio(`/api/ask/${event.ask_id}/voice`).play().catch(() => {});
  }
  setTimeout(() => { if (event.id === lastEvent) creature.mood("idle"); }, 4000);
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
    return true;
  } catch (error) {
    busy(false);
    complain(error.message);
  }
}

// ---- Watching ------------------------------------------------------------
// An open stream keeps the Sprite awake and billed, so it closes when nobody is looking.

function watch() {
  $("wake").hidden = true;
  stream = new EventSource(`/api/events?after=${lastEvent}`);
  stream.onmessage = (message) => {
    const event = JSON.parse(message.data);
    queue = queue.then(() => live(event)).catch(console.error);
  };
  stream.addEventListener("nap", () => {
    unwatch();
    creature.mood("sleep");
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
$("wake").onclick = () => { creature.mood("idle"); watch(); };

// ---- Asking --------------------------------------------------------------

$("ask").onsubmit = async (submit) => {
  submit.preventDefault();
  const request = $("request").value.trim();
  if (await send("/ask", { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request }) })) {
    $("request").value = "";
  }
};

async function unlock() {
  await api("/keeper", { method: "POST" });
  $("ask").hidden = false;
  $("visitor").hidden = true;
}

$("keeper").onsubmit = async (submit) => {
  submit.preventDefault();
  passcode = $("passcode").value;
  try {
    await unlock();
    localStorage.setItem("passcode", passcode);
    complain("");
  } catch (error) {
    complain(error.message);
  }
};

let recorder = null;

$("mic").onclick = async () => {
  if (recorder) return recorder.stop();
  complain("");
  let microphone;
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return complain("Anda can't hear you. Allow the microphone for this page, or type instead.");
  }
  const pieces = [];
  recorder = new MediaRecorder(microphone);
  recorder.ondataavailable = (piece) => pieces.push(piece.data);
  recorder.onstop = async () => {
    const type = recorder.mimeType;
    recorder = null;
    microphone.getTracks().forEach((track) => track.stop());
    listening(false);
    creature.mood("think");
    try {
      const { text } = await api("/hear", { method: "POST", headers: { "Content-Type": type }, body: new Blob(pieces, { type }) });
      if (text.length < 3) throw new Error("Anda didn't catch that. Try again, a little closer.");
      $("request").value = text;
      $("ask").requestSubmit();
    } catch (error) {
      creature.mood("idle");
      complain(error.message);
    }
  };
  recorder.start();
  listening(true);
  creature.mood("listen");
  const mine = recorder;
  setTimeout(() => { if (recorder === mine) mine.stop(); }, 15000);
};

function listening(on) {
  $("mic").setAttribute("aria-pressed", on);
  $("mic-label").textContent = on ? "Stop" : "Speak";
}

// ---- Start ---------------------------------------------------------------

const { events, latest } = await refresh();
state.latest = latest;
hatched = Boolean(latest);
drawAll();
const working = latest?.status === "working";
for (const event of events) drawStep(event, latest.asked);
lastEvent = events.at(-1)?.id ?? 0;
say(!latest ? "…" : working ? events.at(-1)?.text ?? "…" : latest.answer);
if (!latest) $("feed").append(make("li", "none", "Silence. It's an egg."));
if (working) { busy(true); creature.mood(STEPS[events.at(-1)?.kind]?.mood ?? "think"); }
if (passcode) unlock().catch(() => localStorage.removeItem("passcode"));
if (!document.hidden) watch();
