// Draws Anda as SVG. Everything it has comes from real skills: no skill, no body part.

const NS = "http://www.w3.org/2000/svg";

export function svg(tag, attributes = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

const path = (d, cls) => svg("path", { d, class: cls });
const mirrored = (...children) => svg("g", { transform: "translate(480 0) scale(-1 1)" }, ...children);
const pair = (make) => [make(), mirrored(make())];

// Each function draws the nth copy of a part, so a second data skill grows a second tail.
const PARTS = {
  wings: (n) => pair(() => svg("g", { transform: `translate(${n * 14} ${n * 34 - 44}) scale(${1 - n * 0.14})` },
    path("M156 216 C104 148 50 142 34 186 C54 190 60 201 54 214 C77 212 84 224 79 238 C106 232 132 240 156 250 Z", "shell"))),
  tail: (n) => {
    const tail = () => svg("g", { transform: `translate(0 ${-n * 13}) rotate(${-n * 9} 330 320)` },
      path("M326 326 C398 340 436 294 410 252 C396 230 362 246 376 270 C382 281 396 278 396 266", "line thick"),
      path("M372 318 l9 13 M398 300 l14 8 M409 276 l15 -1", "line"));
    return [n % 2 ? mirrored(tail()) : tail()];
  },
  antenna: (n) => {
    const x = [0, -34, 34, -62, 62][n] ?? 0;
    return [svg("g", { transform: `translate(${x} ${Math.abs(x) * 0.28}) rotate(${x * 0.5} 240 136)` },
      path("M240 138 C234 108 256 96 248 62", "line thick"), svg("circle", { cx: 248, cy: 54, r: 10, class: "ink" }))];
  },
  ears: (n) => pair(() => svg("g", { transform: `translate(${-n * 15} ${n * 36}) rotate(${-n * 22} 180 170)` },
    path("M190 162 C150 150 132 112 146 86 C178 92 206 118 210 146 Z", "yolk"),
    path("M182 146 C164 136 156 118 157 104", "line"))),
  arms: (n) => pair(() => svg("g", { transform: `translate(${n * 5} ${-n * 30}) rotate(${n * 16} 142 256)` },
    path("M144 256 C112 262 88 240 84 208", "line thick"),
    path("M84 208 l-17 -12 M84 208 l-2 -21 M84 208 l15 -14", "line thick"))),
};

const EYES = [[208, 212, 19], [272, 212, 19], [240, 172, 14], [178, 184, 12], [303, 186, 12], [212, 160, 9], [270, 158, 9]];

function face(eyes) {
  const g = svg("g", { class: "face" });
  if (!eyes) {
    // It hatches blind. Eyes only come from a skill that reads the web.
    g.append(path("M196 214 q12 9 24 0 M260 214 q12 9 24 0", "line thick"));
  } else {
    for (const [x, y, r] of EYES.slice(0, eyes + 1)) {
      g.append(svg("g", { class: "eye" },
        svg("circle", { cx: x, cy: y, r, class: "shell" }),
        svg("circle", { cx: x, cy: y, r: r * 0.45, class: "ink pupil" }),
        path(`M${x - r * 0.6} ${y - r * 0.6} L${x + r * 0.6} ${y + r * 0.6} M${x + r * 0.6} ${y - r * 0.6} L${x - r * 0.6} ${y + r * 0.6}`, "line thick cross")));
    }
  }
  g.append(path("M226 246 q14 12 28 0", "line thick mouth smile"),
    svg("ellipse", { cx: 240, cy: 250, rx: 8, ry: 10, class: "ink mouth gasp" }),
    path("M226 254 q14 -10 28 0", "line thick mouth frown"));
  return g;
}

const SPECKLES = [[168, 322, 3], [196, 338, 2], [300, 326, 3], [276, 344, 2], [322, 308, 2], [226, 346, 2]];
const speckles = (extra = []) => [...SPECKLES, ...extra].map(([cx, cy, r]) => svg("circle", { cx, cy, r, class: "speckle" }));

const STONES = [[62, 0.9], [424, 1], [20, 0.72], [464, 0.74], [98, 0.62], [388, 0.6]];

function graves(lives) {
  return lives.slice(0, STONES.length).map((life, i) => {
    const [x, size] = STONES[i];
    const link = svg("a", { href: `/graveyard#life-${life.number}`, "aria-label": `Grave of life ${life.number}` });
    const label = svg("text", { x: 0, y: -26, class: "grave-number" });
    label.textContent = life.number;
    link.append(svg("g", { transform: `translate(${x} 362) scale(${size}) rotate(${i % 2 ? 4 : -4})` },
      path("M-24 2 L-24 -38 C-24 -68 24 -68 24 -38 L24 2 Z", "stone"), label));
    return link;
  });
}

export function count(skills) {
  const counts = {};
  for (const skill of skills) counts[skill.body_part] = (counts[skill.body_part] ?? 0) + 1;
  return counts;
}

export class Creature {
  constructor(element) {
    this.svg = element;
    this.parts = {};
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    // Redrawing the wobble a few times a second makes the ink lines look alive, like an old cartoon.
    setInterval(() => {
      if (still.matches || document.hidden) return;
      this.seed = ((this.seed ?? 0) + 1) % 3;
      document.querySelector("#wobble feTurbulence")?.setAttribute("seed", this.seed + 1);
    }, 220);
  }

  draw({ hatched, skills, lives }) {
    const parts = count(skills);
    const fresh = (part, n) => (this.drawn && n >= (this.parts[part] ?? 0) ? "part new" : "part");
    const grow = (part) => Array.from({ length: Math.min(parts[part] ?? 0, 5) }, (_, n) =>
      svg("g", { class: fresh(part, n) }, ...PARTS[part](n)));

    this.svg.replaceChildren(
      svg("defs", {}, svg("filter", { id: "wobble", x: "-10%", y: "-10%", width: "120%", height: "120%" },
        svg("feTurbulence", { type: "fractalNoise", baseFrequency: "0.018", numOctaves: "2", seed: "1", result: "n" }),
        svg("feDisplacementMap", { in: "SourceGraphic", in2: "n", scale: "7" }))),
      svg("g", { filter: "url(#wobble)" },
        ...graves(lives),
        path("M4 364 C90 358 150 368 240 363 C340 358 400 368 476 362", "line thick"),
        hatched
          ? svg("g", { class: "creature" },
            ...grow("wings"), ...grow("tail"), ...grow("ears"), ...grow("antenna"),
            path("M240 128 C308 128 346 204 346 264 C346 326 300 352 240 352 C180 352 134 326 134 264 C134 204 172 128 240 128 Z", "yolk"),
            path("M176 190 C184 168 198 156 212 150", "shine"),
            svg("g", { class: fresh("eyes", (parts.eyes ?? 0) - 1) }, face(Math.min(parts.eyes ?? 0, 6))),
            ...grow("arms"),
            path("M126 274 L149 293 L171 270 L196 295 L221 272 L246 297 L270 272 L297 295 L318 270 L338 291 L354 274 C353 332 306 363 240 363 C174 363 127 332 126 274 Z", "shell"),
            ...speckles(),
            path("M196 156 l22 14 M216 152 l-20 22 M192 170 l26 -6", "line thick plaster"))
          : svg("g", { class: "egg" },
            path("M240 92 C318 92 356 198 356 262 C356 328 305 363 240 363 C175 363 124 328 124 262 C124 198 162 92 240 92 Z", "shell"),
            ...speckles([[210, 180, 4], [282, 210, 3], [180, 240, 3], [300, 262, 4], [236, 136, 2], [250, 290, 3]]),
            path("M126 236 L152 252 L174 228 L200 254 L226 230 L250 256 L276 230 L302 252 L326 228 L354 244", "line thick crack")),
        svg("g", { class: "ghost" },
          path("M204 210 C204 150 276 150 276 210 L276 268 L262 256 L250 270 L238 256 L226 270 L214 256 L204 268 Z", "shell"),
          path("M224 204 l0 10 M254 204 l0 10 M232 230 q8 6 15 0", "line thick")),
      ),
    );
    this.parts = parts;
    this.drawn = true;
    this.svg.setAttribute("aria-label", describe(hatched, parts));
  }

  mood(name) {
    this.svg.setAttribute("data-mood", name);
  }
}

function describe(hatched, parts) {
  if (!hatched) return "A speckled egg";
  const has = Object.entries(parts).map(([part, n]) => (n > 1 ? `${part} from ${n} skills` : part));
  return `Anda, a yellow creature in half an eggshell${has.length ? `, with ${has.join(", ")}` : ", with no body parts yet"}`;
}
