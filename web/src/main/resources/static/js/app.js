// Screens of the site: main menu, game, and the messages around them
import { api } from './api.js';
import { demoStates } from './demo.js';

const $ = id => document.getElementById(id);
const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const wait = time => new Promise(resolve => { setTimeout(resolve, time); });

const store = {
  get: key => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* Private window: nothing is kept */ } },
  remove: key => { try { localStorage.removeItem(key); } catch { /* Same */ } },
};

let Board; // Loaded with the 3D library, so that the menu is shown without waiting for it
let homeBoard;
let gameBoard;
let game = null;
let events = null;
let visit = 0; // Grows at each change of screen: a late answer for another screen is ignored
let sending = false;

// ---- Screens ----

function showScreen(name, mode) {
  visit++;
  events?.close();
  events = null;
  game = null;
  gameBoard?.clear();
  homeBoard?.clear();
  for (const screen of ['home', 'game', 'missing']) $(screen).hidden = screen !== name;
  setMode(mode);
  $('toast').hidden = true;
  $('levels').close();
}

function setMode(mode) {
  if (root.dataset.mode === mode) return;
  root.dataset.mode = mode;
  homeBoard?.repaint();
  gameBoard?.repaint();
}

function setTheme(theme) {
  root.dataset.theme = theme;
  for (const button of document.querySelectorAll('[data-action="theme"]')) {
    button.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
  }
  homeBoard?.paint();
  gameBoard?.paint();
}

async function route() {
  const id = location.pathname.match(/^\/game\/([^/]+)$/)?.[1];
  if (id) await openGame(decodeURIComponent(id));
  else openHome();
}

function go(path) {
  history.pushState(null, '', path);
  scrollTo(0, 0);
  route();
}

async function loadBoard() {
  try {
    ({ Board } = await import('./board.js'));
    return true;
  } catch {
    return false;
  }
}

// ---- Main menu ----

async function openHome() {
  showScreen('home', 'home');
  document.title = 'CY Path';
  const last = store.get('game');
  $('continue').hidden = !last;
  if (last) $('continue').href = `/game/${last}`;
  const current = visit;
  if (!await loadBoard() || current !== visit) return;
  try {
    homeBoard ??= new Board($('home-board'));
  } catch {
    $('home-board').hidden = true; // No 3D: the menu still works
    return;
  }
  const states = [...demoStates()];
  if (reducedMotion.matches) {
    homeBoard.show(states.at(-1));
    return;
  }
  while (current === visit) {
    for (const state of states) {
      await homeBoard.show(state);
      await wait(state === states.at(-1) ? 5000 : 650);
      while (document.hidden && current === visit) await wait(500);
      if (current !== visit) return;
    }
    homeBoard.clear();
  }
}

async function start(mode, level) {
  await attempt(async () => {
    const state = await api.create(mode, level);
    go(`/game/${state.id}`);
  });
}

async function loadFile(file) {
  if (!file) return;
  if (file.size > 100_000) {
    toast('This file is too big to be a CY Path save.');
    return;
  }
  await attempt(async () => {
    const state = await api.load(await file.text());
    go(`/game/${state.id}`);
  });
}

// ---- Game ----

async function openGame(id) {
  showScreen('game', root.dataset.mode);
  const current = visit;
  $('turn').textContent = '';
  $('players').replaceChildren();
  $('acts').replaceChildren();
  let state;
  try {
    [state] = await Promise.all([api.get(id), loadBoard()]);
  } catch (error) {
    if (current !== visit) return;
    if (store.get('game') === id) store.remove('game');
    openMissing(error.status === 404 ? 'This game is over' : 'The game can’t be opened', error.message);
    return;
  }
  if (current !== visit) return;
  try {
    gameBoard ??= new Board($('game-board'), { onPlay: play, onPoint: point });
  } catch {
    openMissing('This browser can’t draw the board', 'The board is in 3D and needs WebGL. Turn on hardware acceleration in the settings of the browser, or try another one.');
    return;
  }
  gameBoard.tool = 'move';
  gameBoard.onTurn = renderPlayers;
  const alone = state.mode === 'two' || state.mode === 'four';
  document.querySelector('[data-action="follow"]').hidden = alone || !state.you.length;
  receive(state);
  if (!alone) listen(id, current);
}

function openMissing(title, text) {
  showScreen('missing', 'home');
  document.title = `${title} | CY Path`;
  $('missing-title').textContent = title;
  $('missing-text').textContent = text;
}

/** The server sends the turns of the computer and of the friend */
function listen(id, current) {
  events = api.events(id);
  let lost;
  events.addEventListener('open', () => {
    clearTimeout(lost);
    if (lost) $('toast').hidden = true;
    lost = undefined;
  });
  events.addEventListener('game', event => {
    if (current === visit) receive(JSON.parse(event.data));
  });
  events.addEventListener('error', () => {
    if (current !== visit) return;
    lost ??= setTimeout(() => toast('Connection lost. Trying again…', true), 2500);
    if (events?.readyState === EventSource.CLOSED) {
      setTimeout(async () => {
        if (current !== visit) return;
        try {
          await api.get(id);
          if (current === visit) listen(id, current);
        } catch (error) {
          if (current === visit && error.status === 404) openMissing('This game is over', error.message);
          else if (current === visit) events.dispatchEvent(new Event('error'));
        }
      }, 3000);
    }
  });
}

