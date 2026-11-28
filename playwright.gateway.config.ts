import { browserLaunchOptions } from './playwright.resources'
﻿import { defineConfig } from '@playwright/test'
export default defineConfig({ testDir: './tests/gateway-browser', workers: 1, timeout: 90_000,
  use: { baseURL: process.env.BROWSER_BASE_URL ?? 'http://127.0.0.1:5175', channel: 'chrome', launchOptions: browserLaunchOptions, viewport: { width: 1366, height: 768 } },
})
