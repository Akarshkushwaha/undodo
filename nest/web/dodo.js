// Undodo: a stuffed patchwork dodo. Every shape is made here in code, and everything it wears is
// earned: no skill, no body part; no lesson, no knitted patch.
import * as T from "/vendor/three.min.js";
import { bands } from "/knit.js";
import { DYE, QUILT, fabric, puffiness, sew } from "/fabric.js";

const SIDES = [-1, 1];
const wave = Math.sin;

// ---- Materials -----------------------------------------------------------

export const gloss = (color, more = {}) => new T.MeshStandardMaterial({ color, roughness: 0.14, ...more });
const felt = (color, more = {}) => new T.MeshStandardMaterial({ color, roughness: 0.95, ...more });

export function texture(canvas, more = {}) {
  const made = new T.CanvasTexture(canvas);
  made.colorSpace = T.SRGBColorSpace;
  made.anisotropy = 8;
  return Object.assign(made, more);
}
export function painted(width, height, paint) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  paint(canvas.getContext("2d"), width, height);
  return texture(canvas);
}

/** Cloth by the metre: a fabric that repeats, "scale" times for each unit of length. */
export function clothOf(name, scale = 2.4, down = scale) {
  const map = texture(fabric(name), { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping });
  map.repeat.set(scale, down);
  return felt("#ffffff", { map, bumpMap: map, bumpScale: 0.6 });
}

// ---- Shapes --------------------------------------------------------------

export function mesh(geometry, material, { at = [0, 0, 0], size = 1, turn = [0, 0, 0] } = {}) {
  const made = new T.Mesh(geometry, material);
  made.position.set(...at);
  made.rotation.set(...turn);
  if (Array.isArray(size)) made.scale.set(...size); else made.scale.setScalar(size);
  made.castShadow = true;
  made.receiveShadow = true;
  return made;
}
const ball = new T.SphereGeometry(1, 40, 28);
export const group = (...children) => { const g = new T.Group(); if (children.length) g.add(...children); return g; };
const smooth = (points) => new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
const tube = (points, radius, material, steps = 60) => mesh(new T.TubeGeometry(smooth(points), steps, radius, 16), material);

/** A flat shape blown up like a cushion. */
export function pillow(draw, material, { thick = 0.1, puff = 0.12 } = {}) {
  const shape = new T.Shape();
  draw(shape);
  const solid = new T.ExtrudeGeometry(shape, { depth: thick, bevelSize: puff, bevelThickness: puff, bevelOffset: -puff, bevelSegments: 8, curveSegments: 24 });
  solid.translate(0, 0, -thick / 2);
  return mesh(solid, material);
}
const starShape = (size) => (s) => {
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? size * 0.52 : size, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
};

/** Wrap a quilt round an outline and stuff it, so every patch bulges and every seam pulls in. */
function quilted(outline, puff, material, grid = QUILT) {
  const curve = smooth(outline), around = 260, up = 190;
  const at = new Float32Array((around + 1) * (up + 1) * 3), uv = new Float32Array((around + 1) * (up + 1) * 2), faces = [];
  const line = curve.getSpacedPoints(up);
  for (let j = 0, k = 0; j <= up; j++) for (let i = 0; i <= around; i++, k++) {
    const angle = Math.PI + (i / around) * Math.PI * 2, { x: r, y, z: forward } = line[j];
    at.set([Math.max(0, r) * Math.sin(angle), y, Math.max(0, r) * Math.cos(angle) * 0.94 + forward], k * 3);
    uv.set([i / around, j / up], k * 2);
    if (i < around && j < up) faces.push(k, k + 1, k + around + 2, k, k + around + 2, k + around + 1);
  }
  const skin = new T.BufferGeometry();
  skin.setIndex(faces);
  skin.setAttribute("position", new T.BufferAttribute(at, 3));
  skin.setAttribute("uv", new T.BufferAttribute(uv, 2));
  const closeSeam = () => { // The first and last columns are the same place, so they must face the same way.
    skin.computeVertexNormals();
    const n = skin.attributes.normal, a = new T.Vector3(), b = new T.Vector3();
    for (let j = 0; j <= up; j++) {
      const first = j * (around + 1), last = first + around;
      a.fromBufferAttribute(n, first).add(b.fromBufferAttribute(n, last)).normalize();
      n.setXYZ(first, a.x, a.y, a.z);
      n.setXYZ(last, a.x, a.y, a.z);
    }
  };
  closeSeam();
  const n = skin.attributes.normal.array.slice();
  for (let k = 0; k < uv.length / 2; k++) {
    const u = uv[k * 2], v = uv[k * 2 + 1], ends = Math.min(1, v * 9, (1 - v) * 9);
    const out = puff * (puffiness(u, v, grid) - 0.35) * ends;
    for (const axis of [0, 1, 2]) at[k * 3 + axis] += n[k * 3 + axis] * out;
  }
  closeSeam();
  return mesh(skin, material);
}

