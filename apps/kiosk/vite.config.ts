import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readyPortalEntry } from './server/portalEntry.ts'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  let token = ''
  if (env.LOCAL_API_DEVICE_TOKEN_FILE) token = readFileSync(resolve(env.LOCAL_API_DEVICE_TOKEN_FILE), 'utf8').trim()
  const target = env.LOCAL_API_PROXY_TARGET ?? 'http://127.0.0.1:8000'
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(target)) throw new Error('Local API proxy must use IPv4 loopback')
  return {
    plugins: [react(), tailwindcss(), {
      name: 'loopback-local-api',
      configureServer(server) {
        server.middlewares.use('/portal-entry', async (request, response) => {
          response.setHeader('Content-Type', 'application/json')
          response.setHeader('Cache-Control', 'no-store')
          const host = request.headers.host
          const allowed = host === `127.0.0.1:${server.config.server.port}` || host === `localhost:${server.config.server.port}`
          if (!allowed || request.method !== 'GET' || request.url !== '/' || request.headers.origin && request.headers.origin !== `http://${host}` || request.headers['sec-fetch-site'] === 'cross-site') {
            response.statusCode = 403; response.end('{}'); return
          }
          try {
            response.end(JSON.stringify({ url: await readyPortalEntry() }))
          } catch { response.statusCode = 503; response.end('{}') }
        })
        server.middlewares.use('/local-api', (request, response, next) => {
          const host = request.headers.host
          const port = server.config.server.port
          const allowed = host === `127.0.0.1:${port}` || host === `localhost:${port}`
          const origin = request.headers.origin
          const sameOrigin = origin === `http://${host}` || (!origin && request.headers['sec-fetch-site'] === 'same-origin')
          if (!allowed || !sameOrigin || !token) {
            response.statusCode = token ? 403 : 503
            response.setHeader('Content-Type', 'application/json')
            response.end(JSON.stringify({ error: { code: 'local_proxy_unavailable' } })); return
          }
          next()
        })
      },
    }],
    server: { host: '127.0.0.1', port: 5173, strictPort: true,
      proxy: { '/local-api': { target, rewrite: path => path.replace(/^\/local-api/, '/api/v1'),
        configure(proxy) { proxy.on('proxyReq', request => { request.setHeader('Authorization', `Bearer ${token}`) }) },
      } },
    },
    build: { rollupOptions: { input: {
      kiosk: resolve(import.meta.dirname, 'index.html'),
      official: resolve(import.meta.dirname, 'official/index.html'),
    } } },
    test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], restoreMocks: true },
  }
})
