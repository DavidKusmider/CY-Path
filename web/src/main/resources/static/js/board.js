// The board in 3D. It draws the state sent by the server, turns to the player who plays, and tells what the player points at
import * as THREE from '/vendor/three.js';

const FENCE_HEIGHT = 0.56;
const RIM = 0.42;
const TURN_TIME = 950;

// Where the camera sits for each player, and which way is "right" and "forward" for them
const SIDES = {
  bottom: { yaw: 0, right: [1, 0], forward: [0, -1] },
  right: { yaw: Math.PI / 2, right: [0, -1], forward: [-1, 0] },
  top: { yaw: Math.PI, right: [-1, 0], forward: [0, 1] },
  left: { yaw: -Math.PI / 2, right: [0, 1], forward: [1, 0] },
};
const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const SEATS = ['near', 'right', 'far', 'left'];

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
const same = (a, b) => Boolean(a && b) && a.x === b.x && a.y === b.y && a.o === b.o;

/** Side of the board where a pawn started. The camera goes behind it */
const homeSide = pawn => OPPOSITE[pawn.goal];

export class Board {
  constructor(canvas, { onPlay, onPoint } = {}) {
    this.canvas = canvas;
    this.onPlay = onPlay;
    this.onPoint = onPoint;
    this.state = null;
    this.tool = 'move';
    this.target = null;
    this.busy = true;
    this.above = false;
    this.fixedSide = null;
    this.side = 'bottom';
    this.tweens = new Set();
    this.queue = Promise.resolve();
    this.generation = 0;
    this.camera = { yaw: 0, tilt: 0, height: 0 };

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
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

    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(canvas);
    this.listen();
  }

  // ---- State ----

  /** Show a state. States wait for each other, so that each turn is seen */
  show(state) {
    const generation = this.generation;
    this.queue = this.queue.then(() => (generation === this.generation ? this.apply(state) : undefined));
    return this.queue;
  }

  /** Forget the game, and the turns that are still waiting */
  clear() {
    this.generation++;
    this.state = null;
    this.target = null;
    this.busy = true;
    for (const tween of this.tweens) tween.end();
  }

  async apply(state) {
    const before = this.state;
    const generation = this.generation;
    this.busy = true;
    this.setTarget(null);
    const isNext = before && before.id === state.id && before.round === state.round && state.fences.length >= before.fences.length;
    this.state = state;

    if (!isNext) {
      this.build(state);
      this.side = this.wantedSide();
      this.camera.yaw = this.wantedYaw();
      this.camera.tilt = this.above ? 1 : 0;
    } else {
      this.paint(); // The cells of the last player go down
      const moves = [];
      state.pawns.forEach((pawn, i) => {
        if (!same(pawn, before.pawns[i])) moves.push(this.hop(i, before.pawns[i], pawn));
      });
      for (const fence of state.fences) {
        if (!before.fences.some(other => same(other, fence))) moves.push(this.drop(fence));
      }
      await Promise.all(moves);
      if (generation !== this.generation) return;
      this.paintTrails();
      if (state.winner >= 0) {
        this.paint();
        await this.celebrate(state.winner);
      } else {
        await this.turn();
      }
      if (generation !== this.generation) return;
    }
    this.busy = false;
    this.paint();
  }

  // ---- Things on the board ----

