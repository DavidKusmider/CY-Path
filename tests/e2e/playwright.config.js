import { defineConfig, devices } from '@playwright/test';

// BASE_URL points to a server that already runs, for instance the Docker stack. Without it, the jar is started here
const baseURL = process.env.BASE_URL ?? 'http://localhost:8095';

export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results',
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } }, testIgnore: /mobile/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile/ },
  ],
  webServer: process.env.BASE_URL ? undefined : {
    command: 'java -jar ../../web/target/cypath-web.jar --server.port=8095 --spring.datasource.url=jdbc:h2:mem:cypath',
    url: `${baseURL}/actuator/health`,
  },
});
