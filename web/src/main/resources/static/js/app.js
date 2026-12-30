// Start of the site: addresses, display panel and keyboard
import { api } from './api.js';
import { nextView, onSettings, setSetting, settings } from './settings.js';
import { t, translatePage } from './i18n.js';
import { $, go, onMode, onRoute, refreshScreen } from './ui.js';
import { openHome, stage as homeStage } from './home.js';
import { currentGame, openGame, play, setTool, stage as gameStage } from './game.js';
import { isReplay, openReplay, stepReplay, togglePlay } from './replay.js';

const stages = [homeStage, gameStage];

function route() {
  const [, id, round] = location.pathname.match(/^\/game\/([^/]+)(?:\/replay\/([^/]+))?$/) ?? [];
  if (round) openReplay(decodeURIComponent(id), decodeURIComponent(round));
  else if (id) openGame(decodeURIComponent(id));
  else openHome();
}
onRoute(route);
addEventListener('popstate', route);

// The links of the site change the screen without loading the page again
document.addEventListener('click', event => {
  const link = event.target.closest('a.route');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  go(link.getAttribute('href'));
});

// ---- Display panel ----

const panel = $('display');
const views = document.querySelectorAll('.views [data-view]');

function showSettings() {
  for (const input of panel.querySelectorAll('input')) {
    if (input.type === 'radio') input.checked = settings[input.name] === input.value;
    else input.checked = settings[input.name];
  }
  for (const node of views) node.setAttribute('aria-pressed', settings.view === node.dataset.view);
  $('turn-board').hidden = settings.view !== 'toy';
}

panel.addEventListener('change', ({ target }) => {
  setSetting(target.name, target.type === 'checkbox' ? (target.checked ? 'on' : 'off') : target.value);
});

for (const node of views) node.addEventListener('click', () => setSetting('view', node.dataset.view));
$('turn-board').addEventListener('click', () => gameStage.turn());

onSettings(name => {
  showSettings();
  if (name === 'lang') {
    translatePage();
    refreshScreen();
  } else if (name === 'theme') {
    stages.forEach(stage => stage.paint());
  } else {
    Promise.all(stages.filter(stage => stage.state).map(stage => stage.update())).then(refreshScreen);
  }
});
onMode(() => stages.forEach(stage => stage.repaint()));

// ---- Keyboard ----

document.addEventListener('keydown', event => {
  if ($('game').hidden || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, dialog, [popover]')) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === 'v') {
    nextView();
  } else if (key === 't') {
    if (settings.view === 'toy') gameStage.turn();
  } else if (isReplay()) {
    if (key === 'ArrowLeft') stepReplay(-1);
    else if (key === 'ArrowRight') stepReplay(1);
    else if (key === ' ' && !event.target.closest('button, a')) togglePlay();
    else return;
    event.preventDefault();
  } else if (currentGame() && gameStage.board) {
    const { board } = gameStage;
    if (key.startsWith('Arrow')) {
      event.preventDefault();
      // Otherwise Enter would press the last button again instead of playing
      $('game-board').focus({ preventScroll: true });
      board.step(key);
    } else if (key === 'Enter' && board.target && !event.target.closest('button, a')) {
      play(board.target);
    } else if (key === 'r') {
      board.rotateTarget();
    } else if (key === 'f' || key === 'm') {
      setTool(key === 'f' ? 'fence' : 'move');
    }
  }
});

// A page that nobody looked at for a while may be older than the server
document.addEventListener('visibilitychange', () => { if (!document.hidden) api.version(); });

api.version();
translatePage();
showSettings();
route();
