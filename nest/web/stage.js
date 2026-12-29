// The stage around the dodo: light, shadow, flying stuffing, graves, the undo arrow and your mouse.
import * as T from "/vendor/three.min.js";
import { Dodo, clothOf, group, mesh, painted, pillow } from "/dodo.js";
import { DYE } from "/fabric.js";

const wave = Math.sin;
const LOOK_FAR = 3.4; // The dodo looks at your mouse as if it floats this far in front of it.
const SNIPS = [DYE.red, DYE.mustard, DYE.teal, DYE.pink, DYE.navy, DYE.sky];

/** A crowd of little things that burst out, fall and settle. */
class Bits {
  constructor(count, shape, material, colours) {
    this.mesh = new T.InstancedMesh(shape, material, count);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.place = new T.Object3D();
    this.list = Array.from({ length: count }, (_, i) => {
      this.mesh.setColorAt(i, new T.Color(colours[i % colours.length]));
      return { p: new T.Vector3(), v: new T.Vector3(), spin: new T.Vector3(), turn: new T.Vector3(), size: 0, full: 0.6 + Math.random() * 0.8, life: 0 };
    });
    this.mesh.visible = false;
  }

  burst(from, speed, life) {
    this.mesh.visible = true;
    for (const bit of this.list) {
      bit.p.copy(from).add(new T.Vector3().randomDirection().multiplyScalar(0.7));
      bit.v.randomDirection().multiplyScalar(speed * (0.4 + Math.random() * 0.6));
      bit.v.y = Math.abs(bit.v.y) + speed * 0.45;
      bit.spin.randomDirection().multiplyScalar(7);
      bit.life = life * (0.7 + Math.random() * 0.5);
      bit.size = bit.full;
    }
  }

  /** "home" pulls everything back to where it came from. */
  update(dt, drag, home) {
    if (!this.mesh.visible) return;
    let left = 0;
    this.list.forEach((bit, i) => {
      if (home) {
        const pull = new T.Vector3(...home).sub(bit.p), away = pull.length();
        bit.v.lerp(pull.multiplyScalar(5), 1 - Math.exp(-7 * dt));
        if (away < 0.9) bit.size *= Math.exp(-14 * dt);
      } else {
        bit.v.y -= 9 * dt;
        bit.v.multiplyScalar(Math.exp(-drag * dt));
        bit.life -= dt;
        if (bit.life < 0) bit.size *= Math.exp(-5 * dt);
      }
      bit.p.addScaledVector(bit.v, dt);
      const floor = 0.07 * bit.full;
      if (bit.p.y < floor) { bit.p.y = floor; bit.v.set(bit.v.x * 0.6, bit.v.y * -0.3, bit.v.z * 0.6); bit.spin.multiplyScalar(0.7); }
      bit.turn.addScaledVector(bit.spin, dt);
      this.place.position.copy(bit.p);
      this.place.rotation.set(bit.turn.x, bit.turn.y, bit.turn.z);
      this.place.scale.setScalar(Math.max(0.0001, bit.size));
      this.place.updateMatrix();
      this.mesh.setMatrixAt(i, this.place.matrix);
      if (bit.size > 0.02) left++;
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!left) this.mesh.visible = false;
  }
}

/** A lumpy tuft of cotton. */
function tuft() {
  const shape = new T.SphereGeometry(0.18, 28, 20), at = shape.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const lump = 1 + 0.13 * wave(x * 24 + 1) * wave(y * 22) + 0.13 * wave(z * 25 + 2) * Math.cos(x * 20 + y * 9);
    at.setXYZ(i, x * lump * 1.15, y * lump * 0.9, z * lump);
  }
  shape.computeVertexNormals();
  return shape;
}

