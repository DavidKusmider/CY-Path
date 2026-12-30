// Place of the page where a board is shown. The board can be replaced by another one at any moment, even during a game
import { SIDES, homeSide } from './board-base.js';
import { setSetting, settings } from './settings.js';
import { t } from './i18n.js';
import { toast } from './ui.js';

export class Stage {
  /**
   * @param fixed Options of the board, for a stage that doesn't follow the choice of the player
   */
  constructor(host, callbacks, fixed) {
    this.host = host;
    this.callbacks = callbacks;
    this.fixed = fixed;
    this.boards = {};
    this.board = null;
    this.state = null;
    this.mySide = 'bottom';
    this.turned = null;
  }

  get view() {
    return this.fixed ? 'toy' : settings.view;
  }

  /** Only the toy box turns. The other views keep the player of this browser at the bottom */
  get options() {
    return { above: this.view === 'above', side: (this.view === 'toy' && this.turned) || this.mySide, ...this.fixed };
  }

  /** Put a player of this browser at the bottom */
  sit(side) {
    if (side === this.mySide) return;
    this.mySide = side;
    this.turned = null;
    if (this.board) Object.assign(this.board.options, this.options);
  }

  /** See the toy box from the side of a player, or of the next one around the board */
  turn(side) {
    if (!this.state) return;
    const { quarter } = SIDES[this.options.side];
    const sides = this.state.pawns.map(homeSide).sort((a, b) => (SIDES[a].quarter - quarter + 3) % 4 - (SIDES[b].quarter - quarter + 3) % 4);
    this.turned = side ?? sides[0];
    this.board?.setOptions(this.options);
  }

  /** Load a board the first time it's used. The 3D library is only downloaded for the toy box */
  load(kind) {
    this.boards[kind] ??= (async () => {
      if (kind === 'glass') {
        const { GlassBoard } = await import('./board-glass.js');
        return new GlassBoard(this.host, this.callbacks);
      }
      try {
        const { ToyBoard } = await import('./board-toy.js');
        return new ToyBoard(this.host, this.callbacks);
      } catch (error) {
        console.warn(error);
        toast(t('no3d'));
        return this.load('glass');
      }
    })();
    return this.boards[kind];
  }

  /** Use the board and the camera that the player chose */
  async update() {
    const kind = this.view === 'glass' ? 'glass' : 'toy';
    const board = await this.load(kind);
    if (kind !== (this.view === 'glass' ? 'glass' : 'toy')) return; // The choice changed while the board was loading
    this.host.dataset.view = board === await this.boards.glass ? 'glass' : this.view;
    if (this.host.dataset.view === 'glass' && settings.view !== 'glass') setSetting('view', 'glass'); // No 3D here: the buttons say it too
    const { options } = this;
    if (board === this.board) {
      board.setOptions(options);
      return;
    }
    const old = this.board;
    this.board = board;
    Object.assign(board.options, options);
    if (old) {
      board.tool = old.tool;
      old.clear();
      old.surface.toggleAttribute('hidden', true);
    }
    board.surface.toggleAttribute('hidden', false);
    if (this.state) await board.show(this.state);
  }

  async show(state) {
    this.state = state;
    if (this.board) {
      await this.board.show(state);
      return;
    }
    await (this.loading ??= this.update()); // It shows the last state
    await this.board.queue;
  }

  /** Stop the game that is shown, but keep its pieces until the next one */
  cut() {
    this.board?.cut();
  }

  clear() {
    this.state = null;
    this.board?.clear();
  }

  paint() {
    this.board?.paint();
  }

  repaint() {
    this.board?.repaint();
  }
}
