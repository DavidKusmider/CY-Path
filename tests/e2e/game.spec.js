import { readFile } from 'node:fs/promises';
import { almostWin, display, expect, gameId, keys, player, see, startGame, state, test, turn } from './fixtures.js';

const post = (page, action, data) => page.request.post(`/api/games/${gameId(page)}/${action}`, { data });

test('the board is seen from above first, and nothing turns on its own', async ({ page }) => {
  await startGame(page, 'Two players');
  await expect(page.locator('#game-board')).toHaveAttribute('data-view', 'above');
  await expect(page.getByRole('button', { name: 'Turn the board' })).toBeHidden();
  await expect(turn(page)).toHaveText('Yellow, your turn');
  for (const view of ['From above', 'Toy box']) {
    await see(page, view);
    await keys(page, 'ArrowUp', 'Enter');
    await expect(turn(page)).toHaveText('Blue, your turn');
    // Blue is still at the top, so "down" goes to the middle
    await keys(page, 'ArrowDown', 'Enter');
    await expect(turn(page)).toHaveText('Yellow, your turn');
    await expect(player(page, 'yellow')).toHaveAttribute('data-seat', 'near');
  }
  expect((await state(page)).pawns.map(({ x, y }) => [x, y])).toEqual([[4, 6], [4, 2]]);
});

test('a button turns the toy box to the next player', async ({ page }) => {
  await startGame(page, 'Four players');
  await see(page, 'Toy box');
  const button = page.getByRole('button', { name: 'Turn the board' });
  for (const color of ['green', 'blue', 'red', 'yellow', 'green']) {
    await button.click();
    await expect(player(page, color)).toHaveAttribute('data-seat', 'near');
  }
  // "Up" is always the top of the screen: from the side of Green, Yellow walks to the right of the screen
  await page.waitForTimeout(1100);
  await keys(page, 'ArrowRight', 'Enter');
  expect((await state(page)).pawns[0]).toMatchObject({ x: 4, y: 7 });
  // The other views show the board from the first side, and the toy box remembers its own
  await see(page, 'From above');
  await expect(player(page, 'yellow')).toHaveAttribute('data-seat', 'near');
  await page.keyboard.press('v');
  await expect(player(page, 'green')).toHaveAttribute('data-seat', 'near');
  await page.keyboard.press('t');
  await expect(player(page, 'blue')).toHaveAttribute('data-seat', 'near');
});

// Each board must find the cell and the fence that are under the pointer
for (const [view, scale] of [['From above', height => height * 0.97 / 9.84], ['Stained glass', height => height / 9.92]]) {
  test(`${view}: everybody is seen from the same side, and the mouse plays where it points`, async ({ page }) => {
    await startGame(page, 'Two players');
    await see(page, view);
    await page.waitForTimeout(1200);
    const box = await page.locator('#game-board').boundingBox();
    const at = (x, y) => [box.x + box.width / 2 + (x - 4.5) * scale(box.height), box.y + box.height / 2 + (y - 4.5) * scale(box.height)];
    await page.mouse.click(...at(4.5, 7.5));
    await expect(turn(page)).toHaveText('Blue, your turn');
    expect((await state(page)).pawns[0]).toMatchObject({ x: 4, y: 7 });

    await expect(player(page, 'yellow')).toHaveAttribute('data-seat', 'near');
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Place a fence' }).click();
    await page.mouse.move(...at(3.3, 3));
    await page.mouse.click(...at(3.3, 3));
    await expect(turn(page)).toHaveText('Yellow, your turn');
    expect((await state(page)).fences).toEqual([{ o: 'h', x: 2, y: 3 }]);
    await expect(player(page, 'blue')).toContainText('9 fences left');
  });
}

