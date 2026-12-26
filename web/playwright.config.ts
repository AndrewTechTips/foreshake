import { defineConfig, devices } from '@playwright/test'

// The built site, served the way GitHub Pages does it, in the Chrome that is already installed.
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  // the machines on GitHub draw the 3D view on the processor, a few frames a second
  timeout: process.env.CI ? 90_000 : 45_000,
  expect: { timeout: process.env.CI ? 20_000 : 5_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:5182/foreshake/',
    channel: 'chrome',
    trace: 'retain-on-failure',
    // machines without a graphics card draw the 3D view on the processor
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: 'computer', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: {
    command: 'node serve.mjs',
    url: 'http://localhost:5182/foreshake/',
    env: { SITE_BASE: '/foreshake/' },
    reuseExistingServer: !process.env.CI,
  },
})
