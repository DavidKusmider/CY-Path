// Stained glass: the board in 2D. The light comes from the pawn that plays and goes through the corridors,
// so a fence casts a shadow and each cell shows how far it is
import { BoardBase, SIDES, ease, hasMotion } from './board-base.js';

const SVG = 'http://www.w3.org/2000/svg';
const CELL = 100;
const RIM = 46;
const LIGHT_LOST_PER_STEP = 0.115;
const WAY_DELAY = 70;
const CROWN = 'M-22 12L-27-14-12-3 0-22 12-3 27-14 22 12z';

// Each pane is cut in one of these ways, so that the window doesn't look like a grid
const CUTS = ['7 93 93 30 93 93', '7 7 60 7 30 93 7 93', '93 7 93 70 20 7', '7 50 93 80 93 93 7 93'];
const HEXAGON = Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3 - Math.PI / 6) * 33, Math.sin(i * Math.PI / 3 - Math.PI / 6) * 33]);

function shape(name, attributes = {}, ...children) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

export class GlassBoard extends BoardBase {
  constructor(host, callbacks) {
    super(host, shape('svg', { class: 'glass', 'aria-hidden': 'true' }), callbacks);
  }

  // ---- Things on the board ----

  build(state) {
    const { cols, rows } = state;
    const [width, height] = [cols * CELL, rows * CELL];
    this.center = [width / 2, height / 2];

    this.glow = shape('circle', { r: 420, fill: 'url(#glass-glow)' });
    this.panes = [];
    const panes = shape('g');
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const t = (x * 0.6 + y) / ((cols - 1) * 0.6 + rows - 1);
        const pane = shape('g', { class: 'pane', transform: `translate(${x * CELL} ${y * CELL})` },
          shape('rect', { x: 6, y: 6, width: 88, height: 88, rx: 6 }), shape('polygon', { points: CUTS[(x * 7 + y * 13) % 4] }));
        pane.style.setProperty('--first', `${Math.min(1, t * 2) * 100}%`);
        pane.style.setProperty('--second', `${Math.max(0, t * 2 - 1) * 100}%`);
        this.panes.push(pane);
        panes.append(pane);
      }
    }
    this.goals = state.pawns.map(pawn => {
      const wide = pawn.goal === 'top' || pawn.goal === 'bottom';
      const near = pawn.goal === 'top' || pawn.goal === 'left' ? -28 : (wide ? height : width) + 14;
      return shape('rect', {
        class: 'goal', 'data-color': pawn.color, rx: 7,
        x: wide ? 6 : near, y: wide ? near : 6, width: wide ? width - 12 : 14, height: wide ? 14 : height - 12,
      });
    });
    this.spots = shape('g');
    this.fences = shape('g');
    state.fences.forEach(fence => this.addFence(fence));
    this.pawns = state.pawns.map(pawn => gem(pawn.color));
    this.ghostPawn = gem('yellow');
    this.ghostPawn.classList.add('ghost');
    this.ghostFence = shape('rect', { class: 'ghost', rx: 8 });

    this.window = shape('g', {}, this.glow, ...this.goals, panes, this.spots, this.fences, this.ghostFence, ...this.pawns, this.ghostPawn);
    this.surface.setAttribute('viewBox', `${-RIM} ${-RIM} ${width + 2 * RIM} ${height + 2 * RIM}`);
    this.surface.replaceChildren(
      shape('defs', {}, shape('radialGradient', { id: 'glass-glow' }, shape('stop', { offset: 0, class: 'glow-in' }), shape('stop', { offset: 1, class: 'glow-out' }))),
      this.window,
    );
    this.built = true;
    this.drawTarget(null);
  }

  addFence(fence) {
    const bar = shape('rect', { class: 'fence', rx: 8 });
    placeFence(bar, fence);
    this.fences.append(bar);
    return bar;
  }

  /** Everything is in place: the light goes to the pawn that plays */
  settle() {
    this.state.pawns.forEach((pawn, i) => placePawn(this.pawns[i], pawn));
    this.shine();
  }

  /** Number of steps from the pawn that plays to each cell, around the fences */
  distances() {
    const { cols, rows, pawns, current, fences } = this.state;
    const closed = new Set();
    for (const { o, x, y } of fences) {
      for (const i of [0, 1]) closed.add(o === 'h' ? `h ${x + i} ${y}` : `v ${x} ${y + i}`);
    }
    const distances = Array(cols * rows).fill(Infinity);
    const queue = [[pawns[current].x, pawns[current].y]];
    distances[queue[0][1] * cols + queue[0][0]] = 0;
    for (const [x, y] of queue) {
      const next = [[x, y - 1, `h ${x} ${y}`], [x, y + 1, `h ${x} ${y + 1}`], [x - 1, y, `v ${x} ${y}`], [x + 1, y, `v ${x + 1} ${y}`]];
      for (const [nx, ny, wall] of next) {
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || closed.has(wall) || distances[ny * cols + nx] < Infinity) continue;
        distances[ny * cols + nx] = distances[y * cols + x] + 1;
        queue.push([nx, ny]);
      }
    }
    return distances;
  }

  /** @param full True to light the whole window, for a victory */
  shine(full = false) {
    const { pawns, current, winner } = this.state;
    const pawn = pawns[winner >= 0 ? winner : current];
    this.distances().forEach((distance, i) => {
      const light = full ? 1 : Math.max(0, 1 - distance * LIGHT_LOST_PER_STEP) ** 0.9;
      this.panes[i].style.setProperty('--light', `${light * 100}%`);
      this.panes[i].style.setProperty('--lit', light);
      // The light takes its time to go through the corridors
      if (!full) this.panes[i].style.setProperty('--delay', `${hasMotion() ? Math.min(distance, 20) * 28 : 0}ms`);
    });
    this.glow.setAttribute('cx', (pawn.x + 0.5) * CELL);
    this.glow.setAttribute('cy', (pawn.y + 0.5) * CELL);
    this.goals.forEach((goal, i) => goal.classList.toggle('lit', pawns[i] === pawn));
  }

  /** The colors come from the style sheet. Only the cells where the pawn can go are drawn here */
  paint() {
    if (!this.state || !this.built) return;
    const { moves, pawns, current } = this.state;
    this.spots.replaceChildren(...(this.busy || this.tool !== 'move' ? [] : moves).map(({ x, y }) => shape('rect', {
      class: 'spot', 'data-color': pawns[current].color, x: x * CELL + 13, y: y * CELL + 13, width: 74, height: 74, rx: 6,
    })));
  }

  repaint() {}

  render() {}

  drawTarget(target) {
    this.ghostPawn.toggleAttribute('hidden', !target || Boolean(target.o));
    this.ghostFence.toggleAttribute('hidden', !target?.o);
    if (target?.o) {
      placeFence(this.ghostFence, target);
      this.ghostFence.classList.toggle('refused', !this.isAllowed(target));
    } else if (target) {
      this.ghostPawn.dataset.color = this.state.pawns[this.state.current].color;
      placePawn(this.ghostPawn, target);
    }
  }

  // ---- Movements ----

  hop(index, from, to) {
    return this.tween(320, t => {
      const s = ease(t);
      placePawn(this.pawns[index], { x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s });
    });
  }

  drop(fence) {
    const bar = this.addFence(fence);
    return this.tween(260, t => placeFence(bar, fence, ease(t)));
  }

  /** The way of the winner lights up step by step, then the whole window. The other gems go out */
  async celebrate(winner) {
    const { trail } = this.state.pawns[winner];
    this.lightWay();
    await this.tween(300 + trail.length * WAY_DELAY, () => {});
    if (!this.state) return;
    this.finish();
    await this.tween(900, t => placePawn(this.pawns[winner], this.state?.pawns[winner] ?? trail.at(-1), 1 + Math.sin(Math.PI * t) * 0.7, t * 360));
  }

  lightWay() {
    const { pawns, winner, cols } = this.state;
    pawns[winner].trail.forEach(({ x, y }, i) => {
      const pane = this.panes[y * cols + x];
      pane.dataset.color = pawns[winner].color;
      pane.style.setProperty('--delay', `${hasMotion() ? i * WAY_DELAY : 0}ms`);
    });
  }

  finish() {
    const { winner } = this.state;
    this.lightWay();
    this.shine(true);
    this.pawns.forEach((pawn, i) => pawn.classList.toggle('out', i !== winner));
    if (!this.pawns[winner].querySelector('.crown')) this.pawns[winner].append(shape('path', { class: 'crown', d: CROWN }));
  }

  face() {
    this.side = this.options.side;
    this.window.setAttribute('transform', `rotate(${SIDES[this.side].quarter * 90} ${this.center.join(' ')})`);
  }

  async turn() {
    this.face();
  }

  /** Point of the board under the pointer, counted in cells from the top left corner */
  pointAt(event) {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(this.window.getScreenCTM().inverse());
    return { x: point.x / CELL, y: point.y / CELL };
  }
}

function placePawn(node, { x, y }, size = 1, angle = 0) {
  node.setAttribute('transform', `translate(${(x + 0.5) * CELL} ${(y + 0.5) * CELL}) rotate(${angle}) scale(${size})`);
}

/** @param size From 0 to 1: a new fence grows from its middle */
function placeFence(node, { o, x, y }, size = 1) {
  const [long, thick] = [194 * size, 16];
  const [cx, cy] = o === 'h' ? [(x + 1) * CELL, y * CELL] : [x * CELL, (y + 1) * CELL];
  const [width, height] = o === 'h' ? [long, thick] : [thick, long];
  for (const [key, value] of Object.entries({ x: cx - width / 2, y: cy - height / 2, width, height })) node.setAttribute(key, value);
}

function gem(color) {
  const facet = (i, name) => shape('polygon', { class: name, points: `0,0 ${HEXAGON[i]} ${HEXAGON[i + 1]}` });
  return shape('g', { class: 'gem', 'data-color': color }, shape('polygon', { points: HEXAGON.join(' ') }),
    facet(0, 'dark'), facet(2, 'light'), facet(4, 'bright'));
}