/** A big hooked beak: a stretched ball, pinched in the middle and bent down at a darker tip. */
function beakShape(length, wide, high, hook, topOnly) {
  const shape = new T.SphereGeometry(1, 56, 44), at = shape.attributes.position;
  const colours = new Float32Array(at.count * 3), base = new T.Color("#ffb01c"), tip = new T.Color("#e8501c"), mix = new T.Color();
  for (let i = 0; i < at.count; i++) {
    const t = (at.getZ(i) + 1) / 2;
    const swell = 1 - 0.34 * wave(Math.PI * Math.min(1, t * 1.2)) + 0.36 * Math.exp(-(((t - 0.88) / 0.15) ** 2));
    let y = at.getY(i) * high * swell;
    if (topOnly && y < 0) y *= 0.35;
    at.setXYZ(i, at.getX(i) * wide * swell, y - hook * t ** 4, t * length);
    mix.lerpColors(base, tip, Math.min(1, Math.max(0, (t - 0.84) * 7))).toArray(colours, i * 3);
  }
  shape.setAttribute("color", new T.BufferAttribute(colours, 3));
  shape.computeVertexNormals();
  return shape;
}

/** A woolly bobble: thousands of short strands standing on a ball. */
function bobble(radius, colour, strands = 2600) {
  const strand = new T.ConeGeometry(0.0125, 1, 4, 3), at = strand.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const h = at.getY(i) + 0.5;
    at.setXYZ(i, at.getX(i) + h * h * 0.16, h, at.getZ(i));
  }
  const wool = new T.InstancedMesh(strand, felt("#ffffff"), strands), place = new T.Object3D(), up = new T.Vector3(0, 1, 0);
  const way = new T.Vector3(), base = new T.Color(colour), shade = new T.Color();
  for (let i = 0; i < strands; i++) {
    way.randomDirection();
    place.position.copy(way).multiplyScalar(radius * 0.45);
    place.quaternion.setFromUnitVectors(up, way);
    place.rotateY(Math.random() * 6.28);
    place.scale.set(1.5, radius * (0.5 + Math.random() * 0.12), 1.5);
    place.updateMatrix();
    wool.setMatrixAt(i, place.matrix);
    wool.setColorAt(i, shade.copy(base).multiplyScalar(0.72 + Math.random() * 0.5));
  }
  wool.castShadow = true;
  return group(mesh(ball, felt(base.clone().multiplyScalar(0.5)), { size: radius * 0.6 }), wool);
}

// ---- How it moves --------------------------------------------------------

const ease = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));
const bounce = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : 1 - Math.exp(-6 * t) * Math.cos(11 * t));

