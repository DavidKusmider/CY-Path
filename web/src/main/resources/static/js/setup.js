// Questions before a game: names, level of the computer, number of players and timer
import { api } from './api.js';
import { t } from './i18n.js';
import { randomNames } from './names.js';
import { store } from './settings.js';
import { $, attempt, element, go } from './ui.js';

const COLORS = ['yellow', 'blue', 'red', 'green'];

/** The name that the player typed last time, or a funny one */
export const defaultName = () => store.get('name') ?? randomNames(1)[0];

export function nameInput(value, label) {
  const input = element('input', { type: 'text', value, maxLength: 20, autocomplete: 'off', spellcheck: false });
  input.setAttribute('aria-label', label);
  return input;
}

/** One name that this browser keeps for the next games, once the player has typed it */
export function myNameInput() {
  const input = nameInput(defaultName(), t('setup.name'));
  input.addEventListener('change', () => (input.value.trim() ? store.set('name', input.value.trim()) : store.remove('name')));
  return input;
}

function choice(name, title, values, checked, prefix, withText) {
  return element('fieldset', { className: 'choice' }, element('legend', { textContent: title }), ...values.map(value => {
    const label = element('label', { className: 'toy quiet' },
      element('input', { type: 'radio', name, value, defaultChecked: value === checked }), t(`${prefix}.${value}`));
    if (withText) label.append(element('small', { textContent: t(`${prefix}.${value}.text`) }));
    return label;
  }));
}

export function openSetup(mode) {
  const dialog = $('setup');
  const isLocal = mode === 'two' || mode === 'four';
  const count = mode === 'four' ? 4 : 2;
  let inputs;
  const names = element('fieldset', { className: 'names' }, element('legend', { textContent: t(isLocal ? 'setup.names' : 'setup.name') }));
  if (isLocal) {
    inputs = randomNames(count).map((name, i) => nameInput(name, t('setup.name.of', { color: t(`color.${COLORS[i]}`) })));
    names.append(...inputs.map((input, i) => {
      const row = element('div', { className: 'name' }, input);
      row.dataset.color = COLORS[i];
      return row;
    }));
  } else {
    inputs = [myNameInput()];
    names.append(inputs[0]);
  }
  names.append(element('button', {
    type: 'button', className: 'link', textContent: t('setup.shuffle'),
    onclick: () => {
      if (!isLocal) store.remove('name');
      randomNames(inputs.length).forEach((name, i) => { inputs[i].value = name; });
    },
  }));

  const form = $('setup-form');
  form.replaceChildren(element('h2', { id: 'setup-title', textContent: t(`mode.${mode}`) }));
  if (mode === 'cpu') form.append(choice('level', t('setup.level'), ['easy', 'normal', 'hard'], store.get('level') ?? 'normal', 'setup', true));
  if (mode === 'net') form.append(choice('players', t('setup.players'), ['2', '4'], '2', 'setup.players'));
  form.append(names);
  const timer = choice('seconds', t('setup.timer'), ['0', '30', '60', '120'], '0', 'setup.timer');
  timer.append(element('p', { textContent: t('setup.timer.text') }));
  form.append(timer, element('div', { className: 'end' },
    element('button', { type: 'submit', className: 'toy', textContent: t('setup.start') }),
    element('button', { type: 'button', className: 'link', textContent: t('setup.back'), onclick: () => dialog.close() })));

  form.onsubmit = event => {
    event.preventDefault();
    const answers = new FormData(form);
    if (answers.get('level')) store.set('level', answers.get('level'));
    attempt(async () => {
      const game = await api.create({
        mode, level: answers.get('level') ?? undefined, players: Number(answers.get('players') ?? count),
        seconds: Number(answers.get('seconds')), names: inputs.map(input => input.value),
      });
      go(`/game/${game.id}`);
    });
  };
  dialog.dataset.mode = mode;
  dialog.showModal();
}
