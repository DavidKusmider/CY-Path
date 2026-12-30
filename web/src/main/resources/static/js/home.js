// Main menu
import { api } from './api.js';
import { demoStates } from './demo.js';
import { t } from './i18n.js';
import { settings, store } from './settings.js';
import { openSetup } from './setup.js';
import { Stage } from './stage.js';
import { $, attempt, element, go, openScreen, setMode, toast, wait } from './ui.js';

const LAST_GAMES = 5;
export const stage = new Stage($('home-board'));
const modes = document.querySelectorAll('[data-start]');

export function openHome() {
  let isOpen = true;
  openScreen('home', 'home', {
    leave: () => {
      isOpen = false;
      stage.clear();
    },
    refresh: render,
  });
  render();
  playDemo(() => isOpen);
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

/** A short game plays on its own. Without animations, only its end is shown */
async function playDemo(isOpen) {
  const states = [...demoStates()];
  while (isOpen()) {
    if (!settings.motion) {
      if (stage.state !== states.at(-1)) {
        stage.clear();
        await stage.show(states.at(-1));
      }
      await wait(500);
      continue;
    }
    stage.clear();
    for (const state of states) {
      await stage.show(state);
      await wait(state === states.at(-1) ? 5000 : 650);
      while (document.hidden && isOpen()) await wait(500);
      if (!isOpen()) return;
      if (!settings.motion) break;
    }
  }
}

for (const node of modes) {
  const mode = node.dataset.start;
  node.addEventListener('click', () => (mode === 'load' ? $('file').click() : openSetup(mode)));
  // The menu takes the colors of the mode under the pointer
  for (const type of ['pointerenter', 'focus']) node.addEventListener(type, () => { if (!$('home').hidden) setMode(node.dataset.mode); });
  for (const type of ['pointerleave', 'blur']) node.addEventListener(type, () => { if (!$('home').hidden && !$('setup').open) setMode('home'); });
}
$('setup').addEventListener('close', () => { if (!$('home').hidden) setMode('home'); });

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