async function receive(state) {
  if (game && state.version < game.version) return;
  const isNew = !game || state.version > game.version;
  const newTurn = !game || state.current !== game.current || state.round !== game.round;
  game = state;
  if (!isNew) {
    render(); // Only the presence of the friend changed
    return;
  }
  setMode(state.mode);
  if (state.winner >= 0 || !state.you.length) store.remove('game');
  else store.set('game', state.id);
  if (newTurn) gameBoard.tool = 'move';
  gameBoard.fixedSide = fixedSide();
  render();
  await gameBoard.show(state);
  if (game === state) render();
}

const isAlone = () => game.mode === 'two' || game.mode === 'four';
const isMyTurn = () => game.winner < 0 && !game.waiting && game.you.includes(game.current);
const colorName = index => game.pawns[index].color.replace(/^./, letter => letter.toUpperCase());

function playerName(index) {
  if (isAlone() || !game.you.length) return colorName(index);
  if (game.you.includes(index)) return 'You';
  return game.mode === 'cpu' ? 'Computer' : 'Your friend';
}

/** With "Stay on my side", the board doesn't turn for the other player */
function fixedSide() {
  if (isAlone() || !game.you.length || store.get('follow') !== 'no') return null;
  return { top: 'bottom', bottom: 'top' }[game.pawns[game.you[0]].goal];
}

function turnText() {
  const { winner, waiting, current, mode } = game;
  if (winner >= 0) return playerName(winner) === 'You' ? 'You win!' : `${playerName(winner)} wins!`;
  if (waiting) return game.you.length ? 'Invite your friend' : 'A friend invites you to play';
  if (isAlone()) return `${colorName(current)}, your turn`;
  if (!game.you.length) return `${colorName(current)} plays`;
  if (isMyTurn()) return 'Your turn';
  if (mode === 'net' && game.away) return 'Your friend is disconnected';
  return mode === 'cpu' ? 'The computer is thinking' : 'Your friend is playing';
}

function render() {
  const text = turnText();
  if ($('turn').textContent !== text) $('turn').textContent = text;
  document.title = `${text} | CY Path`;
  renderPlayers();
  renderActions();
  $('game-board').classList.toggle('placing', gameBoard.tool === 'fence');
  $('game-board').classList.toggle('above', gameBoard.above);
  document.querySelector('[data-action="save"]').hidden = game.winner >= 0 || !game.you.length || game.waiting;
  const follow = document.querySelector('[data-action="follow"]');
  follow.setAttribute('aria-pressed', store.get('follow') === 'no');
}

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function renderPlayers() {
  if (!game) return;
  $('players').replaceChildren(...game.pawns.map((pawn, index) => {
    const pieces = element('div', { className: 'pieces' });
    pieces.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < Math.max(pawn.maxFences, pawn.fences); i++) pieces.append(element('i', { className: i < pawn.fences ? '' : 'used' }));
    const item = element('li', { className: 'player' },
      element('strong', { textContent: playerName(index) }),
      element('span', { textContent: pawn.steps ? `${plural(pawn.steps, 'step')} to go` : 'Arrived' }),
      element('span', { textContent: `${plural(pawn.fences, 'fence')} left` }),
      element('span', {}, pieces));
    item.dataset.color = pawn.color;
    item.dataset.seat = gameBoard.state ? gameBoard.seatOf(pawn) : ['near', 'far', 'left', 'right'][index];
    if (index === (game.winner >= 0 ? game.winner : game.current)) item.dataset.current = '';
    return item;
  }));
}

function button(text, action, { quiet = false, pressed } = {}) {
  const node = element('button', { type: 'button', className: quiet ? 'toy quiet' : 'toy', textContent: text, onclick: action });
  if (pressed !== undefined) node.setAttribute('aria-pressed', pressed);
  return node;
}

function renderActions() {
  const list = [];
  const focused = document.activeElement?.closest('#acts') ? document.activeElement.textContent : null;
  if (game.winner >= 0) {
    if (game.you.length) list.push(button('Play again', rematch));
    list.push(button('Main menu', () => go('/'), { quiet: true }));
  } else if (game.waiting && game.you.length) {
    const link = element('input', { readOnly: true, value: location.href, onfocus: () => link.select() });
    link.setAttribute('aria-label', 'Link for your friend');
    list.push(element('p', {
      textContent: ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
        ? 'Send this link to your friend. This address only works on this computer.'
        : 'Send this link to your friend. The game starts when they open it.',
    }), link, button('Copy the link', () => copy(link)));
  } else if (game.waiting) {
    list.push(button('Join the game', join));
  } else if (isMyTurn()) {
    const { tool, target } = gameBoard;
    const pawn = game.pawns[game.current];
    list.push(button('Move', () => setTool('move'), { quiet: tool !== 'move', pressed: tool === 'move' }));
    if (pawn.fences) list.push(button('Place a fence', () => setTool('fence'), { quiet: tool !== 'fence', pressed: tool === 'fence' }));
    if (!game.moves.length) list.push(button('Skip my turn', () => send(() => api.skip(game.id))));
    if (tool === 'fence' && target?.o && matchMedia('(pointer: coarse)').matches) {
      list.push(button('Turn it', () => gameBoard.rotateTarget(), { quiet: true }));
      const confirm = button('Put it here', () => play(gameBoard.target));
      confirm.disabled = !gameBoard.isAllowed(target);
      list.push(confirm);
    }
  } else if (!game.you.length) {
    list.push(element('p', { textContent: 'You are watching this game.' }));
  }
  $('acts').replaceChildren(...list);
  if (focused) list.find(node => node.textContent === focused)?.focus();
}

