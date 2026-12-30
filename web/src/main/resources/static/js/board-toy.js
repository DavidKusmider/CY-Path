// The board in 3D: behind a player like a toy box on a table, or from above
import * as THREE from '/vendor/three.js';
import { BoardBase, SIDES, ease, hasMotion } from './board-base.js';

const FENCE_HEIGHT = 0.56;
const RIM = 0.42;
const TURN_TIME = 950;
const FADE_TIME = 1150; // A bit more than the colors of the page, see theme.css

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export class ToyBoard extends BoardBase {
  constructor(host, callbacks) {
    const canvas = document.createElement('canvas');
    // Without WebGL this line fails, before anything is added to the page
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    super(host, canvas, callbacks);
    this.camera = { yaw: 0, tilt: 0, height: 0 };
    this.renderer = renderer;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.eye = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
    this.light = new THREE.DirectionalLight('#fff', 2.1);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.radius = 4;
    this.light.shadow.bias = -0.0005;
    this.light.shadow.normalBias = 0.02;
    this.sky = new THREE.HemisphereLight('#fff', '#b9b4e8', 1.5);
    this.scene.add(this.light, this.light.target, this.sky);
    this.world = new THREE.Group();
    this.scene.add(this.world);

    new ResizeObserver(() => this.draw()).observe(host);
    new IntersectionObserver(([{ isIntersecting }]) => {
      this.isSeen = isIntersecting;
      this.draw();
    }).observe(host);
  }

  // ---- Things on the board ----

  build(state) {
    const { cols, rows } = state;
    this.world.traverse(dispose);
    this.world.clear();
    this.x = x => x - cols / 2;
    this.z = y => y - rows / 2;

    this.base = new THREE.Mesh(slab(cols + 2 * RIM, rows + 2 * RIM, 0.5, 0.35), plastic('#fff'));
    this.base.castShadow = this.base.receiveShadow = true;
    this.world.add(this.base);
    this.base.position.y = -0.09;
    this.tiles = new THREE.InstancedMesh(slab(0.88, 0.88, 0.09, 0.13), plastic('#fff'), cols * rows);
    this.tiles.receiveShadow = true;
    this.tiles.frustumCulled = false;
    this.world.add(this.tiles);

    this.buildPieces(state);

    const size = Math.max(cols, rows);
    const { camera } = this.light.shadow;
    camera.left = camera.bottom = -size;
    camera.right = camera.top = size;
    camera.near = 1;
    camera.far = size * 5;
    camera.updateProjectionMatrix();
    this.built = true;
  }

  /** Everything that belongs to one game: the board under it can stay */
  buildPieces(state) {
    const { cols, rows } = state;
    this.pieces?.removeFromParent();
    this.pieces?.traverse(dispose);
    this.pieces = new THREE.Group();
    this.world.add(this.pieces);
    this.fenceMaterial = plastic('#fff');
    this.fences = new THREE.Group();
    this.pieces.add(this.fences);
    state.fences.forEach(fence => this.addFence(fence));

    // The edge that a player must reach has their color
    this.goals = state.pawns.map(pawn => {
      const wide = pawn.goal === 'top' || pawn.goal === 'bottom';
      const goal = this.mesh(slab(wide ? cols : 0.2, wide ? 0.2 : rows, 0.07, 0.1), plastic(`${pawnColor(pawn)}`));
      const far = (wide ? rows : cols) / 2 + RIM / 2;
      const sign = pawn.goal === 'top' || pawn.goal === 'left' ? -1 : 1;
      goal.userData.pawn = pawn;
      goal.position.set(wide ? 0 : sign * far, -0.03, wide ? sign * far : 0);
      return goal;
    });

    this.pawns = state.pawns.map(pawn => {
      const material = plastic(pawnColor(pawn), { roughness: 0.35 });
      const mesh = state.mode === 'cpu' && !pawn.name ? this.robot(material, pawn) : this.mesh(pawnShape(), material);
      mesh.position.set(this.x(pawn.x + 0.5), 0, this.z(pawn.y + 0.5));
      return mesh;
    });

    this.trails = new THREE.Group();
    this.pieces.add(this.trails);

    this.ghostPawn = this.mesh(pawnShape(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.6, roughness: 0.4 }));
    this.ghostFence = this.mesh(fenceShape(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.85, roughness: 0.5 }));
    this.ghostPawn.castShadow = this.ghostFence.castShadow = false;
    this.ghostPawn.visible = this.ghostFence.visible = false;
  }

  mesh(geometry, material) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.pieces.add(mesh);
    return mesh;
  }

  /** The computer isn't a person, so it doesn't have the same pawn */
  robot(material, pawn) {
    const body = this.mesh(slab(0.54, 0.44, 0.34, 0.1).translate(0, 0.34, 0), material);
    const part = (geometry, x, y, z, color) => {
      const mesh = new THREE.Mesh(geometry, color ? new THREE.MeshBasicMaterial({ color }) : material);
      mesh.position.set(x, y, z);
      mesh.castShadow = !color;
      body.add(mesh);
    };
    part(slab(0.46, 0.4, 0.34, 0.1), 0, 0.74, 0);
    part(slab(0.06, 0.06, 0.18, 0.03), 0, 0.9, 0);
    part(slab(0.14, 0.14, 0.14, 0.07), 0, 1.02, 0);
    for (const x of [-0.1, 0.1]) part(slab(0.09, 0.03, 0.13, 0.015), x, 0.64, 0.205, '#fff');
    // It looks at the edge that it wants to reach
    body.rotation.y = { bottom: 0, right: 1, top: 2, left: 3 }[pawn.goal] * Math.PI / 2;
    return body;
  }

  addFence(fence) {
    const mesh = new THREE.Mesh(fenceShape(), this.fenceMaterial);
    mesh.castShadow = mesh.receiveShadow = true;
    this.placeFence(mesh, fence);
    this.fences.add(mesh);
    return mesh;
  }

  placeFence(mesh, { o, x, y }) {
    mesh.position.set(this.x(o === 'h' ? x + 1 : x), 0, this.z(o === 'h' ? y : y + 1));
    mesh.rotation.y = o === 'h' ? 0 : Math.PI / 2;
  }

  /** Everything is in place: show the cells that each pawn went through */
  settle() {
    this.way = undefined;
    this.trails.traverse(dispose);
    this.trails.clear();
    const seen = new Set();
    this.state.pawns.forEach((pawn, i) => {
      pawn.trail.slice(0, -1).forEach(({ x, y }) => {
        const key = `${i} ${x} ${y}`;
        if (seen.has(key)) return;
        seen.add(key);
        const step = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), new THREE.MeshBasicMaterial({ color: pawnColor(pawn) }));
        step.rotation.x = -Math.PI / 2;
        // Two players can walk on the same cell: the steps of each one are a bit to their side
        step.position.set(this.x(x + 0.5 + (i % 2 ? 0.14 : -0.14)), 0.012, this.z(y + 0.5 + (i > 1 ? 0.14 : -0.14)));
        this.trails.add(step);
      });
    });
  }

  /** Give everything the colors of the page. They change with the mode and the theme */
  paint() {
    if (!this.state || !this.built) return;
    const { cols, rows, moves, pawns, current, winner } = this.state;
    const style = getComputedStyle(this.host);
    const dark = document.documentElement.dataset.theme !== 'light';
    const [c1, c2, c3] = ['--c1', '--c2', '--c3'].map(name => new THREE.Color(style.getPropertyValue(name).trim()));
    const night = '#17143d';

    this.base.material.color.copy(dark ? mix(c2, night, 0.66) : mix(c2, '#2a2a66', 0.24));
    this.fenceMaterial.color.set(dark ? '#fff2da' : '#3b3780');
    const player = new THREE.Color(pawnColor(pawns[current]));
    const canMove = !this.busy && this.tool === 'move';
    const place = new THREE.Matrix4();
    for (let i = 0; i < cols * rows; i++) {
      const x = i % cols;
      const y = Math.floor(i / cols);
      const t = (x + y) / (cols + rows - 2);
      const color = t < 0.5 ? c1.clone().lerp(c2, t * 2) : c2.clone().lerp(c3, t * 2 - 1);
      color.lerp(new THREE.Color(dark ? night : '#fff'), dark ? 0.42 : 0.14);
      // The way of the winner comes up step by step, then stays
      const way = winner < 0 ? 0 : Math.max(0, ...pawns[winner].trail.map((step, k) => (step.x === x && step.y === y ? this.wayAt(k) : 0)));
      if (way) color.lerp(new THREE.Color(pawnColor(pawns[winner])), Math.min(1, way) * 0.9);
      const raised = canMove && moves.some(move => move.x === x && move.y === y);
      if (raised) color.copy(player);
      const size = this.sizeOf(x, y);
      place.makeScale(size, size, size).setPosition(this.x(x + 0.5), raised ? 0.07 : way * 0.07, this.z(y + 0.5));
      this.tiles.setMatrixAt(i, place);
      this.tiles.setColorAt(i, color);
    }
    this.tiles.instanceMatrix.needsUpdate = true;
    this.tiles.instanceColor.needsUpdate = true;

    this.goals.forEach((goal, i) => {
      const lit = i === (winner >= 0 ? winner : current);
      const own = pawnColor(goal.userData.pawn);
      goal.material.color.set(own).lerp(this.base.material.color, lit ? 0 : 0.6);
      goal.material.emissive.set(own);
      goal.material.emissiveIntensity = lit ? 0.35 : 0;
    });
    this.sky.intensity = dark ? 1.75 : 1.9;
    this.light.intensity = dark ? 2.3 : 1.9;
    this.draw();
  }

  /** Follow the colors of the page while they fade */
  repaint() {
    if (!hasMotion()) {
      this.paint();
      return;
    }
    this.tween(FADE_TIME, () => this.paint()).then(() => this.paint());
  }

  drawTarget(target) {
    this.ghostPawn.visible = Boolean(target) && !target.o;
    this.ghostFence.visible = Boolean(target?.o);
    if (target?.o) {
      this.placeFence(this.ghostFence, target);
      this.ghostFence.material.color.set(this.isAllowed(target) ? '#5be08a' : '#ff5a5f');
    } else if (target) {
      this.ghostPawn.position.set(this.x(target.x + 0.5), 0.07, this.z(target.y + 0.5));
      this.ghostPawn.material.color.set(pawnColor(this.state.pawns[this.state.current]));
    }
  }

  // ---- Movements ----

  /** Size of a cell while the board is being built: they grow from the middle to the edges */
  sizeOf(x, y) {
    if (this.entered === undefined || this.entered >= 1) return 1;
    const { cols, rows } = this.state;
    const far = Math.hypot(x + 0.5 - cols / 2, y + 0.5 - rows / 2) / Math.hypot(cols / 2, rows / 2);
    return Math.max(0.001, bounce(this.entered * 2.6 - far * 1.1));
  }

  async enter() {
    await this.tween(1150, t => {
      if (!this.state) return;
      this.entered = t;
      this.paint();
      this.goals.forEach(goal => goal.scale.setScalar(Math.max(0.001, bounce(t * 2.6 - 1.1))));
      this.pawns.forEach((pawn, i) => {
        const fall = Math.min(1, Math.max(0, t * 2.4 - 1 - i * 0.12));
        pawn.visible = fall > 0;
        pawn.position.y = 5 * (1 - fall) ** 2;
      });
    });
    this.entered = 1;
  }

  hop(index, from, to) {
    const mesh = this.pawns[index];
    const far = Math.abs(from.x - to.x) + Math.abs(from.y - to.y) > 1;
    return this.tween(far ? 520 : 360, t => {
      const s = ease(t);
      mesh.position.set(
        this.x(from.x + (to.x - from.x) * s + 0.5),
        Math.sin(Math.PI * t) * (far ? 1.35 : 0.4),
        this.z(from.y + (to.y - from.y) * s + 0.5),
      );
    });
  }

  drop(fence) {
    const mesh = this.addFence(fence);
    return this.tween(340, t => {
      mesh.position.y = 1.6 * (1 - t * t);
    });
  }

  /** The pieces of the last game go up and vanish, then the ones of the next game come down. The board and the camera stay */
  async change() {
    const { generation } = this;
    const leaving = [...this.pawns, ...this.fences.children, ...this.goals, ...this.trails.children]
      .map(piece => ({ piece, y: piece.position.y, size: piece.scale.x }));
    this.ghostPawn.visible = this.ghostFence.visible = false;
    await this.tween(420, t => {
      const s = ease(t);
      for (const { piece, y, size } of leaving) {
        piece.scale.setScalar(Math.max(0.001, size * (1 - s)));
        if (!this.goals.includes(piece)) piece.position.y = y + s * 0.8;
      }
      this.paint();
    });
    if (generation !== this.generation) return;
    this.buildPieces(this.state);
    this.settle();
    this.turn();
    const coming = [...this.goals, ...this.pawns, ...this.fences.children];
    coming.forEach(piece => piece.scale.setScalar(0.001));
    await this.tween(760, t => {
      coming.forEach((piece, i) => {
        const s = ease(Math.min(1, Math.max(0, t * 1.5 - i * 0.05)));
        piece.scale.setScalar(Math.max(0.001, s));
        if (!this.goals.includes(piece)) piece.position.y = (1 - s) * 0.8;
      });
      this.paint();
    });
  }

  /** How much a step of the winner is up, from 0 to 1 */
  wayAt(step) {
    return this.way === undefined ? 0 : bounce(this.way - step * 0.5);
  }

  /**
   * The way of the winner comes up, a crown falls on the pawn while it jumps, the fences jump too, and the others fall over
   */
  async celebrate(winner) {
    const { generation } = this;
    const pawn = this.state.pawns[winner];
    const mesh = this.pawns[winner];
    const end = pawn.trail.length * 0.5 + 1;
    await this.tween(Math.min(1100, 350 + pawn.trail.length * 60), t => {
      if (!this.state) return;
      this.way = t * end;
      this.paint();
    });
    if (generation !== this.generation) return;
    this.crown(mesh);
    const from = mesh.rotation.y;
    await this.tween(1700, t => {
      const jump = Math.min(2.999, t * 3);
      mesh.position.y = Math.sin(Math.PI * (jump % 1)) * [1.5, 0.9, 0.4][Math.floor(jump)];
      mesh.rotation.y = from + ease(Math.min(1, t * 1.5)) * Math.PI * 4;
      this.crowned.position.y = this.crowned.userData.y + 2.5 * (1 - Math.min(1, t * 3)) ** 2;
      for (const fence of this.fences.children) {
        const far = Math.hypot(fence.position.x - mesh.position.x, fence.position.z - mesh.position.z);
        fence.position.y = Math.sin(Math.PI * Math.min(1, Math.max(0, t * 2.6 - far * 0.12))) * 0.9;
      }
      this.fallOver(bounce(t * 2.5 - 0.3));
    });
    mesh.rotation.y = from;
  }

  /** A ring of small fences on the head of the winner */
  crown(mesh) {
    if (this.crowned?.parent === mesh) return;
    const material = plastic('#fff2da', { emissive: '#fff2da', emissiveIntensity: 0.25 });
    const ring = [[0.24, 0], [0.29, 0], [0.31, 0.11], [0.27, 0.11], [0.24, 0]].map(([x, y]) => new THREE.Vector2(x, y));
    this.crowned = new THREE.Mesh(new THREE.LatheGeometry(ring, 32), material);
    for (let i = 0; i < 7; i++) {
      const angle = i / 7 * 2 * Math.PI;
      const point = new THREE.Mesh(slab(0.12, 0.05, 0.24, 0.02).translate(0, 0.27, 0), material);
      point.position.set(Math.sin(angle) * 0.29, 0, Math.cos(angle) * 0.29);
      point.rotation.y = angle;
      this.crowned.add(point);
    }
    this.crowned.traverse(part => { part.castShadow = true; });
    this.crowned.userData.y = 0.76;
    this.crowned.position.y = 0.76;
    mesh.add(this.crowned);
  }

  /** @param t 0 for pawns that stand, 1 for pawns that lie on the board */
  fallOver(t) {
    this.pawns.forEach((pawn, i) => {
      if (i === this.state?.winner) return;
      pawn.rotation.z = -t * Math.PI * 0.47;
      pawn.position.y = t * 0.27;
      pawn.position.x = this.x((this.state?.pawns[i].x ?? 0) + 0.5) - t * 0.38;
    });
  }

  finish() {
    const { winner } = this.state;
    this.way = Infinity;
    this.crown(this.pawns[winner]);
    this.fallOver(1);
    this.pawns[winner].position.y = 0.07;
    this.fences.children.forEach(fence => { fence.position.y = 0; });
    this.paint();
  }

  // ---- Camera ----

  /** On the main menu the camera swings slowly, and leans to the pointer */
  get isAlive() {
    return this.options.alive && this.isSeen && hasMotion();
  }

  lean(x) {
    this.pointer = x;
  }

  swing() {
    if (!this.isAlive) return 0;
    this.leaning = (this.leaning ?? 0) + ((this.pointer ?? 0) - (this.leaning ?? 0)) * 0.05;
    return Math.sin(performance.now() / 3800) * 0.13 + this.leaning * 0.22;
  }

  /** From above the board is straight. Otherwise it's seen a bit from the side, so that every fence shows its face */
  wantedYaw() {
    const narrow = this.host.clientWidth < this.host.clientHeight * 1.25;
    return SIDES[this.side].quarter * Math.PI / 2 + (this.options.above ? 0 : narrow ? 0.1 : 0.26);
  }

  /** Put the camera at its place, without a movement */
  face() {
    this.turning = null;
    this.camera = { yaw: this.wantedYaw(), tilt: this.options.above ? 1 : 0, height: 0 };
  }

  /** Go to the side that is asked, by the shortest way */
  turn() {
    this.side = this.options.side;
    const from = { ...this.camera };
    const full = 2 * Math.PI;
    let angle = (((this.wantedYaw() - from.yaw) % full) + full) % full;
    if (angle > Math.PI + 0.001) angle -= full;
    const tilt = this.options.above ? 1 : 0;
    if (Math.abs(angle) < 0.001 && tilt === from.tilt) return Promise.resolve();
    this.onTurn?.();
    const turning = this.turning = {};
    return this.tween(TURN_TIME, t => {
      if (turning !== this.turning) return; // Asked again before the end
      const s = ease(t);
      this.camera.yaw = from.yaw + angle * s;
      this.camera.tilt = from.tilt + (tilt - from.tilt) * s;
      // The camera rises a little in the middle of the turn, so that the fences don't hide the board
      this.camera.height = Math.sin(Math.PI * t) * Math.abs(angle) / Math.PI * 0.16;
    });
  }

  /** Put the camera as close as possible, with the whole board in the picture */
  aim() {
    const { cols, rows } = this.state;
    const { eye } = this;
    const camera = { ...this.camera, yaw: this.camera.yaw + this.swing() };
    const pitch = (0.7 + camera.height) + (Math.PI / 2 - 0.0005 - 0.7 - camera.height) * camera.tilt;
    const direction = new THREE.Vector3(Math.sin(camera.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(camera.yaw) * Math.cos(pitch));
    const w = cols / 2 + RIM;
    const h = rows / 2 + RIM;
    const corners = [[-w, -h], [w, -h], [w, h], [-w, h]].flatMap(([x, z]) => [
      new THREE.Vector3(x, -0.6, z), new THREE.Vector3(x * 0.92, 0.95, z * 0.92),
    ]);
    // Straight above, "up" would be undefined: it's given by the side of the player
    eye.up.set(-Math.sin(camera.yaw), 0.0001, -Math.cos(camera.yaw)).multiplyScalar(camera.tilt).add(new THREE.Vector3(0, 1 - camera.tilt, 0)).normalize();
    eye.clearViewOffset();
    let near = 4;
    let far = 90;
    let box;
    for (let i = 0; i < 18; i++) {
      const distance = (near + far) / 2;
      eye.position.copy(direction).multiplyScalar(distance);
      eye.lookAt(0, 0, 0);
      eye.updateMatrixWorld();
      box = { left: 9, right: -9, bottom: 9, top: -9 };
      for (const corner of corners) {
        const { x, y } = corner.clone().project(eye);
        box = { left: Math.min(box.left, x), right: Math.max(box.right, x), bottom: Math.min(box.bottom, y), top: Math.max(box.top, y) };
      }
      if (Math.max(box.right - box.left, box.top - box.bottom) < 1.94) far = distance;
      else near = distance;
    }
    const { clientWidth, clientHeight } = this.host;
    eye.setViewOffset(clientWidth, clientHeight, (box.left + box.right) / 4 * clientWidth, -(box.bottom + box.top) / 4 * clientHeight, clientWidth, clientHeight);

    // The light turns with the camera: the shadows always fall to the same side of the screen
    const angle = camera.yaw - 0.9;
    const size = Math.max(cols, rows);
    this.light.position.set(Math.sin(angle) * size, size * 1.7, Math.cos(angle) * size);
  }

  render() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2);
    if (this.surface.width !== Math.floor(width * ratio) || this.surface.height !== Math.floor(height * ratio)) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(width, height, false);
      this.eye.aspect = width / height;
      if (!this.busy) this.face();
    }
    this.aim();
    this.renderer.render(this.scene, this.eye);
  }

  /** Point of the board under the pointer, counted in cells from the top left corner */
  pointAt(event) {
    const box = this.surface.getBoundingClientRect();
    const point = new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(point, this.eye);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    return hit && { x: hit.x + this.state.cols / 2, y: hit.z + this.state.rows / 2 };
  }
}

