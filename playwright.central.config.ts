import { browserLaunchOptions } from './playwright.resources'
import { defineConfig } from '@playwright/test'
export default defineConfig({ testDir: './tests/central-browser', timeout: 90_000, workers: 1, use: { baseURL: process.env.BROWSER_BASE_URL, channel: 'chrome', launchOptions: browserLaunchOptions }, projects: [
  { name: '1920x1080', use: { viewport: { width: 1920, height: 1080 } } },
  { name: '1366x768', use: { viewport: { width: 1366, height: 768 } } },
  { name: '1280x800', use: { viewport: { width: 1280, height: 800 } } },
] })
