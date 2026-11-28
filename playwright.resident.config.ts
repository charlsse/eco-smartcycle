import { browserLaunchOptions } from './playwright.resources'
import { defineConfig } from '@playwright/test'
export default defineConfig({testDir:'./tests/resident-browser',outputDir:'.tools/resident-playwright',workers:1,timeout:60000,use:{baseURL:process.env.RESIDENT_ORIGIN || 'http://127.0.0.1:5180',channel:'chrome', launchOptions: browserLaunchOptions,viewport:{width:1366,height:900}}})
