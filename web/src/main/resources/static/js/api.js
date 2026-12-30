// Requests to the server. It checks every action, the page only shows the result

import { t, texts } from './i18n.js';

export class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }

  /** Sentence for the player, in their language */
  get text() {
    return t(`error.${this.message}`);
  }
}

// A page that stayed open while the server was updated would mix its old files with the new ones: it loads itself again.
// The game is on the server, so nothing is lost
let version = null;
function checkVersion(response) {
  const current = response.headers.get('Site-Version');
  version ??= current;
  if (current && current !== version) setTimeout(() => location.reload(), 300);
}

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(`/api/games${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
    });
  } catch {
    throw new ApiError(0, 'offline');
  }
  checkVersion(response);
  if (response.ok) return response;
  const code = response.status === 413 ? 'too-big' : (await response.json().catch(() => ({}))).error;
  throw new ApiError(response.status, `error.${code}` in texts.en ? code : 'unknown');
}

const json = async (...args) => (await request(...args)).json();
const at = id => `/${encodeURIComponent(id)}`;

export const api = {
  version: () => fetch('/api/version').then(checkVersion, () => {}),
  create: game => json('POST', '', game),
  load: save => json('POST', '/load', { save }),
  get: id => json('GET', at(id)),
  join: (id, name) => json('POST', `${at(id)}/join`, { name }),
  replay: (id, round) => json('GET', `${at(id)}/replay/${encodeURIComponent(round)}`),
  move: (id, cell) => json('POST', `${at(id)}/move`, cell),
  fence: (id, fence) => json('POST', `${at(id)}/fence`, fence),
  skip: id => json('POST', `${at(id)}/skip`),
  rematch: id => json('POST', `${at(id)}/rematch`),
  save: async id => (await request('GET', `${at(id)}/save`)).blob(),
  events: id => new EventSource(`/api/games${at(id)}/events`),
};
