import { expect, gameId, sidewaysOverflow, startGame, state, test, turn } from './fixtures.js';

test('no page is wider than the phone', async ({ page }) => {
  page.expected = /404/;
  await page.goto('/');
  expect(await sidewaysOverflow(page)).toBe(0);
  await page.getByRole('button', { name: 'Against the computer' }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await sidewaysOverflow(page)).toBe(0);
  await page.getByRole('button', { name: 'Back' }).tap();
  for (const mode of ['Two players', 'Four players', 'Online with a friend']) {
    await startGame(page, mode);
    expect(await sidewaysOverflow(page), mode).toBe(0);
  }
  await page.goto('/game/aaaaaaaaaa');
  await expect(page.getByRole('heading', { name: 'This game is over' })).toBeVisible();
  expect(await sidewaysOverflow(page)).toBe(0);
});

test('a finger puts a fence down, turns it, then confirms', async ({ page }) => {
  await startGame(page, 'Two players');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Place a fence' }).tap();
  const box = await page.locator('#game-board').boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  const confirm = page.getByRole('button', { name: 'Put it here' });
  await expect(confirm).toBeEnabled();
  expect((await state(page)).fences).toEqual([]);
  await page.getByRole('button', { name: 'Turn it' }).tap();
  await confirm.tap();
  await expect(turn(page)).toHaveText('Blue, your turn');
  expect((await state(page)).fences).toHaveLength(1);
  expect(gameId(page)).toMatch(/^\w{10}$/);
});
