import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const allowedHosts = ['crm.tapmind.io', 'dev-crm.tapmind.io']
// Where the backend API runs — must match PORT in server/.env (default 4012).
// Override with API_TARGET=http://host:port if it runs elsewhere.
const apiTarget = process.env.API_TARGET || 'http://127.0.0.1:4012'
const proxy = {
  '/api': {
    target: apiTarget,
    changeOrigin: true,
  },
}

export default defineConfig({
  plugins: [react()],

  // `npm run dev` — local development only (hot reload, unminified, React
  // StrictMode double-runs every page's data load). Not for real users.
  server: {
    host: '0.0.0.0',
    port: 4011,
    strictPort: true,
    allowedHosts,
    proxy,
  },

  // `npm run build && npm run preview` — what CRM-FE (pm2) runs: serves the
  // optimized build from dist/ on the same port + /api proxy.
  preview: {
    host: '0.0.0.0',
    port: 4011,
    strictPort: true,
    allowedHosts,
    proxy,
  },
})
