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
        if (!request.url().endsWith('/events')) problems.push(`${request.url()} ${request.failure()?.errorText}`);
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

export const gameId = page => page.url().split('/').pop();
export const turn = page => page.locator('#turn');
export const player = (page, color) => page.locator(`.player[data-color="${color}"]`);
export const state = async page => (await page.request.get(`/api/games/${gameId(page)}`)).json();

export async function startGame(page, button, level) {
  await page.goto('/');
  await page.getByRole('button', { name: button }).click();
  if (level) await page.locator(`[data-level="${level}"]`).click();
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
