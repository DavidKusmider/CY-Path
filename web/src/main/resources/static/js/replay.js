// A finished game, turn by turn. It uses the screen and the board of a game
import { api } from './api.js';
import { stage } from './game.js';
import { forgetGame } from './home.js';
import { t } from './i18n.js';
import { stopParty } from './party.js';
import { $, button, cellName, element, openMissing, openScreen, pawnName, renderLog, renderPlayers, replaceButtons, setMode, wait, writeTurn } from './ui.js';

let replay = null;
let index = 0;
let isPlaying = false;
let visit = 0;

export async function openReplay(id, round) {
  openScreen('game', document.documentElement.dataset.mode, { leave, refresh: render });
  const current = ++visit;
  let answer;
  try {
    answer = await api.replay(id, round);
  } catch (error) {
    if (current !== visit) return;
    if (error.status === 404) forgetGame(id);
    openMissing(error);
    return;
  }
  if (current !== visit) return;
  replay = answer;
  index = 0;
  setMode(replay.mode);
  $('save').hidden = true;
  $('clock').hidden = true;
  stage.sit('bottom');
  stage.turned = null;
  buildControls();
  await show();
  if (current === visit) togglePlay();
}

function leave() {
  visit++;
  replay = null;
  isPlaying = false;
  stopParty();
  stage.clear();
  $('turn').textContent = '';
  $('turn-text').hidden = true;
  $('players').replaceChildren();
  $('log').replaceChildren();
  $('acts').replaceChildren();
}

/** The board draws a step like a game that nobody plays here */
function state() {
  const { id, round, mode, level, cols, rows, steps } = replay;
  return { ...steps[index], id: `${id} replay`, round, mode, level, cols, rows, version: index, you: [], moves: [], spots: [] };
}

async function show() {
  render();
  await stage.show(state());
  if (replay) render();
}

function turnText() {
  const { turn } = replay.steps[index];
  if (!turn) return t('replay.start');
  const name = pawnName(state(), replay.steps[index - 1].current);
  return t(`replay.${turn.type.toLowerCase()}`, { name, cell: cellName(turn) });
}

function render() {
  if (!replay) return;
  const last = replay.steps.length - 1;
  writeTurn(t('replay.title'));
  $('turn-text').hidden = false;
  $('turn-text').textContent = turnText();
  document.title = `${t('replay.title')} | CY Path`;
  renderPlayers(state(), stage.board);
  const turns = replay.steps.map(({ turn }, i) => ({ turn, pawn: replay.steps[i - 1]?.current }));
  renderLog(state(), turns.slice(Math.max(1, index - 3), index + 1));
  renderControls(last);
}

// ---- Controls ----

let slider;
let position;

function buildControls() {
  const last = replay.steps.length - 1;
  slider = element('input', { type: 'range', min: 0, max: last, value: 0, oninput: () => jump(Number(slider.value)) });
  position = element('p');
  $('acts').replaceChildren(position, slider, element('div', { className: 'controls' }));
}

function renderControls(last) {
  position.textContent = t('replay.position', { turn: index, total: last });
  slider.value = index;
  slider.setAttribute('aria-label', position.textContent);
  const controls = $('acts').querySelector('.controls');
  const step = (key, target, isUseless) => {
    const node = button(t(key), () => jump(target), { quiet: true, short: true, picture: ['replay.first', 'replay.last'].includes(key) ? 'icon-last' : 'icon-next' });
    node.classList.toggle('back', key === 'replay.first' || key === 'replay.previous');
    node.disabled = isUseless;
    return node;
  };
  replaceButtons(controls, [
    step('replay.first', 0, index === 0),
    step('replay.previous', index - 1, index === 0),
    button(t(isPlaying ? 'replay.pause' : 'replay.play'), togglePlay, { short: true, picture: isPlaying ? 'icon-pause' : 'icon-play' }),
    step('replay.next', index + 1, index === last),
    step('replay.last', last, index === last),
  ]);
}

/** Go to a turn. It stops the automatic reading */
export function jump(target) {
  if (!replay) return;
  isPlaying = false;
  const wanted = Math.min(replay.steps.length - 1, Math.max(0, target));
  stopParty();
  if (Math.abs(wanted - index) !== 1 || wanted < index) stage.clear(); // Only a turn forward is a movement
  index = wanted;
  show();
}

export const stepReplay = change => jump(index + change);
export const isReplay = () => replay !== null;

export async function togglePlay() {
  if (isPlaying) {
    isPlaying = false;
    render();
    return;
  }
  const current = visit;
  isPlaying = true;
  if (index === replay.steps.length - 1) {
    index = 0;
    stopParty();
    stage.clear();
    await show();
  }
  render();
  while (isPlaying && current === visit) {
    await wait(700);
    if (!isPlaying || current !== visit) return;
    index++;
    if (index === replay.steps.length - 1) isPlaying = false;
    await show();
  }
}
