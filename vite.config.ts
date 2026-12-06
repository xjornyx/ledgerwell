/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Content Security Policy: the browser may only run this app's own scripts and may only
 * talk to this site and the configured Supabase project. This blocks injected scripts and
 * data being sent anywhere else, even if some text slipped past other checks.
 */
function csp(supabaseUrl: string | undefined): Plugin {
  let api = ''
  if (supabaseUrl) {
    const u = new URL(supabaseUrl)
    api = ` ${u.origin} ${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}`
  }
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${api}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
  return {
    name: 'ledgerwell-csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`),
  }
}

// base './' lets the same build run from a web server, a phone (Capacitor) or a desktop shell.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
  base: './',
  server: { host: true },
  preview: { host: true },
  // The security suite needs a running Supabase; it has its own config (vitest.security.config.ts).
  test: { exclude: ['**/node_modules/**', 'security/**'] },
  plugins: [
    react(),
    csp(env.VITE_SUPABASE_URL),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered from src/main.tsx, which also reloads the page when a new version is published.
      injectRegister: false,
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Ledgerwell – Small Business Accounting',
        short_name: 'Ledgerwell',
        description: 'Invoicing, bookkeeping, receipts, payroll and reports for small businesses.',
        theme_color: '#10202b',
        background_color: '#f6f8fa',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png}'], maximumFileSizeToCacheInBytes: 4_000_000 },
    }),
  ],
}
})
