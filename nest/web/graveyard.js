import { nameplate } from "/fabric.js";
import { lessonBand, patch } from "/knit.js";

const list = document.querySelector("#graves");
await document.fonts.load("40px Caprasimo").catch(() => {});
nameplate(document.querySelector("#nameplate"));

function make(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function lifetime(seconds) {
  if (seconds < 90) return `${Math.round(seconds)} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 172800) return `${Math.round(seconds / 3600)} hours`;
  return `${Math.round(seconds / 86400)} days`;
}

/** The flight record. It is fetched from Box only when someone opens it. */
function blackBox(life) {
  const answer = make("dd"), button = make("button", "blackbox", "Open the black box"), inside = make("div", "record");
  button.setAttribute("aria-expanded", "false");
  inside.hidden = true;
  button.onclick = async () => {
    if (!inside.childElementCount) {
      button.disabled = true;
      button.textContent = "Opening…";
      try {
        const response = await fetch(`/api/lives/${life.number}/blackbox`), record = await response.json();
        if (!response.ok) throw new Error(record.detail);
        const steps = make("ol");
        steps.append(...record.steps.map((step) => {
          const line = make("li", step.kind);
          line.append(make("span", "when", `${step.at.toFixed(1)} s`), make("span", "", step.text));
          return line;
        }));
        inside.append(steps);
        if (record.code) inside.append(make("p", "", "The code that killed it"), make("pre", "", record.code));
      } catch (error) {
        button.disabled = false;
        button.textContent = error.message || "The black box is jammed. Try again.";
        return;
      }
      button.disabled = false;
    }
    inside.hidden = !inside.hidden;
    button.setAttribute("aria-expanded", String(!inside.hidden));
    button.textContent = inside.hidden ? "Open the black box" : "Close the black box";
  };
  answer.append(button, inside);
  return answer;
}

function grave(life) {
  const item = make("li", "grave");
  item.id = `life-${life.number}`;
  const stone = make("div", "stone-face");
  stone.append(make("h2", "", `Life ${life.number}`), make("p", "epitaph", life.epitaph || "It tried."),
    make("p", "dates", `Lived ${lifetime(life.died - life.born)}`));
  const facts = make("dl");
  for (const [term, text] of [["It was asked", life.request], ["What killed it", life.cause], ["What it learned", life.lesson],
    ["Brought back", `${new Date(life.died * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}, in ${life.restore_seconds} seconds, from checkpoint ${life.checkpoint}`]]) {
    const answer = make("dd", "", text);
    if (term === "What it learned" && text) {
      answer.className = "learned";
      answer.prepend(patch(lessonBand(text), 32, 10));
    }
    facts.append(make("dt", "", term), answer);
  }
  item.append(stone, facts);
  if (life.black_box) facts.append(make("dt", "", "What really happened"), blackBox(life));
  return item;
}

const state = await (await fetch("/api/state")).json();
document.querySelector("#empty").hidden = state.graveyard.length > 0;
list.append(...state.graveyard.map(grave));
if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
