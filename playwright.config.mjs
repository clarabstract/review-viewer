// The real-browser suite (npm run test:browser): Chrome as installed on the
// machine (channel 'chrome'), never a downloaded browser. Each test file
// starts its own review servers on free ports.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test-browser',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { browserName: 'chromium', channel: 'chrome', headless: true },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1400, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
});
