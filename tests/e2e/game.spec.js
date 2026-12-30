import { readFile } from 'node:fs/promises';
import { expect, gameId, keys, player, startGame, state, test, turn } from './fixtures.js';

const post = (page, action, data) => page.request.post(`/api/games/${gameId(page)}/${action}`, { data });

test('two players: the board turns to the player who plays', async ({ page }) => {
  await startGame(page, 'Two players');
  await expect(turn(page)).toHaveText('Yellow, your turn');
  await expect(player(page, 'yellow')).toHaveAttribute('data-seat', 'near');
  await expect(player(page, 'blue')).toHaveAttribute('data-seat', 'far');

  await keys(page, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('Blue, your turn');
  await expect(player(page, 'blue')).toHaveAttribute('data-seat', 'near');
  await expect(player(page, 'yellow')).toHaveAttribute('data-seat', 'far');
  await expect(player(page, 'yellow')).toContainText('7 steps to go');

  // "Up" goes away from the player: for Blue it's toward the bottom
  await keys(page, 'ArrowUp', 'Enter');
  expect((await state(page)).pawns[1]).toMatchObject({ x: 4, y: 1 });
});

test('the mouse moves a pawn and places a fence where it points', async ({ page }) => {
  await startGame(page, 'Two players');
  await page.getByRole('button', { name: 'From above' }).click();
  await page.waitForTimeout(1200);
  // From above, the board is a square in the middle of the canvas
  const box = await page.locator('#game-board').boundingBox();
  const at = (x, y) => {
    const cell = box.height * 0.97 / 9.84;
    return [box.x + box.width / 2 + (x - 4.5) * cell, box.y + box.height / 2 + (y - 4.5) * cell];
  };
  await page.mouse.click(...at(4.5, 7.5));
  await expect(turn(page)).toHaveText('Blue, your turn');
  expect((await state(page)).pawns[0]).toMatchObject({ x: 4, y: 7 });

  // The board is now seen by Blue: the point (3.3, 3) of the screen is the point (5.7, 6) of the board
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Place a fence' }).click();
  await page.mouse.move(...at(3.3, 3));
  await page.mouse.click(...at(3.3, 3));
  await expect(turn(page)).toHaveText('Yellow, your turn');
  expect((await state(page)).fences).toEqual([{ o: 'h', x: 5, y: 6 }]);
  await expect(player(page, 'blue')).toContainText('9 fences left');
});

test('a refused fence says why, and the turn stays', async ({ page }) => {
  page.expected = /422/;
  await startGame(page, 'Two players');
  await post(page, 'fence', { o: 'h', x: 4, y: 5 });
  await page.reload();
  await expect(turn(page)).toHaveText('Blue, your turn');
  await page.waitForTimeout(600);
  await page.keyboard.press('f');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
  await expect(page.locator('#spoken')).toContainText('not allowed');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText("A fence can't go there");
  await expect(turn(page)).toHaveText('Blue, your turn');
});

test('four players: everybody plays in turn, seen from their side', async ({ page }) => {
  await startGame(page, 'Four players');
  for (const color of ['Yellow', 'Blue', 'Red', 'Green', 'Yellow']) {
    await expect(turn(page)).toHaveText(`${color}, your turn`);
    await expect(player(page, color.toLowerCase())).toHaveAttribute('data-seat', 'near');
    await keys(page, 'ArrowUp', 'Enter');
  }
  const { pawns } = await state(page);
  expect(pawns.map(({ x, y }) => [x, y])).toEqual([[4, 6], [4, 1], [1, 4], [7, 4]]);
});

test('a whole game is won, then played again', async ({ page }) => {
  await startGame(page, 'Two players');
  for (let y = 7; y > 0; y--) {
    expect((await post(page, 'move', { x: 4, y })).status()).toBe(200);
    const blue = (await state(page)).moves.find(move => move.x !== 4);
    await post(page, 'move', blue);
  }
  await page.reload();
  await expect(turn(page)).toHaveText('Yellow, your turn');
  await page.waitForTimeout(600);
  await keys(page, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('Yellow wins!');
  await expect(page.getByRole('button', { name: 'Save' })).toBeHidden();
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(turn(page)).toHaveText('Yellow, your turn');
  expect((await state(page)).round).toBe(2);
});

for (const level of ['easy', 'normal', 'hard']) {
  test(`against the computer, ${level}`, async ({ page }) => {
    await startGame(page, 'Against the computer', level);
    await expect(turn(page)).toHaveText('Your turn');
    await keys(page, 'ArrowUp', 'Enter');
    await expect(turn(page)).toHaveText('The computer is thinking');
    await expect(player(page, 'blue')).toHaveAttribute('data-seat', 'near');
    await expect(turn(page)).toHaveText('Your turn');
    await expect(player(page, 'yellow')).toHaveAttribute('data-seat', 'near');
    expect((await state(page)).version).toBe(3);
  });
}

test('"Stay on my side" keeps the camera behind you', async ({ page }) => {
  await startGame(page, 'Against the computer', 'easy');
  await page.getByRole('button', { name: 'Stay on my side' }).click();
  await page.waitForTimeout(300);
  await keys(page, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('The computer is thinking');
  await expect(player(page, 'yellow')).toHaveAttribute('data-seat', 'near');
});

test('online: two browsers play together, a third one watches', async ({ browser, page, watch, baseURL }) => {
  await startGame(page, 'Online with a friend');
  await expect(turn(page)).toHaveText('Invite your friend');
  const link = await page.getByLabel('Link for your friend').inputValue();
  expect(link).toBe(page.url());

  const friendContext = await browser.newContext({ baseURL });
  const friend = watch(await friendContext.newPage());
  await friend.goto(link);
  await expect(turn(friend)).toHaveText('A friend invites you to play');
  await friend.getByRole('button', { name: 'Join the game' }).click();
  await expect(turn(friend)).toHaveText('Your friend is playing');
  await expect(turn(page)).toHaveText('Your turn');

  await keys(page, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('Your friend is playing');
  await expect(turn(friend)).toHaveText('Your turn');
  await expect(player(friend, 'blue')).toHaveAttribute('data-seat', 'near');

  // A third browser sees the game but can't play, and it never receives the id of a player
  const other = watch(await (await browser.newContext({ baseURL })).newPage());
  await other.goto(link);
  await expect(turn(other)).toHaveText('Blue plays');
  await expect(other.locator('#acts')).toHaveText('You are watching this game.');
  expect((await post(other, 'move', { x: 4, y: 1 })).status()).toBe(403);
  expect((await post(other, 'join')).status()).toBe(409);
  // A player can't play for the other one
  expect((await post(page, 'move', { x: 4, y: 1 })).status()).toBe(409);

  await keys(friend, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('Your turn');
  await friendContext.close();
  await keys(page, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('Your friend is disconnected', { timeout: 25_000 });
});

test('a saved game is loaded again, and a changed file is refused', async ({ page }) => {
  page.expected = /422/;
  await startGame(page, 'Two players');
  await post(page, 'move', { x: 4, y: 7 });
  await post(page, 'fence', { o: 'v', x: 3, y: 3 });
  await page.reload();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save' }).click()]);
  expect(download.suggestedFilename()).toBe('cy-path.json');
  const save = await readFile(await download.path(), 'utf8');
  const before = await state(page);

  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'cy-path.json', mimeType: 'application/json', buffer: Buffer.from(save) });
  await expect(page).toHaveURL(/\/game\//);
  await expect(turn(page)).toHaveText('Yellow, your turn');
  const after = await state(page);
  expect(after.id).not.toBe(before.id);
  expect(after.fences).toEqual(before.fences);
  expect(after.pawns[0]).toMatchObject({ x: 4, y: 7 });

  await page.goto('/');
  for (const wrong of ['not a save', save.replace('"nbRemainingFences": 9', '"nbRemainingFences": 900')]) {
    await page.locator('#file').setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(wrong) });
    await expect(page.getByRole('alert')).toContainText("isn't a CY Path save");
    await expect(page).toHaveURL('/');
  }
});

test('the menu keeps the last game, and an unknown game has its own page', async ({ page }) => {
  page.expected = /404/;
  await startGame(page, 'Four players');
  const url = page.url();
  await page.getByRole('link', { name: 'Main menu' }).click();
  await page.getByRole('link', { name: 'Continue your game' }).click();
  await expect(page).toHaveURL(url);
  await expect(turn(page)).toHaveText('Yellow, your turn');
  await page.goto('/game/aaaaaaaaaa');
  await expect(page.getByRole('heading', { name: 'This game is over' })).toBeVisible();
});