// How it holds itself in each mood. Anything not mentioned rests at REST.
const REST = { y: 0, turn: 0, nod: 0, tilt: 0, tall: 1, fat: 1, beak: 0, arm: 0, flap: 0, lids: 0.2, lookX: 0, lookY: 0, follow: 1 };
const POSES = {
  idle: (t) => ({ tall: 1 + 0.012 * wave(t * 2.1), tilt: 0.025 * wave(t * 0.9), arm: 0.08 * wave(t * 1.7) }),
  listen: (t) => ({ tilt: -0.16, tall: 1.03, lids: 0, arm: 0.3 + 0.05 * wave(t * 5) }),
  think: (t) => ({ tilt: 0.09 * wave(t * 1.4), nod: -0.05, lids: 0.34, lookX: 0.5 * wave(t * 1.4), lookY: 0.75, follow: 0.1, arm: 0.6 }),
  brave: (t) => ({ tall: 0.92 + 0.02 * wave(t * 11), fat: 1.05, lids: 0.5, arm: 0.35, flap: 0.4 }),
  shake: (t) => ({ tilt: 0.05 * wave(t * 37), y: 0.03 * Math.abs(wave(t * 31)), beak: 0.8, arm: 1.7 + 0.3 * wave(t * 30), flap: 1, lids: -0.1, follow: 0.4 }),
  happy: (t) => ({ y: 0.4 * Math.abs(wave(t * 6)), tall: 1 + 0.09 * wave(t * 12), beak: 0.7, arm: 2.3 + 0.3 * wave(t * 12), flap: 1, tilt: 0.09 * wave(t * 6), lids: 0 }),
  hurt: (t) => ({ nod: 0.12, tilt: 0.12, tall: 0.94 + 0.01 * wave(t * 3), lids: 0.52, lookY: -0.7, follow: 0.3, beak: 0.2 }),
  dead: (t) => ({ tall: 0.3 + 0.012 * wave(t * 9), fat: 1.24, tilt: 0.05, beak: 0.7, arm: 1.3, lids: 0, follow: 0 }),
  reborn: (t) => ({ y: 0.35 + 0.08 * wave(t * 6), tall: 1.08 + 0.05 * wave(t * 13), arm: 2, flap: 1, beak: 0.5, lids: -0.1, follow: 0.3 }),
  sleep: (t) => ({ tall: 0.95 + 0.03 * wave(t * 1.2), fat: 1.02, nod: 0.08, tilt: 0.07, lids: 1, follow: 0 }),
};
POSES.hatching = POSES.shake;

// Where extra eyes get sewn on, once the first skill that reads the web has opened the big pair.
const SPARE_EYES = [[0.02, 3.02, 0.98, 0.2], [-0.98, 1.62, 0.92, 0.17], [1.02, 1.35, 0.95, 0.16]];

export class Dodo extends T.Group {
  constructor(sharp) {
    super();
    this.pose = { ...REST };
    this.moodName = "idle";
    this.since = this.now = this.talkUntil = this.squish = this.squishSpeed = 0;
    this.blinkAt = 2;
    this.curious = false; // Wide eyes while something moves in front of it.
    this.have = {};
    this.eyes = [];
    this.target = new T.Vector3(0, 2, 8); // The point it is looking at.
    this.colours = [];
    this.warmth = 1; // 1 is alive, 0 is stone cold.
    this.makeBody(sharp);
    this.makeFace();
    this.makeGhost();
    this.egg = group(); // Filled in only if it hasn't hatched yet.
    this.add(this.body, this.egg, this.ghost);
    this.keepColours(this.body);
  }

  // ---- Building ----------------------------------------------------------

