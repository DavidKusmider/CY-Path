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

export function button(text, action, { quiet = false, pressed } = {}) {
  const node = element('button', { type: 'button', className: quiet ? 'toy quiet' : 'toy', textContent: text, onclick: action });
  if (pressed !== undefined) node.setAttribute('aria-pressed', pressed);
  return node;
}

/** Replace the buttons of a group. The one that had the focus keeps it */
export function replaceButtons(group, list) {
  const index = [...group.children].indexOf(document.activeElement);
  const text = document.activeElement?.textContent;
  group.replaceChildren(...list);
  if (index >= 0) (list.find(node => node.textContent === text) ?? list[index])?.focus();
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

export function renderPlayers(game, board, roleOf = () => null) {
  $('players').replaceChildren(...game.pawns.map((pawn, index) => {
    const pieces = element('span', { className: 'pieces' });
    pieces.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < Math.max(pawn.maxFences, pawn.fences); i++) pieces.append(element('i', { className: i < pawn.fences ? '' : 'used' }));
    const role = roleOf(index);
    const item = element('li', { className: 'player' }, element('strong', { textContent: pawnName(game, index) }));
    if (role) item.append(element('span', { textContent: role }));
    item.append(
      element('span', { textContent: pawn.steps ? t('player.steps', { count: pawn.steps }) : t('player.arrived') }),
      element('span', { textContent: t('player.fences', { count: pawn.fences }) }), pieces);
    item.dataset.color = pawn.color;
    item.dataset.seat = board?.state ? board.seatOf(pawn) : ['near', 'far', 'left', 'right'][index];
    if (index === (game.winner >= 0 ? game.winner : game.current)) item.dataset.current = '';
    return item;
  }));
}
