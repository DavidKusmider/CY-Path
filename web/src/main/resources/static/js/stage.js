// Place of the page where a board is shown. The board can be replaced by another one at any moment, even during a game
import { settings } from './settings.js';
import { t } from './i18n.js';
import { toast } from './ui.js';

export class Stage {
  constructor(host, callbacks) {
    this.host = host;
    this.callbacks = callbacks;
    this.boards = {};
    this.board = null;
    this.state = null;
    this.mySide = 'bottom';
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
    const kind = settings.view === 'glass' ? 'glass' : 'toy';
    const board = await this.load(kind);
    if (kind !== (settings.view === 'glass' ? 'glass' : 'toy')) return; // The choice changed while the board was loading
    this.host.dataset.view = board === await this.boards.glass ? 'glass' : settings.view;
    const options = { above: settings.view === 'above', follow: settings.follow, mySide: this.mySide };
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
