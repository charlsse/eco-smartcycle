import { browserLaunchOptions } from './playwright.resources'
﻿import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/production',
  use: { baseURL: process.env.PRODUCTION_BROWSER_URL ?? 'http://127.0.0.1:5174', channel: 'chrome', launchOptions: browserLaunchOptions },
})
