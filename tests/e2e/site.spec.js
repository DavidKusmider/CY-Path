import { expect, startGame, test, turn } from './fixtures.js';

const color = page => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c2').trim());

test('the colors change with the mode, on the menu and in the game', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(700);
  const seen = new Set([await color(page)]);
  for (const name of ['Two players', 'Four players', 'Against the computer', 'Online with a friend']) {
    await page.getByRole('button', { name }).hover();
    await page.waitForTimeout(700);
    seen.add(await color(page));
  }
  expect(seen.size).toBe(5);
});

test('the theme is dark first, and the choice is kept', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#home [data-action="theme"]').click();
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
