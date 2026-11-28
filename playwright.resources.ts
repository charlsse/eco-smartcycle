/** Optional CI resource bounds; these do not disable browser security features. */
export const browserLaunchOptions = process.env.SMARTCYCLE_LOW_MEMORY === '1'
  ? { args: ['--renderer-process-limit=2', '--js-flags=--max-old-space-size=96 --max-semi-space-size=1', '--disable-gpu'] }
  : {}