  makeBody(sharp) {
    const size = sharp ? 3072 : 2048;
    this.cloth = Object.assign(document.createElement("canvas"), { width: size, height: size / 2 });
    this.bumps = Object.assign(document.createElement("canvas"), { width: size / 2, height: size / 4 });
    this.skin = new T.MeshPhysicalMaterial({ map: texture(this.cloth), bumpMap: new T.CanvasTexture(this.bumps), bumpScale: 2.6, roughness: 0.95, sheen: 0.22, sheenRoughness: 0.6, sheenColor: "#ffe9d6" });
    this.skin.bumpMap.anisotropy = 8;
    this.tummy = quilted([[0, 0.12, 0], [0.7, 0.1, 0], [1.24, 0.42, 0], [1.42, 0.98, 0], [1.33, 1.5, 0.02], [1.16, 1.92, 0.05], [1.13, 2.3, 0.08], [1.07, 2.72, 0.08], [0.74, 3.12, 0.05], [0, 3.28, 0.03]], 0.17, this.skin);
    this.body = group(this.tummy);
    this.bobble = bobble(0.52, DYE.red);
    this.bobble.position.set(0, 3.5, 0.02);
    this.body.add(this.bobble);

    const orange = Object.assign(clothOf("mustard", 3), { color: new T.Color("#ffa25c"), bumpScale: 2 });
    for (const side of SIDES) {
      const foot = group(...[-0.5, 0, 0.5].map((turn) => mesh(ball, orange, { at: [wave(turn) * 0.3, 0.15, Math.cos(turn) * 0.3], size: [0.155, 0.15, 0.27], turn: [0, turn, 0] })));
      foot.position.set(side * 0.58, 0, 0.92);
      foot.rotation.y = side * 0.22;
      this.body.add(foot);
    }

    // The label sewn into its side says which life this is.
    this.label = Object.assign(document.createElement("canvas"), { width: 360, height: 220 });
    this.labelSkin = texture(this.label);
    this.tag = group(mesh(new T.PlaneGeometry(0.56, 0.34), new T.MeshStandardMaterial({ map: this.labelSkin, roughness: 0.8, side: T.DoubleSide }), { at: [0.28, 0, 0] }));
    this.tag.position.set(1.36, 0.86, 0.42);
    this.body.add(this.tag);
  }

  makeFace() {
    this.face = group();
    this.bigEyes = SIDES.map((side) => this.eye(0.43, true).translateX(side * 0.45).translateY(2.42).translateZ(1.0));
    this.face.add(...this.bigEyes);
    const horn = gloss("#ffffff", { vertexColors: true, roughness: 0.22 });
    this.upper = mesh(beakShape(1.36, 0.42, 0.44, 0.62, true), horn, { at: [0, 1.9, 0.92] });
    this.lower = mesh(beakShape(0.92, 0.33, 0.17, 0.12), horn, { at: [0, 1.76, 0.96] });
    this.face.add(this.upper, this.lower);
    for (const side of SIDES) {
      this.upper.add(mesh(ball, felt(DYE.ink), { at: [side * 0.18, 0.24, 0.42], size: [0.03, 0.02, 0.07], turn: [0, 0, side * -0.5] }));
      const blush = mesh(ball, felt("#ff8fae"), { at: [side * 0.86, 1.9, 0.94], size: [0.2, 0.15, 0.07], turn: [0, side * 0.7, 0] });
      this.face.add(blush);
    }
    this.body.add(this.face);
  }

  /** A shiny eyeball that rolls inside cloth lids. */
  eye(size, lidded) {
    const pupil = mesh(new T.SphereGeometry(size * 1.012, 40, 20, 0, Math.PI * 2, 0, 0.66).rotateX(Math.PI / 2), gloss("#0f1020", { roughness: 0.08 }));
    const roll = group(mesh(ball, gloss("#ffffff", { roughness: 0.1 }), { size }), pupil);
    const shine = new T.MeshBasicMaterial({ color: "#ffffff" });
    const shines = [mesh(ball, shine, { at: [size * -0.28, size * 0.34, size * 0.9], size: size * 0.13 }), mesh(ball, shine, { at: [size * 0.14, size * 0.12, size * 0.985], size: size * 0.05 })];
    const eye = group(roll, ...shines);
    const cross = group(...[0.78, -0.78].map((turn) => mesh(new T.CapsuleGeometry(size * 0.1, size * 0.95, 4, 12), felt(DYE.ink), { at: [0, 0, size * 0.99], turn: [0, 0, turn] })));
    cross.visible = false;
    eye.add(cross);
    if (lidded) {
      const cap = new T.SphereGeometry(size * 1.09, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.52);
      const skin = (this.lidSkin ??= Object.assign(clothOf("teal", 9, 4), { side: T.DoubleSide, bumpScale: 2 }));
      const hem = new T.TorusGeometry(size * 1.09, size * 0.045, 10, 60).rotateX(Math.PI / 2);
      const thread = felt("#fff4df");
      eye.userData.lids = [group(mesh(cap, skin), mesh(hem, thread)), group(mesh(cap, skin), mesh(hem, thread))];
      eye.add(...eye.userData.lids);
    }
    Object.assign(eye.userData, { roll, pupil, cross, shines, x: 0, y: 0 });
    this.eyes.push(eye);
    return eye;
  }

