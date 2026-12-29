const list = document.querySelector("#graves");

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

function grave(life) {
  const item = make("li", "grave");
  item.id = `life-${life.number}`;
  const stone = make("div", "stone-face");
  stone.append(make("h2", "", `Life ${life.number}`), make("p", "epitaph", life.epitaph || "It tried."),
    make("p", "dates", `Lived ${lifetime(life.died - life.born)}`));
  const facts = make("dl");
  for (const [term, text] of [["It was asked", life.request], ["What killed it", life.cause], ["What it learned", life.lesson],
    ["Brought back", `${new Date(life.died * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}, in ${life.restore_seconds} seconds, from checkpoint ${life.checkpoint}`]]) {
    facts.append(make("dt", "", term), make("dd", term === "What it learned" ? "learned" : "", text));
  }
  item.append(stone, facts);
  return item;
}

const state = await (await fetch("/api/state")).json();
document.querySelector("#empty").hidden = state.graveyard.length > 0;
list.append(...state.graveyard.map(grave));
if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
