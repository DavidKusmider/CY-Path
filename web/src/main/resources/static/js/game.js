// A game: what the server says is drawn, and what the player does is sent
import { api } from './api.js';
import { homeSide } from './board-base.js';
import { forgetGame, rememberGame } from './home.js';
import { t } from './i18n.js';
import { store } from './settings.js';
import { myNameInput } from './setup.js';
import { Stage } from './stage.js';
import { celebrate, stopParty } from './party.js';
import { $, attempt, button, cellName, element, go, openMissing, openScreen, pawnName, refreshScreen, renderLog, renderPlayers, replaceButtons, setMode, toast, writeTurn } from './ui.js';

export const stage = new Stage($('game-board'), { onPlay: play, onPoint: point, onTurn: refreshScreen, onWin: win });

let game = null;
let events = null;
let visit = 0; // Grows each time a game is opened or left: a late answer for another one is ignored
let sending = false;
let deadline = null;
let nameField = null;

export const currentGame = () => game;

// ---- Opening ----

export async function openGame(id) {
  openScreen('game', document.documentElement.dataset.mode, { leave, refresh: render });
  const current = ++visit;
  let state;
  try {
    state = await api.get(id);
  } catch (error) {
    if (current !== visit) return;
    if (error.status === 404) forgetGame(id);
    openMissing(error);
    return;
  }
  if (current !== visit) return;
  receive(state);
  listen(id, current);
}

function leave() {
  visit++;
  events?.close();
  events = null;
  game = null;
  deadline = null;
  nameField = null;
  stopParty();
  stage.clear();
  $('turn').textContent = '';
  $('clock').hidden = true;
  $('players').replaceChildren();
  $('log').replaceChildren();
  $('acts').replaceChildren();
}

/** The server sends each change: the turns of the others, the timer, and who is here */
function listen(id, current) {
  events = api.events(id);
  let lost;
  events.addEventListener('open', () => {
    clearTimeout(lost);
    if (lost) {
      $('toast').hidden = true;
      api.version(); // The server may have been updated
    }
    lost = undefined;
  });
  events.addEventListener('game', event => {
    if (current === visit) receive(JSON.parse(event.data));
  });
  events.addEventListener('error', () => {
    if (current !== visit) return;
    lost ??= setTimeout(() => toast(t('lost'), true), 2500);
    if (events.readyState === EventSource.CLOSED) setTimeout(() => reconnect(id, current), 3000);
  });
}

async function reconnect(id, current) {
  if (current !== visit) return;
  try {
    await api.get(id);
    if (current === visit) listen(id, current);
  } catch (error) {
    if (current !== visit) return;
    if (error.status === 404) openMissing(error);
    else setTimeout(() => reconnect(id, current), 3000);
  }
}

async function receive(state) {
  if (game && state.version < game.version) return;
  const before = game;
  const isNew = !before || state.version > before.version;
  game = state;
  deadline = state.remaining === null ? null : performance.now() + state.remaining;
  if (!isNew) {
    render(); // Only the timer or the players who are here changed
    return;
  }
  setMode(state.mode);
  if (state.you.length) {
    if (state.winner < 0) store.set('game', state.id);
    else if (store.get('game') === state.id) store.remove('game');
    if (state.winner >= 0) rememberGame(state);
  }
  if (before && state.last.at(-1)?.turn.type === 'TIMEOUT') toast(t('turn.timeout', { name: pawnName(before, before.current) }));
  if (state.winner < 0) stopParty();
  if (!before) stage.turned = null;
  stage.sit(isLocal() || !state.you.length ? 'bottom' : homeSide(state.pawns[state.you[0]]));
  if (stage.board && (!before || state.current !== before.current || state.round !== before.round)) stage.board.tool = 'move';
  render();
  await stage.show(state);
  if (game === state) render();
}

// ---- What is shown ----

const isLocal = () => game.mode === 'two' || game.mode === 'four';
const isMyTurn = () => game.winner < 0 && !game.missing && game.you.includes(game.current);
const isMe = index => !isLocal() && game.you.includes(index);

function turnText() {
  const { winner, missing, current, you } = game;
  if (winner >= 0) return isMe(winner) ? t('turn.youwin') : t('turn.wins', { name: pawnName(game, winner) });
  if (missing) return t(you.length ? 'turn.invite' : 'turn.invited');
  const name = pawnName(game, current);
  if (isLocal() && you.length) return t('turn.local', { name });
  if (isMyTurn()) return t('turn.you');
  if (game.away.includes(current)) return t('turn.away', { name });
  return t(game.mode === 'cpu' ? 'turn.computer' : 'turn.other', { name });
}

export function render() {
  if (!game) return;
  const text = turnText();
  writeTurn(text, game, game.missing ? undefined : game.winner >= 0 ? game.winner : game.current);
  document.title = `${text} | CY Path`;
  $('save').hidden = game.winner >= 0 || !game.you.length || game.missing > 0;
  $('game-board').classList.toggle('placing', stage.board?.tool === 'fence');
  drawPlayers();
  renderLog(game, game.last);
  drawActions();
  drawClock();
}

