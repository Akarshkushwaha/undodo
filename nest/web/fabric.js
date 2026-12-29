// Cloth: draws the cotton patches, and sews them into one big quilt picture that wraps the dodo.
import { knitTile } from "/knit.js";

export const DYE = {
  teal: "#2fb3a8", mint: "#8fdccf", navy: "#23306e", sky: "#8db4f0", red: "#e2332d",
  mustard: "#f2a51f", pink: "#f7a6bd", cream: "#fff4df", ink: "#1b2145",
};

function cloth(size, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d");
  paint(c, size);
  // Fine threads over and under, so it looks woven and not printed.
  for (let i = 0; i < size; i += 4) {
    c.fillStyle = i % 8 ? "rgb(255 255 255 / .09)" : "rgb(20 20 60 / .07)";
    c.fillRect(i, 0, 2, size);
    c.fillRect(0, i, size, 2);
  }
  return canvas;
}
const fill = (c, colour, size) => { c.fillStyle = colour; c.fillRect(0, 0, size, size); };
const dot = (c, colour, x, y, r) => { c.fillStyle = colour; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };

const plain = (colour) => () => cloth(64, (c, s) => fill(c, colour, s));
const dots = (back, front, r) => () => cloth(128, (c, s) => {
  fill(c, back, s);
  for (const [x, y] of [[32, 32], [96, 96]]) dot(c, front, x, y, r);
});
const gingham = (colour) => () => cloth(96, (c, s) => {
  fill(c, "#fff8ec", s);
  c.fillStyle = colour;
  c.globalAlpha = 0.5;
  c.fillRect(0, 0, 48, s);
  c.fillRect(0, 0, s, 48);
  c.globalAlpha = 1;
});
const stripes = (a, b, wide = 32) => () => cloth(wide * 2, (c, s) => { fill(c, a, s); c.fillStyle = b; c.fillRect(0, 0, wide, s); });
const windowpane = (back, line) => () => cloth(96, (c, s) => {
  fill(c, back, s);
  c.fillStyle = line;
  c.fillRect(0, 0, 9, s);
  c.fillRect(0, 0, s, 9);
});
const daisies = (back) => () => cloth(160, (c, s) => {
  fill(c, back, s);
  for (const [x, y] of [[40, 40], [120, 120]]) {
    for (let i = 0; i < 5; i++) dot(c, "#fffdf6", x + Math.cos(i * 1.257) * 15, y + Math.sin(i * 1.257) * 15, 11);
    dot(c, DYE.mustard, x, y, 9);
  }
});

const MAKE = {
  teal: plain(DYE.teal), mint: plain(DYE.mint), sky: plain(DYE.sky), red: plain(DYE.red), mustard: plain(DYE.mustard),
  daisy: daisies(DYE.teal), skyDaisy: daisies("#7ea6ea"), dots: dots(DYE.mustard, "#fff8e6", 13), redDots: dots("#fff4df", DYE.red, 12),
  tealDots: dots("#259b91", "#c9f4ec", 9), gingham: gingham(DYE.red), tealGingham: gingham("#1f958b"),
  pink: plain(DYE.pink), redDaisy: daisies(DYE.red), sunGingham: gingham("#e08a00"), pinkGingham: gingham("#ee6f98"),
  stripes: stripes("#fff4df", DYE.navy, 18), candy: stripes("#fff6e6", DYE.red, 30), pane: windowpane(DYE.navy, "#dfe7ff"), pinkPane: windowpane(DYE.pink, "#fff4df"),
};
const made = {};
export const fabric = (name) => (made[name] ??= MAKE[name]());

// The cottons it can be cut from. This is only looks: what it has learned is always sewn on top.
export const CUTS = {
  teal: ["teal", "daisy", "mint", "tealDots", "stripes", "teal", "gingham", "dots", "tealGingham", "sky", "pane", "mint", "redDots", "teal", "skyDaisy", "pinkPane"],
  red: ["red", "gingham", "redDots", "candy", "red", "pinkPane", "stripes", "redDaisy", "gingham", "dots", "red", "pink", "redDots", "pane", "redDaisy", "candy"],
  mustard: ["mustard", "dots", "stripes", "sunGingham", "mustard", "redDots", "pane", "sunGingham", "tealDots", "dots", "mustard", "gingham", "stripes", "skyDaisy", "sunGingham", "mint"],
  pink: ["pink", "pinkPane", "skyDaisy", "pinkGingham", "pink", "redDots", "sky", "pinkPane", "gingham", "pinkGingham", "stripes", "pink", "mint", "skyDaisy", "pinkGingham", "dots"],
};

// ---- The quilt -----------------------------------------------------------
// Patches are diamonds. "around" of them fit round the body and "up" from bottom to top.

export const QUILT = { around: 10, up: 5.4 };

