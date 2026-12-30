import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// This test has a server of its own, with an empty database, because it kills it
const PORT = 8096;
const jar = fileURLToPath(new URL('../../web/target/cypath-web.jar', import.meta.url));

test.skip(Boolean(process.env.BASE_URL), 'The server of BASE_URL is not ours to kill');

test('a game survives a server that is killed', async ({ page }) => {
  const data = await mkdtemp(join(tmpdir(), 'cypath-'));
  const start = async () => {
    const server = spawn('java', ['-jar', jar, `--server.port=${PORT}`], { env: { ...process.env, DATA_DIR: data }, stdio: 'ignore' });
    await expect.poll(() => fetch(`http://localhost:${PORT}/actuator/health`).then(answer => answer.status, () => 0), { timeout: 30_000 }).toBe(200);
    return server;
  };
  let server = await start();
  try {
    await page.goto(`http://localhost:${PORT}/`);
    await page.getByRole('button', { name: 'Two players' }).click();
    await page.getByLabel('Name of Yellow').fill('Ann');
    await page.getByLabel('Name of Blue').fill('Bob');
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.locator('#turn')).toHaveText('Ann, your turn');
    const url = `http://localhost:${PORT}/api/games/${page.url().split('/').pop()}`;
    await page.request.post(`${url}/move`, { data: { x: 4, y: 7 } });

    server.kill('SIGKILL');
    await once(server, 'exit');
    await expect(page.locator('#toast')).toContainText('Connection lost');
    server = await start();

    // The page comes back on its own, and the same browser still plays
    await expect(page.locator('#toast')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('#turn')).toHaveText('Bob, your turn');
    expect((await page.request.post(`${url}/move`, { data: { x: 4, y: 1 } })).status()).toBe(200);
    await expect(page.locator('#turn')).toHaveText('Ann, your turn');
  } finally {
    server.kill('SIGKILL');
    await rm(data, { recursive: true, force: true });
  }
});