export class Stage {
  /** The canvas can be the whole screen; the dodo stands inside "spot". Throws if there is no 3D here. */
  constructor(canvas, spot = canvas) {
    this.canvas = canvas;
    this.spot = spot;
    this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.toneMapping = T.NeutralToneMapping; // Keeps the cloth colours true.
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.sharp = Math.min(devicePixelRatio, 2);
    this.scene = new T.Scene();
    this.scene.environment = new T.PMREMGenerator(this.renderer).fromScene(new T.RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.42;
    this.camera = new T.PerspectiveCamera(25, 1, 0.1, 80);
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.time = this.turn = this.turnSpeed = 0;
    this.quietSince = -9;
    this.goal = new T.Vector3(0, 2, 8);

    const sun = new T.DirectionalLight("#fff3e2", 2.7);
    sun.position.set(-4.5, 8, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 5.5, bottom: -3 });
    Object.assign(sun.shadow, { bias: -0.0015, normalBias: 0.035, radius: 7 });
    const rim = new T.DirectionalLight("#a9c4ff", 1.6);
    rim.position.set(5, 5, -5);
    this.scene.add(sun, rim, new T.HemisphereLight("#eaf1ff", "#ffd9c4", 0.55));

    const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.ShadowMaterial({ color: "#1b2145", opacity: 0.2 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const soft = new T.Mesh(new T.PlaneGeometry(5.6, 4.6), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: painted(256, 256, (c) => {
      const dark = c.createRadialGradient(128, 128, 20, 128, 128, 126);
      dark.addColorStop(0, "rgb(27 33 69 / .5)");
      dark.addColorStop(1, "rgb(27 33 69 / 0)");
      c.fillStyle = dark;
      c.fillRect(0, 0, 256, 256);
    }) }));
    soft.rotation.x = -Math.PI / 2;
    soft.position.set(0, 0.01, 0.15);
    this.soft = soft;

    this.dodo = new Dodo(innerWidth > 700);
    this.graves = group();
    this.stuffing = new Bits(90, tuft(), new T.MeshStandardMaterial({ roughness: 1 }), ["#ffffff", "#f4f6ff", "#fffaf0"]);
    this.snips = new Bits(110, new T.PlaneGeometry(0.16, 0.16), new T.MeshStandardMaterial({ roughness: 0.9, side: T.DoubleSide }), SNIPS);
    this.makeUndo();
    // Simple stand-ins for the dodo and its beak, so finding what you clicked is quick.
    const ghostly = new T.MeshBasicMaterial({ visible: false });
    this.touchBody = mesh(new T.SphereGeometry(1, 16, 12), ghostly, { at: [0, 1.75, 0], size: [1.45, 1.95, 1.4] });
    this.touchBeak = mesh(new T.SphereGeometry(0.5, 12, 10), ghostly, { at: [0, 1.75, 1.7] });
    this.scene.add(floor, soft, this.dodo, this.graves, this.stuffing.mesh, this.snips.mesh, this.undo, this.touchBody, this.touchBeak);

    this.listen();
    this.resize();
    const watcher = new ResizeObserver(() => this.resize());
    watcher.observe(canvas);
    watcher.observe(spot);
  }

  /** The giant stuffed undo arrow that brings it back. */
  makeUndo() {
    const arc = 5.0, r = 2.15, cloth = clothOf("dots", 16, 2);
    const head = pillow((s) => { s.moveTo(-0.62, -0.15); s.lineTo(0, 0.95); s.lineTo(0.62, -0.15); s.closePath(); }, clothOf("red", 2), { thick: 0.16, puff: 0.13 });
    head.position.set(Math.cos(arc) * r, wave(arc) * r, 0);
    head.rotation.z = arc;
    this.undo = group(mesh(new T.TorusGeometry(r, 0.2, 24, 110, arc), cloth), mesh(new T.SphereGeometry(0.2, 20, 14), cloth, { at: [r, 0, 0] }), head);
    this.undo.position.set(0, 1.95, 1.5);
    this.undo.scale.setScalar(0.001);
  }