/** Every diamond, with its middle in quilt coordinates, those on the tummy first. */
export function cells({ around, up }) {
  const found = [];
  for (let p = 0; p < around * 2; p++) for (let q = -1; q < up * 2; q++) {
    if ((p - q) % 2) continue;
    const u = (p + 1) / (around * 2), v = q / (up * 2);
    found.push({ p, q, u, v, far: Math.hypot((u - 0.5) * 2.1, v - 0.33) });
  }
  return found.sort((a, b) => a.far - b.far);
}

/** Sew the picture that wraps the body: colours on one canvas, bumps on the other. */
export function sew(colour, bump, learned, { grid = QUILT, cut = "teal" } = {}) {
  const c = colour.getContext("2d"), b = bump.getContext("2d"), { width: W, height: H } = colour;
  const across = W / grid.around / 2, tall = H / grid.up / 2, scale = W / 3072;
  b.fillStyle = "#777";
  b.fillRect(0, 0, bump.width, bump.height);
  b.setTransform(bump.width / W, 0, 0, bump.height / H, 0, 0);
  const newest = learned.slice(-14).toReversed(), cottons = CUTS[cut];
  cells(grid).forEach(({ p, q, u, v }, i) => {
    const band = newest[i];
    const name = cottons[(p * 7 + (q + 8) * 5 + (p * q) % 3 + 32) % cottons.length];
    const tile = band ? knitTile(band) : fabric(name);
    for (const wrap of [-W, 0, W]) {
      const x = u * W + wrap, y = H - v * H;
      if (x < -across || x > W + across) continue;
      for (const [on, isBump] of [[c, false], [b, true]]) {
        on.save();
        on.translate(x, y);
        on.beginPath();
        on.moveTo(0, -tall); on.lineTo(across, 0); on.lineTo(0, tall); on.lineTo(-across, 0); on.closePath();
        on.clip();
        const pattern = on.createPattern(tile, "repeat");
        const size = scale * (band ? 0.66 : 1.15);
        pattern.setTransform(new DOMMatrix().rotate(band ? 0 : 45 * (i % 2 ? 1 : -1)).scale(size));
        if (isBump) on.globalAlpha = band ? 0.55 : 0.18;
        on.fillStyle = pattern;
        on.fillRect(-across, -tall, across * 2, tall * 2);
        on.globalAlpha = 1;
        // Shade into the seam, then two rows of thread.
        on.lineJoin = "round";
        for (const wide of isBump ? [44, 26, 12] : [120, 84, 54, 30, 14]) {
          on.strokeStyle = isBump ? "rgb(0 0 0 / .3)" : "rgb(22 16 66 / .14)";
          on.lineWidth = wide * scale;
          on.stroke();
        }
        const shrink = 1 - (38 * scale) / Math.min(across, tall);
        on.beginPath();
        on.moveTo(0, -tall * shrink); on.lineTo(across * shrink, 0); on.lineTo(0, tall * shrink); on.lineTo(-across * shrink, 0); on.closePath();
        on.setLineDash([17 * scale, 12 * scale]);
        on.lineCap = "round";
        if (!isBump) {
          on.strokeStyle = "rgb(22 16 66 / .38)";
          on.lineWidth = 8 * scale;
          on.translate(1.5 * scale, 3 * scale);
          on.stroke();
          on.translate(-1.5 * scale, -3 * scale);
        }
        on.strokeStyle = isBump ? "#fff" : "#fffaf0";
        on.lineWidth = 5.5 * scale;
        on.stroke();
        on.restore();
      }
    }
  });
  b.setTransform(1, 0, 0, 1, 0, 0);
}

/** How far a point of the quilt puffs out: high in the middle of a patch, zero along a seam. */
export function puffiness(u, v, { around, up }) {
  const a = u * around + v * up + around, b = u * around - v * up + around;
  const inA = Math.sin(Math.PI * (a - Math.floor(a))), inB = Math.sin(Math.PI * (b - Math.floor(b)));
  return Math.pow(Math.max(0, inA * inB), 0.42);
}

/** The name at the top: each letter cut from different cloth. */
export function nameplate(canvas, height = 200) {
  const c = canvas.getContext("2d"), word = "undodo", font = `${height * 0.98}px Caprasimo, serif`;
  c.font = font;
  const gap = height * 0.02, widths = [...word].map((letter) => c.measureText(letter).width);
  canvas.width = widths.reduce((sum, w) => sum + w + gap, height * 0.16);
  canvas.height = height;
  c.font = font;
  c.lineJoin = "round";
  let x = height * 0.08;
  [...word].forEach((letter, i) => {
    const y = height * 0.82 + (i % 2 ? height * 0.02 : 0);
    const pattern = c.createPattern(fabric(["red", "stripes", "dots", "tealGingham", "gingham", "daisy"][i]), "repeat");
    pattern.setTransform(new DOMMatrix().rotate(i % 2 ? 12 : -12).scale(height / 330));
    c.fillStyle = pattern;
    c.strokeStyle = DYE.ink;
    c.lineWidth = height * 0.06;
    c.strokeText(letter, x, y);
    c.fillText(letter, x, y);
    x += widths[i] + gap;
  });
}
