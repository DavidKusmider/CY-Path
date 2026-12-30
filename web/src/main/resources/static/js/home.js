// Main menu
import { api } from './api.js';
import { demoStates, scenes } from './demo.js';
import { t } from './i18n.js';
import { settings, store } from './settings.js';
import { openSetup } from './setup.js';
import { Stage } from './stage.js';
import { $, attempt, element, go, openScreen, setMode, toast, wait } from './ui.js';

const LAST_GAMES = 5;
export const stage = new Stage($('home-board'), {}, { entrance: true, alive: true });
const modes = document.querySelectorAll('[data-start]');

export function openHome() {
  openScreen('home', 'home', {
    leave: () => {
      run++;
      stage.clear();
    },
    refresh: render,
  });
  render();
  scene = 'two';
  stage.clear();
  playDemo();
}

function render() {
  document.title = 'CY Path';
  const last = store.get('game');
  $('continue').hidden = !last;
  if (last) $('continue').href = `/game/${last}`;

  const games = store.getList('last');
  $('last').hidden = !games.length;
  $('last-list').replaceChildren(...games.map(({ id, round, names, winner, level }) => {
    const all = names.map(name => name ?? t(`bot.${level}`));
    return element('li', {},
      element('span', { textContent: t('last.won', { name: all[winner], others: all.filter((_, i) => i !== winner).join(', ') }) }),
      element('a', { className: 'route', href: `/game/${id}/replay/${round}`, textContent: t('last.replay') }));
  }));
}

/** Remember a finished game, for its replay */
export function rememberGame({ id, round, mode, level, winner, pawns }) {
  const games = store.getList('last').filter(game => game.id !== id || game.round !== round);
  games.unshift({ id, round, mode, level, winner, names: pawns.map(pawn => pawn.name) });
  store.set('last', JSON.stringify(games.slice(0, LAST_GAMES)));
}

export function forgetGame(id) {
  if (store.get('game') === id) store.remove('game');
  store.set('last', JSON.stringify(store.getList('last').filter(game => game.id !== id)));
}

// ---- The board of the menu plays a game of the mode under the pointer ----

let scene = 'two';
let run = 0; // Grows each time another game starts, so that the old one stops

function setScene(mode) {
  const wanted = mode in scenes ? mode : 'two';
  if (wanted === scene) return;
  scene = wanted;
  playDemo();
}

/** Without animations, only the end of the game is shown */
async function playDemo() {
  const current = ++run;
  stage.host.dataset.scene = scene;
  const states = demoStates(scenes[scene]);
  const isOver = () => current !== run;
  const show = state => {
    stage.turn(state.side);
    return stage.show(state);
  };
  while (!isOver()) {
    stage.cut();
    stage.turned = states[0].side;
    if (!settings.motion) {
      await show(states.at(-1));
      while (!settings.motion && !isOver()) await wait(300);
      continue;
    }
    for (const state of states) {
      await show(state);
      await wait(state === states.at(-1) ? 5000 : 650);
      while (document.hidden && !isOver()) await wait(500);
      if (isOver()) return;
      if (!settings.motion) break;
    }
  }
}

document.addEventListener('visibilitychange', () => stage.board?.draw());
addEventListener('pointermove', event => {
  if (!$('home').hidden && event.pointerType === 'mouse') stage.board?.lean?.(event.clientX / innerWidth * 2 - 1);
});

// The menu takes the colors of the mode under the pointer, and keeps them: it doesn't come back at each move between two buttons.
// The short delay is for a pointer that only goes across
let pending;
function preview(mode, delay) {
  clearTimeout(pending);
  pending = setTimeout(() => {
    if ($('home').hidden || $('setup').open) return;
    setMode(mode);
    setScene(mode);
  }, delay);
}
for (const node of modes) {
  const mode = node.dataset.start;
  node.addEventListener('click', () => {
    if (mode === 'load') $('file').click();
    else {
      preview(mode, 0);
      openSetup(mode);
    }
  });
  for (const type of ['pointerenter', 'focus']) node.addEventListener(type, () => preview(node.dataset.mode, 160));
  for (const type of ['pointerleave', 'blur']) node.addEventListener(type, () => clearTimeout(pending));
}

$('file').addEventListener('change', async () => {
  const [file] = $('file').files;
  if (!file) return;
  if (file.size > 100_000) toast(t('error.too-big'));
  else {
    await attempt(async () => {
      const { id } = await api.load(await file.text());
      go(`/game/${id}`);
    });
  }
  $('file').value = '';
});
