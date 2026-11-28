import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

/**
 * Bad network: the app's stylesheet must not block the startup screen (« connexion lente… »).
 * It loads in the background (data-app-css); main.tsx waits for it before showing the app.
 */
function nonBlockingAppCss(): Plugin {
  return {
    name: 'bd-non-blocking-app-css',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        /<link rel="stylesheet"( crossorigin)? href="(\/assets\/[^"]+\.css)">/g,
        `<link rel="stylesheet"$1 href="$2" media="print" onload="this.media='all'" data-app-css>`,
      )
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  
  return {
    plugins: [react(), nonBlockingAppCss()],
    server: {
      port: 5170,
      proxy: {
        '/api': {
          target: env.VITE_API_URL || 'http://localhost:3000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
        '/uploads': {
          target: env.VITE_API_URL || 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },
  }
})
