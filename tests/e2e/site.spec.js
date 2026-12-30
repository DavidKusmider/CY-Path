import { texts } from '../../web/src/main/resources/static/js/i18n.js';
import { names } from '../../web/src/main/resources/static/js/names.js';
import { demoStates, scenes } from '../../web/src/main/resources/static/js/demo.js';
import { display, expect, startGame, test, turn } from './fixtures.js';

const color = page => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c2').trim());

test('the colors change with the mode', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => color(page)).toBe('rgb(140, 242, 154)');
  const colors = {
    'Two players': 'rgb(153, 153, 255)', 'Four players': 'rgb(228, 139, 230)', 'Against the computer': 'rgb(102, 221, 230)', 'Online with friends': 'rgb(255, 178, 122)',
  };
  for (const [name, value] of Object.entries(colors)) {
    await page.getByRole('button', { name }).hover();
    await expect.poll(() => color(page), name).toBe(value);
  }
});

test('the theme is dark first, and the choice is kept', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await display(page, 'Light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('reduced motion: the menu doesn’t move and a turn is instant', async ({ browser, watch, baseURL }) => {
  const page = watch(await (await browser.newContext({ baseURL, reducedMotion: 'reduce' })).newPage());
  await page.goto('/');
  await page.waitForTimeout(1500);
  const board = page.locator('#home-board');
  const first = await board.screenshot();
  await page.waitForTimeout(1500);
  expect((await board.screenshot()).equals(first)).toBe(true);
  await startGame(page, 'Two players');
  await expect(page.locator('#game-board')).toHaveAttribute('data-view', 'above');
  await page.waitForTimeout(500); // The board is on the page, and drawn
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(turn(page)).toHaveText('Blue, your turn', { timeout: 1500 });
});

test('headers, private files and requests from another site', async ({ request }) => {
  const home = await request.get('/');
  expect(home.headers()['content-security-policy']).toContain("script-src 'self'");
  expect(home.headers()['content-security-policy']).not.toContain('unsafe');
  expect(home.headers()['x-content-type-options']).toBe('nosniff');
  for (const path of ['/.env', '/.git/config', '/application.yaml', '/actuator/env', '/pom.xml', '/WEB-INF/web.xml']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  const created = await request.post('/api/games', { data: { mode: 'two' } });
  expect(created.headers()['set-cookie']).toMatch(/HttpOnly.*SameSite=Strict/);
  expect((await request.post('/api/games', { data: { mode: 'two' }, headers: { 'Sec-Fetch-Site': 'cross-site' } })).status()).toBe(403);
  for (const data of [{}, { mode: 'chess' }, { mode: 'cpu', level: 'god' }]) {
    const refused = await request.post('/api/games', { data });
    expect(refused.status()).toBe(400);
    expect((await refused.json()).error).toBeTruthy();
  }
  expect((await request.post('/api/games/load', { data: { save: 'a'.repeat(300_000) } })).status()).toBe(413);
});

test('both languages have the same texts', () => {
  const values = text => [...new Set(JSON.stringify(text).match(/\{\w+\}/g))].sort();
  expect(Object.keys(texts.fr)).toEqual(Object.keys(texts.en));
  for (const key of Object.keys(texts.en)) expect(values(texts.fr[key]), key).toEqual(values(texts.en[key]));
  for (const name of Object.values(names).flat()) expect(name.length, name).toBeLessThanOrEqual(20);
});

test('the language follows the browser, and changes at once', async ({ browser, watch, baseURL }) => {
  const page = watch(await (await browser.newContext({ baseURL, locale: 'fr-FR' })).newPage());
  await page.goto('/');
  await page.getByRole('button', { name: 'Deux joueurs' }).click();
  // Without a choice, every player has a funny name
  const drawn = await Promise.all((await page.locator('#setup input[type="text"]').all()).map(input => input.inputValue()));
  expect(names.fr).toEqual(expect.arrayContaining(drawn));
  expect(new Set(drawn).size).toBe(2);
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(turn(page)).toHaveText(`${drawn[0]}, à toi`);
  await display(page, 'English');
  await expect(turn(page)).toHaveText(`${drawn[0]}, your turn`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#acts')).toContainText('Place a fence');
  await page.reload();
  await expect(turn(page)).toHaveText(`${drawn[0]}, your turn`);
});

test('without WebGL, the board is in stained glass', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  page.expected = /WebGL/;
  await startGame(page, 'Two players');
  await expect(page.locator('#game-board svg')).toBeVisible();
  await expect(turn(page)).toHaveText('Yellow, your turn');
});

test('the board of the menu plays the mode under the pointer', async ({ page }) => {
  await page.goto('/');
  const board = page.locator('#home-board');
  await expect(board).toHaveAttribute('data-scene', 'two');
  for (const [name, scene] of [['Four players', 'four'], ['Against the computer', 'cpu'], ['Online with friends', 'net']]) {
    await page.getByRole('button', { name }).hover();
    await expect(board).toHaveAttribute('data-scene', scene);
  }
  // It stays when the pointer leaves, so that the page doesn't change twice between two buttons
  await page.mouse.move(5, 5);
  await page.waitForTimeout(600);
  await expect(board).toHaveAttribute('data-scene', 'net');
});

test('a page that is older than the server loads itself again, with its game', async ({ page }) => {
  await startGame(page, 'Two players');
  await page.evaluate(() => { window.isOldPage = true; });
  await page.route('**/api/version', route => route.fulfill({ status: 204, headers: { 'Site-Version': 'new' } }), { times: 1 });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => page.evaluate(() => window.isOldPage).catch(() => true)).toBeUndefined();
  await expect(turn(page)).toHaveText('Yellow, your turn');
});

test('every turn of the games of the menu is legal', async ({ request }) => {
  for (const scene of Object.values(scenes)) {
    const states = demoStates(scene);
    const { id } = await (await request.post('/api/games', { data: { mode: scene.players === 4 ? 'four' : 'two' } })).json();
    for (const [i, state] of states.slice(1).entries()) {
      const before = states[i];
      const isFence = state.fences.length > before.fences.length;
      const { x, y } = state.pawns[before.current];
      const answer = await request.post(`/api/games/${id}/${isFence ? 'fence' : 'move'}`, { data: isFence ? state.fences.at(-1) : { x, y } });
      expect(answer.status(), `${scene.mode}, turn ${i + 1}`).toBe(200);
      expect((await answer.json()).current).toBe(state.current);
    }
  }
});
