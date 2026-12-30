// What the boards share: the order of the turns, the choice of a cell or a fence, and the side of each player.
// A board only adds how things are drawn

export const SIDES = {
  bottom: { quarter: 0, right: [1, 0], forward: [0, -1] },
  right: { quarter: 1, right: [0, -1], forward: [-1, 0] },
  top: { quarter: 2, right: [-1, 0], forward: [0, 1] },
  left: { quarter: 3, right: [0, 1], forward: [1, 0] },
};
const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const SEATS = ['near', 'right', 'far', 'left'];

export const ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const same = (a, b) => Boolean(a && b) && a.x === b.x && a.y === b.y && a.o === b.o;
export const hasMotion = () => document.documentElement.dataset.motion !== 'off' && !document.hidden;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Side of the board where a pawn started */
export const homeSide = pawn => OPPOSITE[pawn.goal];

export class BoardBase {
  /**
   * @param host Element of the page that holds the board
   * @param surface Element where this board draws
   */
  constructor(host, surface, { onPlay, onPoint, onTurn, onWin } = {}) {
    Object.assign(this, { host, surface, onPlay, onPoint, onTurn, onWin });
    this.state = null;
    this.tool = 'move';
    this.target = null;
    this.busy = true;
    this.side = 'bottom';
    this.options = { above: false, side: 'bottom', entrance: false, alive: false };
    this.tweens = new Set();
    this.queue = Promise.resolve();
    this.generation = 0;
    this.waiting = 0;
    host.append(surface);
    if (onPlay) this.listen();
  }

  // ---- State ----

  /** Show a state. States wait for each other, so that each turn is seen */
  show(state) {
    const { generation } = this;
    this.waiting++;
    // If something goes wrong in a turn, the next one draws the whole board again
    this.queue = this.queue.catch(() => { this.state = null; }).then(() => {
      this.waiting--;
      return generation === this.generation ? this.apply(state) : undefined;
    });
    return this.queue;
  }

  /** Forget the game, and the turns that are still waiting */
  clear() {
    this.cut();
    this.state = null;
  }

  /** Stop here, and forget the turns that are still waiting */
  cut() {
    this.generation++;
    this.target = null;
    this.busy = true;
    for (const tween of this.tweens) tween.end();
  }

  async apply(state) {
    const before = this.state;
    const { generation } = this;
    const isOld = () => generation !== this.generation;
    this.busy = true;
    this.setTarget(null);
    this.state = state;
    if (before?.id === state.id && before.round === state.round && state.version > before.version) {
      this.paint(); // The cells of the last player go down
      const moves = [];
      state.pawns.forEach((pawn, i) => {
        if (!same(pawn, before.pawns[i])) moves.push(this.hop(i, before.pawns[i], pawn));
      });
      for (const fence of state.fences) {
        if (!before.fences.some(other => same(other, fence))) moves.push(this.drop(fence));
      }
      await Promise.all(moves);
      if (isOld()) return;
      this.settle();
      if (state.winner >= 0) {
        this.paint();
        if (this.animates) this.onWin?.(state.winner);
        await this.celebrate(state.winner);
        if (isOld()) return;
        this.finish();
      } else {
        const turning = this.turn();
        this.onTurn?.(); // The names change place with the board
        await turning;
      }
      if (isOld()) return;
    } else {
      if (this.options.entrance && before?.cols === state.cols && before.rows === state.rows) {
        await this.change();
      } else {
        this.build(state);
        this.side = this.options.side;
        this.settle();
        this.face();
        if (this.options.entrance) await this.enter();
      }
      if (isOld()) return;
      if (state.winner >= 0) this.finish();
      this.repaint(); // The colors of the page may still be fading to the ones of this mode
    }
    this.busy = false;
    this.paint();
  }

  // ---- Movements ----

  /** A board that is late goes faster, for instance after a lost connection */
  get animates() {
    return hasMotion() && this.waiting < 2;
  }

  /** True for a board that moves even when nothing happens */
  get isAlive() {
    return false;
  }

  /** Put the pieces on an empty board */
  async enter() {}

  /** Replace the pieces by the ones of another game, on the same board */
  async change() {
    this.build(this.state);
    this.settle();
    this.turn();
  }

  /** How the board stays after a victory */
  finish() {}