  makeEgg() {
    const grid = { around: 9, up: 4.4 }, colour = Object.assign(document.createElement("canvas"), { width: 1536, height: 768 });
    const bump = Object.assign(document.createElement("canvas"), { width: 768, height: 384 });
    sew(colour, bump, [], { grid });
    const shell = new T.MeshPhysicalMaterial({ map: texture(colour), bumpMap: new T.CanvasTexture(bump), bumpScale: 2.6, roughness: 0.95, sheen: 0.22, sheenRoughness: 0.6, sheenColor: "#ffe9d6" });
    const outline = Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * Math.PI;
      return [1.34 * wave(a) * (1 + 0.14 * Math.cos(a)), 1.62 - 1.55 * Math.cos(a), 0];
    });
    const hat = bobble(0.4, DYE.red, 1800);
    hat.position.y = 3.3;
    this.egg.add(quilted(outline, 0.17, shell, grid), hat);
  }

  makeGhost() {
    const mist = new T.MeshStandardMaterial({ color: "#ffffff", emissive: "#bcd0ff", emissiveIntensity: 0.4, transparent: true, opacity: 0, roughness: 0.7, side: T.DoubleSide });
    const outline = [[0.6, 0], [0.54, 0.34], [0.52, 0.8], [0.41, 1.12], [0.22, 1.3], [0, 1.34]].map(([r, y]) => new T.Vector2(r, y));
    const sheet = mesh(new T.LatheGeometry(new T.SplineCurve(outline).getPoints(24), 56), mist);
    const at = sheet.geometry.attributes.position;
    for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) + 0.1 * wave(Math.atan2(at.getX(i), at.getZ(i)) * 6) * Math.max(0, 1 - at.getY(i) * 2));
    const dark = new T.MeshBasicMaterial({ color: DYE.ink, transparent: true, opacity: 0 });
    const gold = new T.MeshStandardMaterial({ color: "#ffb52a", emissive: "#ff9d00", emissiveIntensity: 0.35, transparent: true, opacity: 0 });
    this.ghost = group(sheet, ...SIDES.map((x) => mesh(ball, dark, { at: [x * 0.17, 0.92, 0.45], size: [0.055, 0.085, 0.03] })),
      mesh(new T.ConeGeometry(0.11, 0.3, 20), gold, { at: [0, 0.74, 0.58], turn: [1.75, 0, 0] }),
      mesh(new T.TorusGeometry(0.32, 0.042, 12, 44), gold, { at: [0, 1.6, 0], turn: [1.3, 0, 0] }));
    this.ghost.traverse((o) => { o.castShadow = false; });
    this.mists = [mist, dark, gold];
  }

  // Each function sews on the nth copy of a part.
  part(kind, n) {
    if (kind === "eyes") {
      const [x, y, z, size] = SPARE_EYES[n - 1] ?? SPARE_EYES[0];
      return n ? group(this.eye(size, false).translateX(x).translateY(y).translateZ(z)) : group();
    }
    if (kind === "antenna") {
      const coil = Array.from({ length: 70 }, (_, i) => [Math.cos(i * 0.6) * 0.075, i * 0.0125, wave(i * 0.6) * 0.075]);
      const topper = pillow(starShape(0.34), clothOf("dots", 2.4), { thick: 0.08, puff: 0.09 });
      topper.position.y = 1.08;
      const made = group(tube(coil, 0.024, gloss("#c4ccd8", { metalness: 0.9 }), 140), topper);
      const side = n % 2 ? -1 : 1;
      made.position.set(side * (0.62 + Math.floor(n / 2) * 0.24), 3.02 - Math.floor(n / 2) * 0.18, 0);
      made.rotation.z = -side * (0.4 + Math.floor(n / 2) * 0.35);
      made.userData.springy = true;
      return made;
    }
    if (kind === "ears") {
      const drop = (s) => { s.moveTo(-0.16, 0); s.bezierCurveTo(-0.52, -0.62, -0.42, -1.12, 0, -1.14); s.bezierCurveTo(0.42, -1.12, 0.52, -0.62, 0.16, 0); s.closePath(); };
      return group(...SIDES.map((side) => {
        const ear = group(pillow(drop, clothOf(n % 2 ? "stripes" : "pinkPane", 1.6), { puff: 0.13 }));
        ear.position.set(side * (1.02 + n * 0.1), 2.82 - n * 0.5, -0.1);
        ear.rotation.set(0, side * 0.35, side * (0.5 + n * 0.2));
        ear.userData = { side, limb: "ear", rest: side * (0.5 + n * 0.2) };
        return ear;
      }));
    }
    if (kind === "arms") {
      const sleeve = clothOf(n % 2 ? "candy" : "stripes", 4, 3);
      sleeve.map.rotation = Math.PI / 2;
      return group(...SIDES.map((side) => {
        const arm = group(mesh(new T.CapsuleGeometry(0.21, 0.62, 10, 24), sleeve, { at: [0, -0.42, 0] }),
          mesh(ball, clothOf("red", 3), { at: [0, -0.96, 0], size: [0.29, 0.32, 0.23] }),
          mesh(ball, clothOf("red", 3), { at: [side * -0.24, -0.84, 0.08], size: [0.12, 0.17, 0.12] }));
        arm.position.set(side * (1.2 + n * 0.06), 1.62 - n * 0.42, 0.3);
        arm.userData = { side, limb: "arm" };
        return arm;
      }));
    }
    if (kind === "wings") {
      const plume = (s) => { s.moveTo(0, -0.3); s.bezierCurveTo(0.5, -0.62, 1.15, -0.5, 1.12, -0.18); s.bezierCurveTo(1.5, -0.1, 1.5, 0.28, 1.2, 0.34); s.bezierCurveTo(1.4, 0.66, 1.0, 0.98, 0.62, 0.72); s.bezierCurveTo(0.3, 0.6, 0.05, 0.4, 0, 0.3); s.closePath(); };
      return group(...SIDES.map((side) => {
        const wing = group(pillow(plume, clothOf(n % 2 ? "mustard" : "skyDaisy", 1.3), { puff: 0.15 }));
        wing.position.set(side * 1.12, 1.75 - n * 0.55, -0.55);
        wing.scale.set(side, 1, 1).multiplyScalar(1 - n * 0.15);
        wing.userData = { side, limb: "wing" };
        return wing;
      }));
    }
    const curl = tube([[0, 0.7, -1.1], [1.0, 0.45, -1.35], [1.75, 0.55, -1.1], [2.05, 1.2, -0.85], [1.86, 1.85, -0.7], [2.1, 2.3, -0.6], [2.5, 2.16, -0.55], [2.46, 1.78, -0.5], [2.2, 1.86, -0.48]], 0.17, clothOf("candy", 9, 2), 110);
    curl.material.side = T.DoubleSide;
    curl.scale.set(n % 2 ? -1 : 1, 1 - n * 0.14, 1);
    return group(curl);
  }

  // ---- Changing ----------------------------------------------------------

  /** Remember every colour, so death can drain it. The quilt keeps its colour: memory outlives the body. */
  keepColours(part) {
    part.traverse(({ material }) => {
      if (material && material !== this.skin && !this.colours.some(([known]) => known === material)) this.colours.push([material, material.color.clone()]);
    });
  }

  /** Give it exactly the parts and patches that its real skills and deaths have earned. */
  draw({ hatched, skills, lives, life }) {
    const first = this.learned === undefined;
    this.hatched = hatched;
    this.egg.visible = !hatched;
    if (!hatched && !this.egg.children.length) this.makeEgg();
    this.body.visible = hatched;
    for (const kind of ["eyes", "antenna", "ears", "arms", "wings", "tail"]) {
      const list = (this.have[kind] ??= []);
      const want = Math.min(skills.filter((skill) => skill.body_part === kind).length, 4);
      while (list.length > want) {
        const gone = list.pop();
        gone.removeFromParent();
        this.eyes = this.eyes.filter((eye) => eye.parent !== gone);
      }
      while (list.length < want) {
        const made = this.part(kind, list.length);
        made.userData.born = first ? -9 : this.now;
        this.body.add(made);
        list.push(made);
        this.keepColours(made);
      }
    }
    const learned = bands({ skills, lives }), key = JSON.stringify(learned);
    if (key !== this.learned) {
      this.learned = key;
      this.toSew = learned;
      if (first) this.sewNow();
    }
    this.paintLabel(life);
  }

  /** New patches go on once it is alive again to wear them. */
  sewNow() {
    sew(this.cloth, this.bumps, this.toSew, { cut: this.cut });
    this.worn = this.toSew;
    this.skin.map.needsUpdate = this.skin.bumpMap.needsUpdate = true;
    this.toSew = null;
    this.poke(5);
  }

  /** Cut it from other cotton. Only looks: its patches and parts stay as earned. */
  wear(cut) {
    this.cut = cut;
    this.lidSkin.map = this.lidSkin.bumpMap = clothOf(cut, 9, 4).map;
    this.toSew ??= this.worn;
    if (this.toSew) this.sewNow();
  }

  paintLabel(life) {
    const c = this.label.getContext("2d");
    c.fillStyle = DYE.red;
    c.fillRect(0, 0, 360, 220);
    c.strokeStyle = "#fff4df";
    c.lineWidth = 6;
    c.setLineDash([16, 11]);
    c.strokeRect(16, 16, 328, 188);
    c.setLineDash([]);
    c.fillStyle = "#fff4df";
    c.textAlign = "center";
    c.font = "50px Caprasimo, serif";
    c.fillText("LIFE", 180, 80);
    c.font = "104px Caprasimo, serif";
    c.fillText(life, 180, 178);
    this.labelSkin.needsUpdate = true;
  }

  mood(name) {
    if (name === this.moodName) return;
    this.moodName = name;
    this.since = this.now;
    this.poke(name === "dead" ? -7 : 3);
  }

  /** Squash it like a cushion; it springs back by itself. */
  poke(hard = 6) {
    this.squishSpeed -= hard;
  }

  talk(seconds) {
    this.talkUntil = this.now + seconds;
  }

  update(dt, t) {
    this.now = t;
    const pose = this.pose, mood = this.moodName, dead = mood === "dead", age = t - this.since;
    const goal = { ...REST, ...(POSES[mood] ?? POSES.idle)(t) };
    if (this.curious) goal.lids -= 0.14 * goal.follow;
    if (t < this.talkUntil) goal.beak = 0.35 + 0.35 * wave(t * 19) * wave(t * 7.3);
    for (const key in pose) pose[key] = ease(pose[key], goal[key], dead ? 9 : 12, dt);

    this.squishSpeed += (-this.squish * 260 - this.squishSpeed * 9) * dt;
    this.squish = Math.max(-0.4, Math.min(0.4, this.squish + this.squishSpeed * dt));
    const tall = Math.max(0.2, pose.tall * (1 + this.squish * 0.55)), fat = pose.fat * (1 - this.squish * 0.3);
    const seen = pose.follow, side = Math.max(-1, Math.min(1, this.target.x / 5)), above = Math.max(-1, Math.min(1, (this.target.y - 2) / 3));
    for (const thing of [this.body, this.egg]) {
      thing.scale.set(fat, tall, fat);
      thing.position.y = pose.y;
      thing.rotation.set(pose.nod - above * 0.1 * seen, pose.turn + side * 0.42 * seen, pose.tilt - side * 0.05 * seen);
    }
    if (!this.hatched && mood !== "hatching") this.egg.rotation.z += wave(t * 0.7) > 0.93 ? 0.05 * wave(t * 30) : 0;

    this.warmth = ease(this.warmth, dead ? 0 : 1, dead ? 5 : 3, dt);
    if (Math.abs(this.warmth - (this.painted ?? 1)) > 0.004) {
      const grey = new T.Color("#8a93a8");
      for (const [material, colour] of this.colours) material.color.copy(grey).lerp(colour, 0.3 + 0.7 * this.warmth);
      this.painted = this.warmth;
    }

    this.upper.rotation.x = -Math.max(0, pose.beak) * 0.2;
    this.lower.rotation.x = 0.1 + Math.max(0, pose.beak) * 0.55;
    this.watch(dt, t, pose, dead);

    for (const list of Object.values(this.have)) for (const made of list) {
      made.scale.setScalar(Math.max(0.001, bounce((t - made.userData.born) / 1.1)));
      if (made.userData.springy) made.rotation.x = 0.12 * wave(t * 5) + this.squish * 1.6;
      for (const { userData, rotation } of made.children) {
        if (userData.limb === "arm") rotation.set(-0.3, 0, userData.side * (0.5 + pose.arm));
        if (userData.limb === "wing") rotation.y = userData.side * (0.35 - pose.flap * 0.75 * wave(t * 24));
        if (userData.limb === "ear") rotation.z = userData.rest + userData.side * (0.05 * wave(t * 1.8) - this.squish * 1.8 + pose.y * 0.9);
      }
    }
    this.bobble.rotation.z = -pose.tilt * 1.5 + this.squish * 0.8;
    this.tag.rotation.set(0, -0.35 + 0.12 * wave(t * 2.3), 0.06 * wave(t * 1.9) + this.squish);
    if (this.toSew && !dead && mood !== "reborn") this.sewNow();

    const fade = dead ? Math.min(1, Math.max(0, age - 0.5)) : 0;
    this.mists.forEach((mist, i) => { mist.opacity = ease(mist.opacity, fade * [0.9, 0.9, 1][i], 7, dt); });
    this.ghost.visible = this.mists[0].opacity > 0.02;
    this.ghost.position.set(0.2 * wave(t * 1.6), 0.9 + Math.min(1, Math.max(0, age - 0.4) * 0.7) * 1.1 + 0.08 * wave(t * 2.4), 0.5);
    this.ghost.rotation.z = 0.1 * wave(t * 1.9);
  }

  /** Roll both eyeballs towards the target, each from where it sits, so it goes cross-eyed up close. */
  watch(dt, t, pose, dead) {
    const blind = !this.have.eyes?.length;
    if (t > this.blinkAt) this.blinkAt = t + (Math.random() < 0.2 ? 0.25 : 1.6 + Math.random() * 3.4);
    const blink = this.blinkAt - t < 0.13 ? 1 : 0, from = new T.Vector3();
    for (const eye of this.eyes) {
      const { roll, pupil, cross, lids, shines } = eye.userData, spot = this.body.worldToLocal(from.copy(this.target)).sub(eye.position);
      const x = Math.atan2(spot.x, Math.max(0.35, spot.z)) * pose.follow + pose.lookX, y = Math.atan2(spot.y, Math.hypot(spot.x, Math.max(0.35, spot.z))) * pose.follow + pose.lookY;
      eye.userData.x = ease(eye.userData.x, Math.max(-0.72, Math.min(0.72, x)), 14, dt);
      eye.userData.y = ease(eye.userData.y, Math.max(-0.62, Math.min(0.62, y)), 14, dt);
      roll.rotation.set(-eye.userData.y, eye.userData.x, 0);
      pupil.visible = !dead;
      cross.visible = dead && !(blind && lids);
      if (!lids) { eye.scale.y = blink && !dead ? 0.1 : 1; continue; }
      const shut = blind || blink ? 1 : Math.max(-0.1, pose.lids - eye.userData.y * 0.25);
      eye.userData.shut = ease(eye.userData.shut ?? 1, dead && !blind ? 0 : shut, 26, dt);
      lids[0].rotation.x = -1.12 + eye.userData.shut * 2.3;
      lids[1].rotation.x = Math.PI + 1.0 - Math.max(0, eye.userData.shut) * 0.62;
      for (const spot of shines) spot.visible = eye.userData.shut < 0.45;
    }
  }
}
