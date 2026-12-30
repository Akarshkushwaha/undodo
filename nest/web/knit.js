// Knitting: turns every skill and lesson into its own pattern of stitches. The same patch is
// sewn onto the dodo and shown beside the words it came from.

export const YARN = {
  cherry: "#d5122f", cream: "#fff0d2", pine: "#0b7d4d", mustard: "#ffb61e",
  pink: "#ff86b6", sky: "#79d9ea", plum: "#5b1a5e",
};

// One little picture for each kind of skill.
const MOTIFS = {
  glasses: [".......", "##...##", "#.###.#", "##...##", "......."],
  arms: ["#.#.#..", "#.#.#.#", "#######", ".#####.", "..###.."],
  antenna: ["#..#..#", "..###..", "#######", "..###..", "#..#..#"],
  ears: ["..#####", "..#...#", "..#...#", "###.###", "###.###"],
  tail: ["......#", "....#.#", "..#.#.#", "#.#.#.#", "#######"],
  wings: ["#.....#", "##...##", "###.###", ".#####.", "...#..."],
};
const PAIRS = [["pine", "mustard"], ["cream", "cherry"], ["pink", "plum"], ["sky", "cherry"],
  ["mustard", "pine"], ["plum", "sky"], ["cherry", "cream"], ["pine", "pink"]];

const letters = (rows) => rows.map((row) => [...row].map((c) => c === "#"));

/** Turn a lesson's own text into a pattern. Same words, same stitches; mirrored, like Fair Isle knitting. */
function textPattern(text) {
  const half = Array.from({ length: 5 }, () => Array(8).fill(false));
  [...text].forEach((letter, i) => {
    const row = half[i % 5], column = (letter.codePointAt(0) * 7 + i) % 8;
    row[column] = !row[column];
  });
  return half.map((row) => [...row, ...row.toReversed()]);
}

function hash(text) {
  let value = 7;
  for (const letter of text) value = (value * 31 + letter.codePointAt(0)) >>> 0;
  return value;
}

/** A band is a five-row pattern and its two yarns. */
export const lessonBand = (text) => ({ pattern: textPattern(text), yarns: PAIRS[hash(text) % PAIRS.length] });
export const skillBand = (skill) => ({
  pattern: letters(MOTIFS[skill.body_part].map((row) => `${row}.`)), yarns: PAIRS[hash(skill.name) % PAIRS.length],
});

/** Everything it has learned, oldest first: the skills of each life, then the lesson that life left behind. */
export function bands({ skills, lives }) {
  const learned = [];
  const last = Math.max(1, ...lives.map((life) => life.number + 1));
  for (let life = 1; life <= last; life++) {
    learned.push(...skills.filter((skill) => (skill.created_in_life ?? last) === life).map(skillBand));
    const end = lives.find((dead) => dead.number === life);
    if (end?.lesson) learned.push(lessonBand(end.lesson));
  }
  return learned;
}

// ---- Drawing stitches ----------------------------------------------------

const tiles = new Map();

/** One knitted "v", drawn once for each colour and size and then stamped. */
function tile(colour, size) {
  const key = colour + size;
  if (!tiles.has(key)) {
    const canvas = new OffscreenCanvas(size, size), c = canvas.getContext("2d");
    c.fillStyle = colour;
    c.fillRect(0, 0, size, size);
    c.fillStyle = "rgb(30 0 25 / .5)";
    c.fillRect(0, 0, size, size);
    for (const side of [-1, 1]) {
      c.save();
      c.translate(size / 2 + side * size * 0.235, size * 0.5);
      c.rotate(side * 0.42);
      c.fillStyle = colour;
      c.beginPath();
      c.ellipse(0, 0, size * 0.225, size * 0.6, 0, 0, 7);
      c.fill();
      c.fillStyle = "rgb(255 255 255 / .2)";
      c.beginPath();
      c.ellipse(-size * 0.05, -size * 0.06, size * 0.08, size * 0.38, 0, 0, 7);
      c.fill();
      c.restore();
    }
    tiles.set(key, canvas);
  }
  return tiles.get(key);
}

/** Draw rows of colours as stitches. */
function drawStitches(canvas, grid, size) {
  Object.assign(canvas, { width: grid[0].length * size, height: grid.length * size });
  const c = canvas.getContext("2d");
  grid.forEach((row, y) => row.forEach((colour, x) => c.drawImage(tile(colour, size), x * size, y * size)));
  return canvas;
}

/** A band as rows of yarn, with a plain row on top. */
const yarnRows = ({ pattern, yarns: [back, front] }, columns) => [Array(columns).fill(YARN[front]),
  ...pattern.map((row) => Array.from({ length: columns }, (_, x) => YARN[row[x % row.length] ? front : back]))];

/** A small flat patch showing one band, for the lists. */
export function patch(band, columns = 16, size = 6) {
  const rows = yarnRows(band, columns);
  const canvas = drawStitches(document.createElement("canvas"), [...rows, rows[0]], size);
  canvas.className = "patch";
  canvas.setAttribute("aria-hidden", "true");
  return canvas;
}

const knitted = new Map();

/** The same band as a square that repeats, for sewing onto the quilt. */
export function knitTile(band) {
  const key = JSON.stringify(band);
  if (!knitted.has(key)) knitted.set(key, drawStitches(document.createElement("canvas"), yarnRows(band, 16), 22));
  return knitted.get(key);
}
