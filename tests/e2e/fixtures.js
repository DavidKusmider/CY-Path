import { test as base, expect } from '@playwright/test';

// Every page of the tests fails on an error in the console, a refused file or a broken security rule
export const test = base.extend({
  watch: async ({}, use) => {
    const problems = [];
    await use(page => {
      page.on('console', message => {
        // An answer 4xx that a test asks for on purpose is also written in the console
        if (message.type() === 'error' && !page.expected?.test(message.text())) problems.push(message.text());
      });
      page.on('pageerror', error => problems.push(error.stack));
      page.on('requestfailed', request => {
        // A page that closes stops these two
        if (!/\/(events|version)$/.test(request.url())) problems.push(`${request.url()} ${request.failure()?.errorText}`);
      });
      page.on('request', request => {
        const { protocol, host } = new URL(request.url());
        if (protocol.startsWith('http') && host !== new URL(process.env.BASE_URL ?? 'http://localhost:8095').host) problems.push(`Other site: ${request.url()}`);
      });
      return page;
    });
    expect(problems).toEqual([]);
  },
  page: async ({ page, watch }, use) => use(watch(page)),
});

export { expect };

export const gameId = page => page.url().match(/\/game\/(\w+)/)[1];
export const turn = page => page.locator('#turn');
export const player = (page, color) => page.locator(`.player[data-color="${color}"]`);
export const state = async page => (await page.request.get(`/api/games/${gameId(page)}`)).json();

const NAMES = ['Yellow', 'Blue', 'Red', 'Green'];

/** Start a game from the menu. The answers are the ones of the form: level, players, seconds */
export async function startGame(page, button, answers = {}) {
  await page.goto('/');
  await page.getByRole('button', { name: button }).click();
  for (const [name, value] of Object.entries(answers)) await page.locator(`label:has([name="${name}"][value="${value}"])`).click();
  const inputs = await page.locator('#setup input[type="text"]').all();
  for (const [i, input] of inputs.entries()) await input.fill(NAMES[i]);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page).toHaveURL(/\/game\/\w{10}$/);
  await expect(page.locator('.player').first()).toBeVisible();
}

/** Play with the keyboard, when it's the turn of this page and the board has finished turning */
export async function keys(page, ...list) {
  const { version } = await state(page);
  await expect(async () => {
    for (const key of list) await page.keyboard.press(key);
    expect((await state(page)).version).toBeGreaterThan(version);
  }).toPass({ intervals: [300], timeout: 15_000 });
}

export async function sidewaysOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Change something in the display panel, then close it */
export async function display(page, ...names) {
  await page.locator('.screen:not([hidden]) [popovertarget="display"]').click();
  for (const name of names) await page.locator('#display').getByText(name, { exact: true }).click();
  await page.keyboard.press('Escape');
}

/** Yellow walks to the top while Blue walks from side to side. The last turn is left to the test */
export async function almostWin(page) {
  const post = (action, data) => page.request.post(`/api/games/${gameId(page)}/${action}`, { data });
  for (let y = 7; y > 0; y--) {
    expect((await post('move', { x: 4, y })).status()).toBe(200);
    await post('move', (await state(page)).moves.find(move => move.x !== 4));
  }
}

/** Choose how the board is seen: From above, Toy box or Stained glass */
export const see = (page, view) => page.locator('.views').getByRole('button', { name: view }).click();
