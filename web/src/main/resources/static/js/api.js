// Requests to the server. It checks every action, the page only shows the result

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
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
    throw new ApiError(0, 'The server doesn’t answer. Check your connection and try again.');
  }
  if (response.ok) return response;
  const message = response.status === 413 ? 'This file is too big to be a CY Path save.'
    : (await response.json().catch(() => ({}))).error;
  throw new ApiError(response.status, message ?? 'The server had a problem. Try again.');
}

const json = async (...args) => (await request(...args)).json();
const at = id => `/${encodeURIComponent(id)}`;

export const api = {
  create: (mode, level) => json('POST', '', { mode, level }),
  load: save => json('POST', '/load', { save }),
  get: id => json('GET', at(id)),
  join: id => json('POST', `${at(id)}/join`),
  move: (id, cell) => json('POST', `${at(id)}/move`, cell),
  fence: (id, fence) => json('POST', `${at(id)}/fence`, fence),
  skip: id => json('POST', `${at(id)}/skip`),
  rematch: id => json('POST', `${at(id)}/rematch`),
  save: async id => (await request('GET', `${at(id)}/save`)).blob(),
  events: id => new EventSource(`/api/games${at(id)}/events`),
};