/** The pawn has just arrived on the board. A player who lost sees the winner, but no confetti */
function win(winner) {
  const lost = game && !isLocal() && game.you.length && !isMe(winner);
  const text = game && isMe(winner) ? t('turn.youwin') : t('turn.wins', { name: pawnName(stage.state, winner) });
  celebrate(text, stage.state.pawns[winner].color, !lost);
}

function drawPlayers() {
  renderPlayers(game, stage.board, index => {
    if (game.away.includes(index) && !isMe(index)) return t('player.away');
    return isMe(index) ? t('player.you') : null;
  });
}

function drawClock() {
  const isUsed = game.seconds > 0 && game.winner < 0 && !game.missing;
  $('clock').hidden = !isUsed;
  if (!isUsed) return;
  if (deadline === null) {
    $('clock').classList.remove('late');
    $('clock').textContent = isMyTurn() ? t('clock.stopped') : '';
    $('clock').hidden = !isMyTurn();
    return;
  }
  const left = Math.min(game.seconds, Math.max(0, Math.ceil((deadline - performance.now()) / 1000)));
  $('clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  $('clock').classList.toggle('late', left <= 10);
}
setInterval(() => { if (game && deadline !== null) drawClock(); }, 250);

function drawActions() {
  const list = [];
  const { board } = stage;
  if (game.winner >= 0) {
    if (game.you.length) list.push(button(t('act.again'), () => send(() => api.rematch(game.id))));
    list.push(button(t('act.replay'), () => go(`/game/${game.id}/replay/${game.round}`), { quiet: true }));
  } else if (game.missing) {
    list.push(...(game.you.length ? invitation() : answer()));
  } else if (isMyTurn()) {
    const tool = board?.tool ?? 'move';
    list.push(button(t('act.move'), () => setTool('move'), { quiet: tool !== 'move', pressed: tool === 'move', picture: 'pawn' }));
    if (game.pawns[game.current].fences) {
      list.push(button(t('act.fence'), () => setTool('fence'), { quiet: tool !== 'fence', pressed: tool === 'fence', picture: 'icon-fence', count: game.pawns[game.current].fences }));
    }
    if (!game.moves.length) list.push(button(t('act.skip'), () => send(() => api.skip(game.id))));
    if (tool === 'fence' && board.target?.o && matchMedia('(pointer: coarse)').matches) {
      const confirm = button(t('act.put'), () => play(board.target));
      confirm.disabled = !board.isAllowed(board.target);
      list.push(button(t('act.turn'), () => board.rotateTarget(), { quiet: true }), confirm);
    }
  } else if (!game.you.length) {
    list.push(element('p', { textContent: t('watching') }));
  }
  replaceButtons($('acts'), list);
}

function invitation() {
  const link = element('input', { readOnly: true, value: location.href, onfocus: () => link.select() });
  link.setAttribute('aria-label', t('invite.link'));
  const isLocalAddress = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  return [
    element('p', { textContent: `${t('invite.text', { count: game.missing })} ${isLocalAddress ? t('invite.local') : ''}` }),
    link, button(t('act.copy'), () => copy(link)),
  ];
}

function answer() {
  nameField ??= myNameInput(); // Kept, so that a name being typed isn't lost when another player comes
  return [nameField, button(t('act.join'), () => send(() => api.join(game.id, nameField.value)))];
}

async function copy(input) {
  try {
    await navigator.clipboard.writeText(input.value);
    toast(t('copied'));
  } catch {
    input.select(); // Without HTTPS the browser refuses: the link is selected, ready to copy
    toast(t('copy.manual'));
  }
}

// ---- What the player does ----

export function setTool(tool) {
  if (!game || !stage.board || !isMyTurn() || (tool === 'fence' && !game.pawns[game.current].fences)) return;
  stage.board.setTool(tool);
  render();
}

/** Say what is chosen, for the keyboard and the screen readers */
function point(target) {
  if (!target) return;
  const cell = cellName(target);
  const text = target.o ? t(`say.${target.o}`, { cell }) : t('say.cell', { cell });
  $('spoken').textContent = target.o && !stage.board.isAllowed(target) ? t('say.refused', { fence: text }) : text;
  drawActions();
}

export function play(target) {
  if (!target || !game || !stage.board.canPlay) return;
  const { id } = game;
  send(() => (target.o ? api.fence(id, target) : api.move(id, target)));
}

/** Send an action, one at a time */
async function send(action) {
  if (sending) return;
  sending = true;
  const current = visit;
  try {
    await attempt(async () => {
      const state = await action();
      if (current === visit) receive(state);
    });
  } finally {
    sending = false;
  }
}

$('save').addEventListener('click', () => attempt(async () => {
  const url = URL.createObjectURL(await api.save(game.id));
  element('a', { href: url, download: 'cy-path.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}));