  grave(life) {
    const words = painted(256, 320, (c) => {
      c.strokeStyle = "#ffffff";
      c.lineWidth = 7;
      c.lineCap = "round";
      c.setLineDash([18, 15]);
      c.beginPath();
      c.moveTo(26, 306); c.lineTo(26, 128); c.arc(128, 128, 102, Math.PI, 0); c.lineTo(230, 306);
      c.stroke();
      c.fillStyle = DYE.ink;
      c.textAlign = "center";
      c.font = "50px Caprasimo, serif";
      c.fillText("LIFE", 128, 128);
      c.font = "130px Caprasimo, serif";
      c.fillText(life.number, 128, 246);
    });
    const stone = group(pillow((s) => { s.moveTo(-0.55, -0.12); s.lineTo(-0.55, 0.72); s.absarc(0, 0.72, 0.55, Math.PI, 0, true); s.lineTo(0.55, -0.12); s.closePath(); },
      new T.MeshStandardMaterial({ color: "#a9b3cc", roughness: 0.95 }), { thick: 0.12, puff: 0.12 }),
    mesh(new T.PlaneGeometry(0.98, 1.22), new T.MeshStandardMaterial({ map: words, transparent: true, roughness: 1 }), { at: [0, 0.6, 0.186] }));
    stone.children[1].castShadow = false;
    stone.userData = { life: life.number, born: this.drawn ? this.time + 0.5 : -9 };
    return stone;
  }

  // ---- Changing ----------------------------------------------------------

  draw(state) {
    this.dodo.draw(state);
    const shown = state.lives.toSorted((a, b) => a.number - b.number).slice(-6), key = shown.map((life) => life.number).join();
    if (key !== this.graveKey) {
      const known = new Set(this.graves.children.map((stone) => stone.userData.life));
      const stones = shown.map((life) => this.grave(life));
      for (const stone of stones) if (known.has(stone.userData.life)) stone.userData.born = -9;
      this.graves.clear();
      if (stones.length) this.graves.add(...stones);
      this.graveKey = key;
      this.arrange();
    }
    if (!this.drawn) this.start();
    this.drawn = true;
  }

  /** Graves stand on both sides, closer in on a narrow screen. */
  arrange() {
    this.graves.children.forEach((stone, i) => {
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
      stone.position.set(side * (Math.max(1.75, this.half - 0.75) - row * 0.55), 0, -1.1 - row * 1.0);
      stone.rotation.set(-0.06, side * -0.3, side * -0.07);
    });
  }

  /** Let the graphics card prepare in the background, so the page never freezes, then fade in. */
  async start() {
    await this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setAnimationLoop(() => this.frame(performance.now()));
    this.canvas.classList.add("ready");
  }

  mood(name) {
    if (name === this.name) return;
    const before = this.name;
    this.name = name;
    this.since = this.time;
    this.dodo.mood(name);
    const middle = new T.Vector3(0, 1.7, 0.6);
    if (name === "dead") this.stuffing.burst(middle, 6.5, 60);
    if (name === "hatching") this.hatched = false;
    if (before === "hatching") this.snips.burst(middle, 9, 2.2);
    if (name === "happy" && before !== "happy") this.snips.burst(new T.Vector3(0, 3.2, 0.4), 8, 1.8);
  }

  talk(seconds) {
    this.dodo.talk(seconds);
  }

  wear(cut) {
    this.dodo.wear(cut);
  }

  // ---- Your mouse or finger ----------------------------------------------

