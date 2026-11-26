import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(({mode}) => {
  const target = loadEnv(mode, process.cwd(), '').RESIDENT_API_TARGET || 'http://127.0.0.1:8002'
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(target)) throw new Error('Resident development API must use loopback')
  return {
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5174, strictPort: true, proxy: {
    // Never proxy /api/v1, /local-api, device or gateway paths from this application.
    '/resident-api': { target, changeOrigin: false },
  } },
  }
})