// ---- Shapes ----

/** From 0 to 1, a bit more than 1 on the way */
function bounce(t) {
  const p = Math.min(1, Math.max(0, t)) - 1;
  return 1 + 2.7 * p ** 3 + 1.7 * p ** 2;
}

const plastic = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, ...more });

function dispose(object) {
  object.geometry?.dispose();
  object.material?.dispose();
}

function pawnColor({ color }) {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${color}`).trim();
}

/** Flat block with round corners. Its top is at y = 0 */
function slab(width, depth, height, radius) {
  const bevel = Math.min(0.04, height / 3);
  const [w, d, r] = [width / 2 - bevel, depth / 2 - bevel, Math.min(radius, width / 2 - bevel, depth / 2 - bevel)];
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -d);
  shape.lineTo(w - r, -d);
  shape.absarc(w - r, -d + r, r, -Math.PI / 2, 0);
  shape.lineTo(w, d - r);
  shape.absarc(w - r, d - r, r, 0, Math.PI / 2);
  shape.lineTo(-w + r, d);
  shape.absarc(-w + r, d - r, r, Math.PI / 2, Math.PI);
  shape.lineTo(-w, -d + r);
  shape.absarc(-w + r, -d + r, r, Math.PI, Math.PI * 1.5);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 8,
  });
  return geometry.rotateX(-Math.PI / 2).translate(0, bevel - height, 0);
}

/** Fence that stands on the board, two cells long */
function fenceShape() {
  return slab(1.86, 0.15, FENCE_HEIGHT, 0.05).translate(0, FENCE_HEIGHT, 0);
}

/** Peg with a round head, like in a real box */
function pawnShape() {
  const points = [[0, 0], [0.31, 0], [0.33, 0.04], [0.31, 0.1], [0.24, 0.2], [0.16, 0.36], [0.12, 0.5]];
  const [cy, r] = [0.7, 0.22];
  for (let i = 1; i <= 16; i++) {
    const angle = -Math.PI / 2 + 0.6 + (Math.PI - 0.6) * i / 16;
    points.push([Math.max(0, Math.cos(angle) * r), cy + Math.sin(angle) * r]);
  }
  return new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 40);
}
