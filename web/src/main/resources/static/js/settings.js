// Choices of the player, kept in the browser. They can change at any moment, even during a game

export const store = {
  get: key => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* Private window: nothing is kept */ } },
  remove: key => { try { localStorage.removeItem(key); } catch { /* Same */ } },
  getList: key => { try { return JSON.parse(localStorage.getItem(key)) ?? []; } catch { return []; } },
};

const root = document.documentElement;
const VIEWS = ['toy', 'above', 'glass'];

export const settings = {
  get view() { return VIEWS.includes(store.get('view')) ? store.get('view') : 'toy'; },
  get follow() { return store.get('follow') !== 'off'; },
  get motion() { return root.dataset.motion !== 'off'; },
  get theme() { return root.dataset.theme; },
  get lang() { return root.lang; },
};

const listeners = [];
export const onSettings = listener => listeners.push(listener);

export function setSetting(name, value) {
  store.set(name, value);
  if (name === 'theme' || name === 'motion') root.dataset[name] = value;
  if (name === 'lang') root.lang = value;
  listeners.forEach(listener => listener(name));
}

export function nextView() {
  setSetting('view', VIEWS[(VIEWS.indexOf(settings.view) + 1) % VIEWS.length]);
}