function setTool(tool) {
  if (!isMyTurn() || (tool === 'fence' && !game.pawns[game.current].fences)) return;
  gameBoard.setTool(tool);
  render();
}

/** Say what is chosen, for the keyboard and the screen readers */
function point(target) {
  if (!target) return;
  const name = `${String.fromCharCode(65 + target.x)}${target.y + 1}`;
  $('spoken').textContent = target.o
    ? `${target.o === 'h' ? 'Horizontal' : 'Vertical'} fence at ${name}${gameBoard.isAllowed(target) ? '' : ', not allowed'}`
    : `Cell ${name}`;
  renderActions();
}

function play(target) {
  if (!target || !gameBoard.canPlay) return;
  const { id } = game;
  send(() => (target.o ? api.fence(id, target) : api.move(id, target)));
}

/** Send an action, one at a time */
async function send(action) {
  if (sending) return;
  sending = true;
  const current = visit;
  await attempt(async () => {
    const state = await action();
    if (current === visit) receive(state);
  });
  sending = false;
}

const rematch = () => send(() => api.rematch(game.id));
const join = () => send(async () => {
  const state = await api.join(game.id);
  document.querySelector('[data-action="follow"]').hidden = false;
  return state;
});

async function save() {
  await attempt(async () => {
    const url = URL.createObjectURL(await api.save(game.id));
    element('a', { href: url, download: 'cy-path.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
}

async function copy(input) {
  try {
    await navigator.clipboard.writeText(input.value);
    toast('Link copied');
  } catch {
    input.select(); // Without HTTPS the browser refuses: the link is selected, ready to copy
    toast('Press Ctrl+C to copy the link');
  }
}

// ---- Messages ----

let toastTimer;
function toast(text, stay = false) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  if (!stay) toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
}

async function attempt(action) {
  try {
    await action();
  } catch (error) {
    toast(error.message);
  }
}

// ---- Events ----

const actions = {
  theme: () => {
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    store.set('theme', theme);
    setTheme(theme);
  },
  above: () => {
    const above = !gameBoard.above;
    $('game-board').classList.toggle('above', above);
    gameBoard.look({ above });
    document.querySelector('[data-action="above"]').setAttribute('aria-pressed', above);
  },
  follow: () => {
    store.set('follow', store.get('follow') === 'no' ? 'yes' : 'no');
    gameBoard.look({ fixedSide: fixedSide() });
    render();
  },
  save,
  menu: () => go('/'),
  close: () => $('levels').close(),
};

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action], [data-start], [data-level], #continue');
  if (!target || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const { action, start: mode, level } = target.dataset;
  if (target.tagName === 'A') event.preventDefault();
  if (target.id === 'continue') go(target.getAttribute('href'));
  else if (action && (action === 'theme' || action === 'close' || action === 'menu' || game)) actions[action]();
  else if (level) start('cpu', level);
  else if (mode === 'cpu') $('levels').showModal();
  else if (mode === 'load') $('file').click();
  else if (mode) start(mode);
});

$('file').addEventListener('change', async () => {
  const [file] = $('file').files;
  await loadFile(file);
  $('file').value = '';
});

// The menu takes the colors of the mode under the pointer
for (const node of document.querySelectorAll('.modes [data-start]')) {
  for (const type of ['pointerenter', 'focus']) node.addEventListener(type, () => { if (!$('home').hidden) setMode(node.dataset.mode); });
  for (const type of ['pointerleave', 'blur']) node.addEventListener(type, () => { if (!$('home').hidden && !$('levels').open) setMode('home'); });
}
$('levels').addEventListener('close', () => { if (!$('home').hidden) setMode('home'); });

document.addEventListener('keydown', event => {
  if (!game || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input')) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key.startsWith('Arrow')) {
    event.preventDefault();
    // Otherwise Enter would press the last button again instead of playing
    $('game-board').focus({ preventScroll: true });
    gameBoard.step(key);
  } else if (key === 'Enter' && gameBoard.target && !event.target.closest('button, a')) {
    play(gameBoard.target);
  } else if (key === 'r') {
    gameBoard.rotateTarget();
  } else if (key === 'f' || key === 'm') {
    setTool(key === 'f' ? 'fence' : 'move');
  } else if (key === 'v') {
    actions.above();
  }
});

addEventListener('popstate', route);
setTheme(root.dataset.theme);
route();