  build(state) {
    const { cols, rows } = state;
    this.world.traverse(object => {
      object.geometry?.dispose();
      object.material?.dispose();
    });
    this.world.clear();
    this.x = x => x - cols / 2;
    this.z = y => y - rows / 2;

    const plastic = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, ...more });
    this.base = this.mesh(slab(cols + 2 * RIM, rows + 2 * RIM, 0.5, 0.35), plastic('#fff'));
    this.base.position.y = -0.09;
    this.tiles = new THREE.InstancedMesh(slab(0.88, 0.88, 0.09, 0.13), plastic('#fff'), cols * rows);
    this.tiles.receiveShadow = true;
    this.tiles.frustumCulled = false;
    this.world.add(this.tiles);

    this.fenceMaterial = plastic('#fff');
    this.fences = new THREE.Group();
    this.world.add(this.fences);
    state.fences.forEach(fence => this.addFence(fence));

    // The edge that a player must reach has their color
    this.goals = state.pawns.map(pawn => {
      const wide = pawn.goal === 'top' || pawn.goal === 'bottom';
      const goal = this.mesh(slab(wide ? cols : 0.2, wide ? 0.2 : rows, 0.07, 0.1), plastic(`${pawnColor(pawn)}`));
      const far = (wide ? rows : cols) / 2 + RIM / 2;
      const sign = pawn.goal === 'top' || pawn.goal === 'left' ? -1 : 1;
      goal.position.set(wide ? 0 : sign * far, -0.03, wide ? sign * far : 0);
      return goal;
    });

    this.pawns = state.pawns.map(pawn => {
      const mesh = this.mesh(pawnShape(), plastic(pawnColor(pawn), { roughness: 0.35 }));
      mesh.position.set(this.x(pawn.x + 0.5), 0, this.z(pawn.y + 0.5));
      return mesh;
    });

    this.trails = new THREE.Group();
    this.world.add(this.trails);
    this.paintTrails();

    this.ghostPawn = this.mesh(pawnShape(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.6, roughness: 0.4 }));
    this.ghostFence = this.mesh(fenceShape(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.85, roughness: 0.5 }));
    this.ghostPawn.castShadow = this.ghostFence.castShadow = false;
    this.ghostPawn.visible = this.ghostFence.visible = false;

    const size = Math.max(cols, rows);
    const { camera } = this.light.shadow;
    camera.left = camera.bottom = -size;
    camera.right = camera.top = size;
    camera.near = 1;
    camera.far = size * 5;
    camera.updateProjectionMatrix();
    this.paint();
  }

  mesh(geometry, material) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.world.add(mesh);
    return mesh;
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

  paintTrails() {
    this.trails.traverse(step => {
      step.geometry?.dispose();
      step.material?.dispose();
    });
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
    if (!this.state) return;
    const { cols, rows, moves, pawns, current, winner } = this.state;
    const style = getComputedStyle(this.canvas);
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
      const raised = canMove && moves.some(move => move.x === x && move.y === y);
      if (raised) color.copy(player);
      place.makeTranslation(this.x(x + 0.5), raised ? 0.07 : 0, this.z(y + 0.5));
      this.tiles.setMatrixAt(i, place);
      this.tiles.setColorAt(i, color);
    }
    this.tiles.instanceMatrix.needsUpdate = true;
    this.tiles.instanceColor.needsUpdate = true;

    this.goals.forEach((goal, i) => {
      const lit = i === (winner >= 0 ? winner : current);
      goal.material.color.set(pawnColor(pawns[i])).lerp(this.base.material.color, lit ? 0 : 0.6);
      goal.material.emissive.set(pawnColor(pawns[i]));
      goal.material.emissiveIntensity = lit ? 0.35 : 0;
    });
    this.sky.intensity = dark ? 1.75 : 1.9;
    this.light.intensity = dark ? 2.3 : 1.9;
    this.draw();
  }

  /** Follow the colors of the page while they fade */
  repaint() {
    this.tween(650, () => this.paint()).then(() => this.paint());
  }

  // ---- Movements ----

  /** Run a movement. With reduced motion, only its end is shown */
  tween(time, step) {
    return new Promise(resolve => {
      if (reducedMotion.matches || document.hidden) {
        step(1);
        this.draw();
        resolve();
        return;
      }
      const tween = {
        start: performance.now(),
        run: now => {
          const t = Math.min(1, Math.max(0, (now - tween.start) / time));
          step(t);
          if (t === 1) tween.end();
        },
        end: () => {
          this.tweens.delete(tween);
          resolve();
        },
      };
      this.tweens.add(tween);
      this.draw();
    });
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

  async celebrate(winner) {
    const mesh = this.pawns[winner];
    const jump = height => this.tween(420, t => {
      mesh.position.y = Math.sin(Math.PI * t) * height;
    });
    await jump(1);
    await jump(0.7);
    await jump(0.35);
    mesh.position.y = 0;
  }

  // ---- Camera ----

  wantedSide() {
    return this.fixedSide ?? homeSide(this.state.pawns[this.state.current]);
  }

  /** From above the board is straight. Otherwise it's seen a bit from the side, so that every fence shows its face */
  wantedYaw() {
    const narrow = this.canvas.clientWidth < this.canvas.clientHeight * 1.25;
    return SIDES[this.side].yaw + (this.above ? 0 : narrow ? 0.1 : 0.26);
  }

  /** Go behind the player who plays, by the shortest way */
  turn() {
    this.side = this.wantedSide();
    const from = { ...this.camera };
    const full = 2 * Math.PI;
    let angle = (((this.wantedYaw() - from.yaw) % full) + full) % full;
    if (angle > Math.PI + 0.001) angle -= full;
    const tilt = this.above ? 1 : 0;
    if (Math.abs(angle) < 0.001 && tilt === from.tilt) return Promise.resolve();
    this.onTurn?.();
    return this.tween(TURN_TIME, t => {
      const s = ease(t);
      this.camera.yaw = from.yaw + angle * s;
      this.camera.tilt = from.tilt + (tilt - from.tilt) * s;
      // The camera rises a little in the middle of the turn, so that the fences don't hide the board
      this.camera.height = Math.sin(Math.PI * t) * Math.abs(angle) / Math.PI * 0.16;
    });
  }

  look({ above = this.above, fixedSide = this.fixedSide }) {
    this.above = above;
    this.fixedSide = fixedSide;
    if (this.state && !this.busy) this.turn();
  }

  /** Where a player sits around the board, seen by the camera: near, right, far or left */
  seatOf(pawn) {
    const steps = Math.round((SIDES[homeSide(pawn)].yaw - SIDES[this.state ? this.wantedSide() : 'bottom'].yaw) / (Math.PI / 2));
    return SEATS[((steps % 4) + 4) % 4];
  }

  /** Put the camera as close as possible, with the whole board in the picture */
  aim() {
    const { cols, rows } = this.state;
    const { eye, camera } = this;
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
    const { clientWidth, clientHeight } = this.canvas;
    eye.setViewOffset(clientWidth, clientHeight, (box.left + box.right) / 4 * clientWidth, -(box.bottom + box.top) / 4 * clientHeight, clientWidth, clientHeight);

    // The light turns with the camera: the shadows always fall to the same side of the screen
    const angle = camera.yaw - 0.9;
    const size = Math.max(cols, rows);
    this.light.position.set(Math.sin(angle) * size, size * 1.7, Math.cos(angle) * size);
  }

  /** Ask for a new picture. Nothing is drawn while nothing changes */
  draw() {
    this.frame ??= requestAnimationFrame(now => {
      this.frame = null;
      for (const tween of this.tweens) tween.run(now);
      const { clientWidth: width, clientHeight: height } = this.canvas;
      if (this.state && width && height) {
        const ratio = Math.min(devicePixelRatio, 2);
        if (this.canvas.width !== Math.floor(width * ratio) || this.canvas.height !== Math.floor(height * ratio)) {
          this.renderer.setPixelRatio(ratio);
          this.renderer.setSize(width, height, false);
          this.eye.aspect = width / height;
          if (!this.busy) this.camera.yaw = this.wantedYaw();
        }
        this.aim();
        this.renderer.render(this.scene, this.eye);
      }
      if (this.tweens.size) this.draw();
    });
  }

  // ---- Player ----

  setTool(tool) {
    this.tool = tool;
    this.setTarget(null);
    this.paint();
  }

  get canPlay() {
    return !this.busy && this.state?.you.includes(this.state.current) && this.state.winner < 0;
  }

  isAllowed(target) {
    return Boolean(target) && (target.o ? this.state.spots : this.state.moves).some(spot => same(spot, target));
  }

  /** Show the cell or the fence that would be played */
  setTarget(target) {
    if (!this.ghostPawn || (same(target, this.target) && target)) return;
    this.target = target;
    this.ghostPawn.visible = Boolean(target) && !target.o;
    this.ghostFence.visible = Boolean(target?.o);
    if (target?.o) {
      this.placeFence(this.ghostFence, target);
      this.ghostFence.material.color.set(this.isAllowed(target) ? '#5be08a' : '#ff5a5f');
    } else if (target) {
      this.ghostPawn.position.set(this.x(target.x + 0.5), 0.07, this.z(target.y + 0.5));
      this.ghostPawn.material.color.set(pawnColor(this.state.pawns[this.state.current]));
    }
    this.draw();
  }

  /** Point of the board under the pointer, counted in cells from the top left corner */
  pointAt(event) {
    const box = this.canvas.getBoundingClientRect();
    const point = new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(point, this.eye);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (!hit) return null;
    const { cols, rows } = this.state;
    const [x, y] = [hit.x + cols / 2, hit.z + rows / 2];
    return x < -RIM || y < -RIM || x > cols + RIM || y > rows + RIM ? null : { x, y };
  }

  targetAt(event) {
    const point = this.pointAt(event);
    if (!point) return null;
    if (this.tool === 'move') {
      const cell = { x: Math.floor(point.x), y: Math.floor(point.y) };
      return this.isAllowed(cell) ? cell : null;
    }
    // The nearest line between two cells gives the direction of the fence, and the pointer is in its middle
    const { cols, rows } = this.state;
    const clamp = (value, max) => Math.min(max, Math.max(0, value));
    const lineX = Math.min(cols - 1, Math.max(1, Math.round(point.x)));
    const lineY = Math.min(rows - 1, Math.max(1, Math.round(point.y)));
    return Math.abs(point.x - lineX) < Math.abs(point.y - lineY)
      ? { o: 'v', x: lineX, y: clamp(Math.round(point.y - 1), rows - 2) }
      : { o: 'h', x: clamp(Math.round(point.x - 1), cols - 2), y: lineY };
  }

  listen() {
    const { canvas } = this;
    if (!this.onPlay) return;
    canvas.addEventListener('pointermove', event => {
      if (!this.canPlay || (event.pointerType !== 'mouse' && this.tool === 'move')) return;
      this.setTarget(this.targetAt(event));
      canvas.style.cursor = this.target ? 'pointer' : '';
      if (event.pointerType !== 'mouse') this.onPoint?.(this.target);
    });
    canvas.addEventListener('pointerleave', event => {
      if (event.pointerType === 'mouse') this.setTarget(null);
    });
    canvas.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' || this.tool === 'move' || !this.canPlay) return;
      // A finger hides what it points at: it puts the fence down first, then a button confirms
      canvas.setPointerCapture(event.pointerId);
      this.setTarget(this.targetAt(event));
      this.onPoint?.(this.target);
    });
    canvas.addEventListener('click', event => {
      if (!this.canPlay || (event.pointerType && event.pointerType !== 'mouse' && this.tool === 'fence')) return;
      const target = this.targetAt(event);
      if (target) this.onPlay(target);
    });
  }

  /** Turn the fence that is shown around its middle */
  rotateTarget() {
    const { cols, rows } = this.state;
    const t = this.target;
    if (!t?.o) return;
    this.setTarget(t.o === 'h'
      ? { o: 'v', x: t.x + 1, y: Math.min(rows - 2, Math.max(0, t.y - 1)) }
      : { o: 'h', x: Math.min(cols - 2, Math.max(0, t.x - 1)), y: t.y + 1 });
    this.onPoint?.(this.target);
  }

  /** Move the choice with an arrow. "Up" is always away from the player, whatever the side */
  step(arrow) {
    if (!this.canPlay) return;
    const { right, forward } = SIDES[this.side];
    const [dx, dy] = {
      ArrowUp: forward, ArrowDown: forward.map(v => -v), ArrowRight: right, ArrowLeft: right.map(v => -v),
    }[arrow];
    const { cols, rows, moves, pawns, current } = this.state;
    const pawn = pawns[current];
    if (this.tool === 'move') {
      const toward = move => (move.x - pawn.x) * dx + (move.y - pawn.y) * dy;
      const list = moves.filter(move => toward(move) > 0).sort((a, b) => toward(b) - toward(a));
      if (list.length) this.setTarget(list[(list.findIndex(move => same(move, this.target)) + 1) % list.length]);
    } else {
      const t = this.target ?? { o: 'h', x: Math.min(cols - 2, pawn.x), y: Math.min(rows - 1, Math.max(1, pawn.y)) };
      const [minX, minY] = t.o === 'h' ? [0, 1] : [1, 0];
      const [maxX, maxY] = t.o === 'h' ? [cols - 2, rows - 1] : [cols - 1, rows - 2];
      this.setTarget(!this.target ? t : {
        o: t.o, x: Math.min(maxX, Math.max(minX, t.x + dx)), y: Math.min(maxY, Math.max(minY, t.y + dy)),
      });
    }
    this.onPoint?.(this.target);
  }
}

// ---- Shapes ----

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
