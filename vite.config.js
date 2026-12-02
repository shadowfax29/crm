import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 4001,
    strictPort: true,
    allowedHosts: true,
    // So port-forward / network access only needs 4001 (API proxied)
    // IPv6 loopback avoids collisions with tools that auto-forward 127.0.0.1 on active ports.
    proxy: {
      '/api': {
        target: 'http://[::1]:4000',
        changeOrigin: true,
      },
    },
  },
})