  listen() {
    const canvas = this.canvas, ray = new T.Raycaster();
    let held = null, moved = 0;
    const aim = ({ clientX, clientY }) => {
      const box = canvas.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2((clientX - box.x) / box.width * 2 - 1, 1 - (clientY - box.y) / box.height * 2), this.camera);
    };
    const hits = (thing) => ray.intersectObject(thing).length > 0;
    this.look = (e) => { // Anything with a place on the screen will do.
      aim(e);
      const { origin, direction } = ray.ray;
      // On its beak, look at the beak itself. That is what makes it go cross-eyed.
      const depth = hits(this.touchBeak) ? 2.1 : LOOK_FAR;
      this.goal.copy(origin).addScaledVector(direction, (depth - origin.z) / direction.z);
      this.quietSince = this.time;
    };
    addEventListener("pointermove", (e) => {
      this.look(e);
      if (e.target === canvas) canvas.classList.toggle("over", hits(this.touchBody));
      if (held === null) return;
      const step = e.clientX - held;
      held = e.clientX;
      moved += Math.abs(step);
      this.turn += step * 0.009;
      this.turnSpeed = step * 0.4;
    });
    canvas.addEventListener("pointerdown", (e) => {
      aim(e);
      held = e.clientX;
      moved = 0;
      if (hits(this.touchBeak)) { this.dodo.poke(9); this.dodo.talk(0.5); } else if (hits(this.touchBody)) this.dodo.poke(7);
    });
    const drop = () => { held = null; };
    addEventListener("pointerup", drop);
    addEventListener("pointercancel", drop);
    canvas.addEventListener("click", (e) => {
      aim(e);
      const stone = ray.intersectObjects(this.graves.children)[0];
      if (stone && moved < 6 && !hits(this.touchBody)) location.href = `/graveyard#life-${stone.object.parent.userData.life}`;
    });
  }

  resize() {
    const box = this.canvas.getBoundingClientRect(), spot = this.spot.getBoundingClientRect();
    if (!box.width || !spot.width) return;
    this.renderer.setPixelRatio(this.sharp);
    this.renderer.setSize(box.width, box.height, false);
    this.camera.aspect = spot.width / spot.height;
    const reach = Math.tan((this.camera.fov / 2) * (Math.PI / 180));
    // As big as the spot allows, but its tail must never be cut off by the edge of the canvas.
    const middle = spot.x + spot.width / 2 - box.x;
    const scale = Math.min(spot.height / 4.4, spot.width / 3.7, middle / 2.15, (box.width - middle) / 2.65);
    this.far = spot.height / scale / 2 / reach + 1.3;
    this.half = (this.far - 0.5) * reach * this.camera.aspect;
    this.camera.setViewOffset(spot.width, spot.height, box.x - spot.x, box.y - spot.y, box.width, box.height);
    this.camera.updateProjectionMatrix();
    this.arrange();
  }

  // ---- Every frame -------------------------------------------------------

  frame(now) {
    const dt = Math.min(0.04, (now - (this.last ?? now)) / 1000);
    this.last = now;
    if (document.hidden) return;
    this.time += dt;
    this.keepSmooth(dt);
    const t = this.time, mood = this.name, age = t - (this.since ?? 0);

    // Nobody moving the mouse? Then it looks around by itself.
    if (t - this.quietSince > 3.5) {
      if (t > (this.glanceAt ?? 0)) {
        this.glanceAt = t + 0.9 + Math.random() * 2.2;
        this.goal.set((Math.random() - 0.5) * 7, 1 + Math.random() * 2.6, LOOK_FAR + 2);
      }
    }
    this.dodo.curious = t - this.quietSince < 1.2;
    this.dodo.target.lerp(this.goal, 1 - Math.exp(-11 * dt));

    this.turnSpeed *= Math.exp(-3 * dt);
    this.turn += (this.turnSpeed - this.turn * 1.6) * dt;
    this.dodo.rotation.y = this.turn - 0.34;
    this.dodo.update(this.still ? dt * 0.4 : dt, t);

    this.camera.position.set(this.dodo.target.x * 0.045, 2.75, this.far);
    this.camera.lookAt(0, 1.98, 0);
    const lift = this.dodo.pose.y;
    this.soft.scale.setScalar(this.dodo.pose.fat * (1 - lift * 0.25));
    this.soft.material.opacity = 1 - lift * 0.6;

    this.stuffing.update(dt, 0.9, mood === "dead" ? null : [0, 1.5, 0.3]);
    this.snips.update(dt, 1.9);
    for (const stone of this.graves.children) {
      const rise = Math.min(1, Math.max(0, (t - stone.userData.born) / 0.9));
      stone.scale.setScalar(Math.max(0.001, rise >= 1 ? 1 : 1 - Math.exp(-6 * rise) * Math.cos(10 * rise)));
    }
    const undoing = mood === "reborn" ? 0.88 * Math.min(1, age * 2.6) : 0;
    const size = this.undo.scale.x + (undoing - this.undo.scale.x) * (1 - Math.exp(-10 * dt));
    this.undo.scale.setScalar(Math.max(0.001, size));
    this.undo.visible = size > 0.01;
    this.undo.rotation.z += dt * 6;
    this.renderer.render(this.scene, this.camera);
  }

  /** Slow phones get fewer pixels instead of fewer frames. */
  keepSmooth(dt) {
    this.pace = (this.pace ?? 0.016) * 0.97 + dt * 0.03;
    this.frames = (this.frames ?? 0) + 1;
    if (this.frames > 90 && this.pace > 0.028 && this.sharp > 0.8) {
      this.sharp *= 0.8;
      this.frames = 0;
      this.resize();
    }
  }
}