  /** Run a movement. Without animations, only its end is shown */
  tween(time, step) {
    return new Promise(resolve => {
      if (!this.animates) {
        step(1);
        this.draw();
        resolve();
        return;
      }
      const tween = {
        start: performance.now(),
        run: now => {
          const t = clamp((now - tween.start) / time, 0, 1);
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

  /** Ask for a new picture. Nothing is drawn while nothing changes */
  draw() {
    this.frame ??= requestAnimationFrame(now => {
      this.frame = null;
      for (const tween of this.tweens) tween.run(now);
      if (this.state) this.render();
      if (this.tweens.size) this.draw();
      else if (this.isAlive) setTimeout(() => this.draw(), 25); // A slow camera doesn't need every picture
    });
  }

  // ---- Sides ----

  setOptions(options) {
    Object.assign(this.options, options);
    if (this.state && !this.busy) this.turn();
  }

  /** Where a player sits around the board on the screen: near, right, far or left */
  seatOf(pawn) {
    const steps = SIDES[homeSide(pawn)].quarter - SIDES[this.side].quarter;
    return SEATS[(steps + 4) % 4];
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
    if (target && same(target, this.target)) return;
    this.target = target;
    if (this.built) this.drawTarget(target);
    this.draw();
  }

  targetAt(event) {
    const point = this.pointAt(event);
    const { cols, rows } = this.state;
    if (!point || point.x < -0.5 || point.y < -0.5 || point.x > cols + 0.5 || point.y > rows + 0.5) return null;
    if (this.tool === 'move') {
      const cell = { x: Math.floor(point.x), y: Math.floor(point.y) };
      return this.isAllowed(cell) ? cell : null;
    }
    // The nearest line between two cells gives the direction of the fence, and the pointer is in its middle
    const lineX = clamp(Math.round(point.x), 1, cols - 1);
    const lineY = clamp(Math.round(point.y), 1, rows - 1);
    return Math.abs(point.x - lineX) < Math.abs(point.y - lineY)
      ? { o: 'v', x: lineX, y: clamp(Math.round(point.y - 1), 0, rows - 2) }
      : { o: 'h', x: clamp(Math.round(point.x - 1), 0, cols - 2), y: lineY };
  }

  listen() {
    const { surface } = this;
    surface.addEventListener('pointermove', event => {
      if (!this.canPlay || (event.pointerType !== 'mouse' && this.tool === 'move')) return;
      this.setTarget(this.targetAt(event));
      surface.style.cursor = this.target ? 'pointer' : '';
      if (event.pointerType !== 'mouse') this.onPoint?.(this.target);
    });
    surface.addEventListener('pointerleave', event => {
      if (event.pointerType === 'mouse') this.setTarget(null);
    });
    surface.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' || this.tool === 'move' || !this.canPlay) return;
      // A finger hides what it points at: it puts the fence down first, then a button confirms
      surface.setPointerCapture(event.pointerId);
      this.setTarget(this.targetAt(event));
      this.onPoint?.(this.target);
    });
    surface.addEventListener('click', event => {
      if (!this.canPlay || (event.pointerType && event.pointerType !== 'mouse' && this.tool === 'fence')) return;
      const target = this.targetAt(event);
      if (target) this.onPlay(target);
    });
  }

  /** Turn the fence that is shown around its middle */
  rotateTarget() {
    const target = this.target;
    if (!target?.o) return;
    const { cols, rows } = this.state;
    this.setTarget(target.o === 'h'
      ? { o: 'v', x: target.x + 1, y: clamp(target.y - 1, 0, rows - 2) }
      : { o: 'h', x: clamp(target.x - 1, 0, cols - 2), y: target.y + 1 });
    this.onPoint?.(this.target);
  }

  /** Move the choice with an arrow. "Up" is always the top of the screen */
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
    } else if (this.target) {
      const { o, x, y } = this.target;
      this.setTarget(o === 'h'
        ? { o, x: clamp(x + dx, 0, cols - 2), y: clamp(y + dy, 1, rows - 1) }
        : { o, x: clamp(x + dx, 1, cols - 1), y: clamp(y + dy, 0, rows - 2) });
    } else {
      this.setTarget({ o: 'h', x: Math.min(cols - 2, pawn.x), y: clamp(pawn.y, 1, rows - 1) });
    }
    this.onPoint?.(this.target);
  }
}
