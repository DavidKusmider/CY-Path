import { almostWin, display, expect, gameId, sidewaysOverflow, startGame, state, test, turn } from './fixtures.js';

test('no page is wider than the phone', async ({ page }) => {
  page.expected = /404/;
  await page.goto('/');
  expect(await sidewaysOverflow(page)).toBe(0);
  await page.getByRole('button', { name: 'Against the computer' }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await sidewaysOverflow(page)).toBe(0);
  await page.getByRole('button', { name: 'Back' }).tap();
  for (const mode of ['Two players', 'Four players', 'Online with friends']) {
    await startGame(page, mode);
    expect(await sidewaysOverflow(page), mode).toBe(0);
  }
  await page.goto('/game/aaaaaaaaaa');
  await expect(page.getByRole('heading', { name: 'This game doesn’t exist any more' })).toBeVisible();
  expect(await sidewaysOverflow(page)).toBe(0);
});

for (const view of ['Toy box', 'Stained glass']) {
  test(`${view}: a finger puts a fence down, turns it, then confirms`, async ({ page }) => {
    await startGame(page, 'Two players');
    await display(page, view);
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
}

test('the replay and the display panel fit in the phone', async ({ page }) => {
  await startGame(page, 'Two players');
  await almostWin(page);
  await page.request.post(`/api/games/${gameId(page)}/move`, { data: { x: 4, y: 0 } });
  await page.getByRole('button', { name: 'Watch the replay' }).tap();
  await expect(turn(page)).toHaveText('Replay');
  expect(await sidewaysOverflow(page)).toBe(0);
  await page.getByRole('button', { name: 'Display' }).tap();
  await expect(page.locator('#display')).toBeInViewport();
  expect(await sidewaysOverflow(page)).toBe(0);
});
