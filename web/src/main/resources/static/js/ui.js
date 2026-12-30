// Small tools shared by the screens
import { t } from './i18n.js';

export const $ = id => document.getElementById(id);
export const wait = time => new Promise(resolve => { setTimeout(resolve, time); });
const root = document.documentElement;

export function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const SVG = 'http://www.w3.org/2000/svg';

/** Drawing of index.html */
export function icon(name, viewBox = '0 0 20 20') {
  const svg = document.createElementNS(SVG, 'svg');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#${name}`);
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}
function pawnIcon(isRobot) {
  const svg = icon(isRobot ? 'robot' : 'pawn', '0 0 18 42');
  svg.classList.add('pawn');
  return svg;
}

/**
 * @param picture Name of a drawing shown before the text
 * @param short True to show only the drawing. The text is still read aloud
 * @param count Number shown after the text
 */
export function button(text, action, { quiet = false, pressed, picture, short = false, count } = {}) {
  const node = element('button', { type: 'button', className: quiet ? 'toy quiet' : 'toy', onclick: action });
  if (picture) node.append(picture === 'pawn' ? pawnIcon() : icon(picture));
  if (short) node.title = node.ariaLabel = text;
  else node.append(element('span', { textContent: text }));
  if (count !== undefined) node.append(element('em', { textContent: count, ariaHidden: 'true' }));
  if (pressed !== undefined) node.setAttribute('aria-pressed', pressed);
  return node;
}

/** Replace the buttons of a group. The one that had the focus keeps it */
export function replaceButtons(group, list) {
  const nameOf = node => node?.title || node?.querySelector('span')?.textContent;
  const index = [...group.children].indexOf(document.activeElement);
  const name = nameOf(document.activeElement);
  group.replaceChildren(...list);
  if (index >= 0) (list.find(node => nameOf(node) === name) ?? list[index])?.focus();
}

// ---- Screens ----

let current = { leave() {}, refresh() {} };

/** Show a screen. Its "leave" stops what it started, and its "refresh" writes its texts again in another language */
export function openScreen(name, mode, { leave = () => {}, refresh = () => {} } = {}) {
  current.leave();
  current = { leave, refresh };
  for (const screen of ['home', 'game', 'missing']) $(screen).hidden = screen !== name;
  setMode(mode);
  $('toast').hidden = true;
  $('setup').close();
}

export const refreshScreen = () => current.refresh();

const modeListeners = [];
export const onMode = listener => modeListeners.push(listener);

/** The mode gives its colors to the whole page */
export function setMode(mode) {
  if (root.dataset.mode === mode) return;
  root.dataset.mode = mode;
  modeListeners.forEach(listener => listener());
}

let openRoute;
export const onRoute = listener => { openRoute = listener; };

export function go(path) {
  history.pushState(null, '', path);
  scrollTo(0, 0);
  openRoute();
}

export function openMissing(error) {
  const render = () => {
    $('missing-title').textContent = t(error.status === 404 ? 'missing.gone' : 'missing.other');
    $('missing-text').textContent = error.text;
    document.title = `${$('missing-title').textContent} | CY Path`;
  };
  openScreen('missing', 'home', { refresh: render });
  render();
}

// ---- Messages ----

let toastTimer;
export function toast(text, stay = false) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  if (!stay) toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
}

/** Do something that the server can refuse, and say why */
export async function attempt(action) {
  try {
    await action();
  } catch (error) {
    if (error.text === undefined) throw error;
    toast(error.text);
  }
}

// ---- Players ----

/** The computer has no name in the answer of the server: it's a different machine for each level */
export function pawnName(game, index) {
  const pawn = game.pawns[index];
  return pawn.name ?? t(game.mode === 'cpu' ? `bot.${game.level}` : 'player.free');
}

export function cellName({ x, y }) {
  return `${String.fromCharCode(65 + x)}${y + 1}`;
}

/** Write who plays, with the name in the color of the pawn */
export function writeTurn(text, game, index) {
  const title = $('turn');
  const name = index === undefined ? '' : pawnName(game, index);
  const start = name ? text.indexOf(name) : -1;
  title.dataset.color = index === undefined ? '' : game.pawns[index].color;
  if (title.textContent === text) return; // It would be read aloud again
  if (start < 0) title.replaceChildren(index === undefined ? text : element('b', { textContent: text }));
  else title.replaceChildren(text.slice(0, start), element('b', { textContent: name }), text.slice(start + name.length));
}

/** A lane of the race: the pawn runs to its flag */
function lane(length) {
  const track = element('div', { className: 'track', ariaHidden: 'true' });
  for (let i = 0; i <= length; i++) track.append(element('i'));
  const token = element('span', { className: 'token' });
  track.append(token, icon('icon-flag'));
  return element('li', { className: 'player' },
    element('strong'), element('span', { className: 'role' }), element('span', { className: 'steps' }), track,
    element('div', { className: 'pieces', ariaHidden: 'true' }), element('span', { className: 'left' }));
}

export function renderPlayers(game, board, roleOf = () => null) {
  const list = $('players');
  while (list.children.length > game.pawns.length) list.lastChild.remove();
  game.pawns.forEach((pawn, index) => {
    const length = (pawn.goal === 'top' || pawn.goal === 'bottom' ? game.rows : game.cols) - 1;
    // The lanes stay in the page, so that a pawn is seen going forward
    const item = list.children[index] ?? list.appendChild(lane(length));
    const at = Math.min(length, Math.max(0, length - pawn.steps));
    const [name, role, steps, track, pieces, left] = item.children;
    name.textContent = pawnName(game, index);
    role.textContent = roleOf(index) ?? '';
    steps.textContent = pawn.steps ? t('player.steps', { count: pawn.steps }) : t('player.arrived');
    left.textContent = t('player.fences', { count: pawn.fences });
    track.style.setProperty('--at', (at + 0.5) / (length + 1));
    track.querySelectorAll('i').forEach((cell, i) => cell.classList.toggle('done', i <= at && at > 0));
    const isRobot = game.mode === 'cpu' && pawn.name === null;
    if (!track.querySelector('.token svg')) track.querySelector('.token').append(pawnIcon(isRobot));
    track.querySelector('.token use').setAttribute('href', isRobot ? '#robot' : '#pawn');
    pieces.replaceChildren(...Array.from({ length: Math.max(pawn.maxFences, pawn.fences) }, (_, i) => element('i', { className: i < pawn.fences ? '' : 'used' })));
    item.dataset.color = pawn.color;
    item.dataset.seat = board?.state ? board.seatOf(pawn) : ['near', 'far', 'left', 'right'][index];
    item.toggleAttribute('data-current', index === (game.winner >= 0 ? game.winner : game.current));
    item.toggleAttribute('data-winner', index === game.winner);
  });
}

/** @param last List of the last turns, with the index of the pawn that played each one */
export function renderLog(game, last) {
  $('log').replaceChildren(...last.map(({ pawn, turn }) => {
    const item = element('li', {}, element('span', { className: 'hidden', textContent: `${pawnName(game, pawn)} ` }), t(`log.${turn.type.toLowerCase()}`, { cell: cellName(turn) }));
    item.dataset.color = game.pawns[pawn].color;
    return item;
  }));
}
