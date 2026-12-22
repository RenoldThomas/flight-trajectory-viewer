import { defineConfig, devices } from '@playwright/test';

// End-to-end checks against the production build, served the way GitHub Pages serves it.
// https://playwright.dev/docs/test-configuration
const BASE_PATH = '/flight-trajectory-viewer/';
const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    baseURL: `http://127.0.0.1:${String(PORT)}${BASE_PATH}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // CI runners have no GPU: WebGL runs on SwiftShader, Chrome's software renderer.
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
    },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${String(PORT)} --strictPort`,
    url: `http://127.0.0.1:${String(PORT)}${BASE_PATH}`,
    // The token is cleared so the test never depends on Cesium ion; imagery comes from OSM.
    env: { BASE_PATH, VITE_CESIUM_ION_TOKEN: '' },
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
