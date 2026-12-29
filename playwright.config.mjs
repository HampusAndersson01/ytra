import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './browser-test', workers: 1, timeout: 90000, expect:{timeout:12000},
  use: { browserName: 'chromium', headless: true, baseURL: 'http://127.0.0.1:4173', viewport: { width: 1100, height: 780 }, launchOptions: { args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] } },
  webServer: { command: 'node examples/serve-gallery.mjs', url: 'http://127.0.0.1:4173', reuseExistingServer: !process.env.CI, timeout: 30000 },
});