test('the board changes in the middle of a turn, and the fence that was taken stays', async ({ page }) => {
  await startGame(page, 'Two players');
  const board = page.locator('#game-board');
  await expect(board.locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Place a fence' }).click();
  await see(page, 'Stained glass');
  await expect(board.locator('svg')).toBeVisible();
  await expect(board.locator('canvas')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Place a fence' })).toHaveAttribute('aria-pressed', 'true');
  await keys(page, 'ArrowUp', 'ArrowUp', 'Enter');
  await expect(board.locator('.fence')).toHaveCount(1);
  await page.keyboard.press('v');
  await expect(board.locator('canvas')).toBeVisible();
  await keys(page, 'ArrowDown', 'Enter');
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect(board.locator('.fence')).toHaveCount(1);
  await page.reload();
  await expect(board.locator('svg')).toBeVisible();
});

test('the light of the stained glass goes around the fences', async ({ page }) => {
  await startGame(page, 'Two players');
  await see(page, 'Stained glass');
  const light = (x, y) => page.locator('.pane').nth(y * 9 + x).evaluate(pane => parseFloat(pane.style.getPropertyValue('--light')));
  const before = await light(4, 6);
  expect(before).toBeGreaterThan(await light(4, 3));
  await post(page, 'fence', { o: 'h', x: 4, y: 8 });
  await post(page, 'move', { x: 4, y: 1 });
  await expect(turn(page)).toHaveText('Yellow, your turn');
  await expect.poll(() => light(4, 6)).toBeLessThan(before);
});

test('without animations, the board turns at once', async ({ page }) => {
  await startGame(page, 'Two players');
  await display(page, 'Animations');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await see(page, 'Toy box');
  await page.getByRole('button', { name: 'Turn the board' }).click();
  await expect(player(page, 'blue')).toHaveAttribute('data-seat', 'near', { timeout: 500 });
  await page.mouse.move(0, 0);
  const first = await page.locator('#game-board').screenshot();
  await page.waitForTimeout(700);
  expect((await page.locator('#game-board').screenshot()).equals(first)).toBe(true);
});

test('a refused fence says why, and the turn stays', async ({ page }) => {
  page.expected = /422/;
  await startGame(page, 'Two players');
  await post(page, 'fence', { o: 'h', x: 4, y: 5 });
  await page.reload();
  await expect(turn(page)).toHaveText('Blue, your turn');
  await page.waitForTimeout(600);
  await page.keyboard.press('f');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await expect(page.locator('#spoken')).toContainText('not allowed');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('A fence can’t go there');
  await expect(turn(page)).toHaveText('Blue, your turn');
});

test('four players: everybody plays in turn', async ({ page }) => {
  await startGame(page, 'Four players');
  for (const [color, arrow] of [['Yellow', 'ArrowUp'], ['Blue', 'ArrowDown'], ['Red', 'ArrowRight'], ['Green', 'ArrowLeft'], ['Yellow', 'ArrowUp']]) {
    await expect(turn(page)).toHaveText(`${color}, your turn`);
    await keys(page, arrow, 'Enter');
  }
  const { pawns } = await state(page);
  expect(pawns.map(({ x, y }) => [x, y])).toEqual([[4, 6], [4, 1], [1, 4], [7, 4]]);
});

test('a whole game is won, then played again', async ({ page }) => {
  await startGame(page, 'Two players');
  await almostWin(page);
  await page.reload();
  await expect(turn(page)).toHaveText('Yellow, your turn');
  await page.waitForTimeout(600);
  await keys(page, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('Yellow wins!');
  await expect(page.getByRole('button', { name: 'Save' })).toBeHidden();
  await page.getByRole('button', { name: 'Play again' }).click();
  // Everybody takes the seat of the player before, so that the other one starts
  await expect(turn(page)).toHaveText('Blue, your turn');
  await expect(player(page, 'yellow')).toContainText('Blue');
  expect((await state(page)).round).toBe(2);
});

test('the race: each lane shows how far the pawn is, and the last turns', async ({ page }) => {
  await startGame(page, 'Two players');
  const token = color => player(page, color).locator('.track').evaluate(track => Number(track.style.getPropertyValue('--at')));
  const start = await token('yellow');
  await keys(page, 'ArrowUp', 'Enter');
  await expect(player(page, 'yellow')).toContainText('7 steps to go');
  expect(await token('yellow')).toBeGreaterThan(start);
  await expect(player(page, 'blue')).toHaveAttribute('data-current', '');
  await post(page, 'fence', { o: 'h', x: 4, y: 7 });
  await expect(page.locator('#log')).toHaveText(/to E8.*fence at E8$/);
  await expect(player(page, 'blue')).toContainText('9 fences left');
  await expect(page.locator('#turn')).toHaveText('Yellow, your turn');
});

for (const view of ['From above', 'Stained glass']) {
  test(`${view}: the victory is celebrated once`, async ({ page }) => {
    await startGame(page, 'Two players');
    await see(page, view);
    await almostWin(page);
    await expect(turn(page)).toHaveText('Yellow, your turn');
    await page.waitForTimeout(1500);
    await keys(page, 'ArrowUp', 'Enter');
    await expect(page.locator('.victory')).toHaveText('Yellow wins!');
    await expect(page.locator('.confetti')).toBeAttached();
    await expect(player(page, 'yellow')).toHaveAttribute('data-winner', '');
    await expect(player(page, 'yellow')).toContainText('Arrived');
    await expect(page.locator('.victory')).toHaveCount(0);
    await expect(page.locator('.confetti')).toHaveCount(0);
    await page.reload();
    await expect(turn(page)).toHaveText('Yellow wins!');
    await page.waitForTimeout(800);
    await expect(page.locator('.victory')).toHaveCount(0);
  });
}

test('online: the player who lost sees who wins, without confetti', async ({ browser, page, watch, baseURL }) => {
  await startGame(page, 'Online with friends');
  const friend = watch(await (await browser.newContext({ baseURL })).newPage());
  await friend.goto(page.url());
  await friend.getByRole('button', { name: 'Join the game' }).click();
  await expect(turn(page)).toHaveText('Your turn');
  for (let y = 7; y > 0; y--) {
    await post(page, 'move', { x: 4, y });
    await post(friend, 'move', (await state(friend)).moves.find(move => move.x !== 4));
  }
  await expect(turn(friend)).toHaveText('Yellow is playing');
  await expect(player(friend, 'yellow')).toContainText('1 step to go');
  await page.waitForTimeout(1500);
  await friend.bringToFront();
  await post(page, 'move', { x: 4, y: 0 });
  await expect(friend.locator('.victory')).toHaveText('Yellow wins!');
  await expect(friend.locator('.confetti')).toHaveCount(0);
});

for (const level of ['easy', 'normal', 'hard']) {
  test(`against the computer, ${level}`, async ({ page }) => {
    await startGame(page, 'Against the computer', { level });
    await expect(turn(page)).toHaveText('Your turn');
    await keys(page, 'ArrowUp', 'Enter');
    await expect(turn(page)).toHaveText(/ is thinking$/);
    await expect(turn(page)).toHaveText('Your turn');
    await expect(player(page, 'yellow')).toHaveAttribute('data-seat', 'near');
    expect((await state(page)).version).toBe(3);
  });
}

test('online: two browsers play together, a third one watches', async ({ browser, page, watch, baseURL }) => {
  await startGame(page, 'Online with friends');
  await expect(turn(page)).toHaveText('Invite your friends');
  const link = await page.getByLabel('Link for your friends').inputValue();
  expect(link).toBe(page.url());

  const friendContext = await browser.newContext({ baseURL });
  const friend = watch(await friendContext.newPage());
  await friend.goto(link);
  await expect(turn(friend)).toHaveText('You are invited to play');
  await friend.getByLabel('Your name').fill('<b>Bob</b>');
  await friend.getByRole('button', { name: 'Join the game' }).click();
  await expect(turn(friend)).toHaveText('Yellow is playing');
  // A name is only text
  await expect(player(page, 'blue').locator('strong')).toHaveText('<b>Bob</b>');
  await expect(turn(page)).toHaveText('Your turn');

  await keys(page, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('<b>Bob</b> is playing');
  await expect(turn(friend)).toHaveText('Your turn');
  await expect(player(friend, 'blue')).toHaveAttribute('data-seat', 'near');

  // A third browser sees the game but can't play, and it never receives the id of a player
  const other = watch(await (await browser.newContext({ baseURL })).newPage());
  await other.goto(link);
  await expect(turn(other)).toHaveText('<b>Bob</b> is playing');
  await expect(other.locator('#acts')).toHaveText('You are watching this game.');
  expect((await post(other, 'move', { x: 4, y: 1 })).status()).toBe(403);
  expect((await post(other, 'join', {})).status()).toBe(409);
  // A player can't play for the other one
  expect((await post(page, 'move', { x: 4, y: 1 })).status()).toBe(409);

  await keys(friend, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('Your turn');
  await friendContext.close();
  await keys(page, 'ArrowUp', 'Enter');
  await expect(turn(page)).toHaveText('<b>Bob</b> is disconnected', { timeout: 25_000 });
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
    await expect(page.getByRole('alert')).toContainText('isn’t a CY Path save');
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
  await expect(page.getByRole('heading', { name: 'This game doesn’t exist any more' })).toBeVisible();
});

test('online with four players: the game starts when everybody is here', async ({ browser, page, watch, baseURL }) => {
  await startGame(page, 'Online with friends', { players: '4' });
  await expect(page.locator('#acts')).toContainText('3 more players');
  const pages = [page];
  for (const name of ['Bob', 'Cat', 'Dan']) {
    const friend = watch(await (await browser.newContext({ baseURL })).newPage());
    await friend.goto(page.url());
    await expect(turn(page)).toHaveText('Invite your friends');
    await friend.getByLabel('Your name').fill(name);
    await friend.getByRole('button', { name: 'Join the game' }).click();
    pages.push(friend);
  }
  for (const [i, color] of ['yellow', 'blue', 'red', 'green'].entries()) {
    await expect(turn(pages[i])).toHaveText('Your turn');
    await expect(player(pages[i], color)).toHaveAttribute('data-seat', 'near');
    await expect(turn(pages[(i + 1) % 4])).toHaveText(`${['Yellow', 'Bob', 'Cat', 'Dan'][i]} is playing`);
    await keys(pages[i], 'ArrowUp', 'Enter');
  }
  await expect(turn(page)).toHaveText('Your turn');
});

test('the timer: a player who is too slow loses the turn', async ({ page }) => {
  test.setTimeout(80_000);
  await startGame(page, 'Two players', { seconds: '30' });
  await expect(page.getByRole('timer')).toHaveText(/^0:(30|2\d)$/);
  await expect(page.getByRole('timer')).toHaveText('0:09', { timeout: 30_000 });
  await expect(page.locator('#clock')).toHaveClass(/late/);
  await expect(page.getByRole('alert')).toHaveText('Time’s up: Yellow loses the turn.', { timeout: 15_000 });
  await expect(turn(page)).toHaveText('Blue, your turn');
  expect((await state(page)).pawns[0]).toMatchObject({ x: 4, y: 8 });
  await keys(page, 'ArrowDown', 'Enter');
  await expect(page.getByRole('timer')).toHaveText(/^0:(30|2\d)$/);
});

test('a finished game is watched again, turn by turn', async ({ browser, page, watch, baseURL }) => {
  page.expected = /409/;
  await startGame(page, 'Two players');
  await post(page, 'fence', { o: 'v', x: 1, y: 6 });
  await post(page, 'move', { x: 3, y: 0 });
  await almostWin(page);
  expect((await page.request.get(`/api/games/${gameId(page)}/replay/1`)).status()).toBe(409);
  await post(page, 'move', { x: 4, y: 0 });
  await expect(turn(page)).toHaveText('Yellow wins!');
  await page.getByRole('button', { name: 'Watch the replay' }).click();
  await expect(page).toHaveURL(/\/replay\/1$/);

  // It plays alone, then the buttons, the arrows and the slider choose a turn
  const text = page.locator('#turn-text');
  await expect(text).toHaveText('Yellow places a fence at B7');
  await page.getByRole('button', { name: 'End' }).click();
  await expect(text).toHaveText('Yellow goes to E1');
  await expect(page.locator('#acts')).toContainText('Turn 17 of 17');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#acts')).toContainText('Turn 16 of 17');
  await page.getByRole('slider').fill('2');
  await expect(text).toHaveText('Blue goes to D1');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(text).toHaveText('Start of the game');

  // The link works for a friend, and the menu keeps it
  const friend = watch(await (await browser.newContext({ baseURL })).newPage());
  await friend.goto(page.url());
  await expect(turn(friend)).toHaveText('Replay');
  await page.goto('/');
  await expect(page.locator('#last-list')).toHaveText(/^Yellow won against Blue/);
  await page.getByRole('link', { name: 'Watch the replay' }).click();
  await expect(turn(page)).toHaveText('Replay');
});
