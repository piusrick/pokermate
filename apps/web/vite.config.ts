import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Content Security Policy for built pages (docs/DECISIONS.md): scripts only from this site,
 * no eval, no inline scripts or styles. Not added in `pnpm dev`, whose hot reload needs inline
 * scripts. frame-ancestors cannot be set in a meta tag; set it as a header when hosting.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  // Rooms: the room server's WebSocket is on this site (/ws) unless VITE_ROOM_SERVER_URL names another.
  `connect-src 'self'${process.env.VITE_ROOM_SERVER_URL ? ` ${new URL(process.env.VITE_ROOM_SERVER_URL).origin.replace(/^http/, 'ws')}` : ''}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'pokermate-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

function roomProxy() {
  const port = process.env.ROOM_SERVER_PORT ?? '8080';
  return {
    '/ws': { target: `ws://127.0.0.1:${port}`, ws: true },
    '/health': { target: `http://127.0.0.1:${port}` },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    contentSecurityPolicy(),
    // Offline mode: the service worker keeps every file of the app after the first visit.
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: {
        name: 'PokerMate',
        short_name: 'PokerMate',
        description: 'Play-money No-Limit Hold’em practice',
        theme_color: '#0f766e',
        background_color: '#f7fbfb',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,webp,json,webmanifest}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  // Rooms in `pnpm dev` and `vite preview`: pass /ws to a room server on port 8080
  // (`pnpm --filter @pokermate/server dev`, or ROOM_SERVER_PORT for tests).
  server: { proxy: roomProxy() },
  preview: { proxy: roomProxy() },
  build: {
    rolldownOptions: {
      output: {
        // Libraries change far less often than the app, so they get their own long-lived files.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'router', test: /node_modules[\\/]react-router[\\/]/ },
            { name: 'dexie', test: /node_modules[\\/]dexie[\\/]/ },
            { name: 'i18n', test: /node_modules[\\/](i18next|react-i18next)[\\/]/ },
          ],
        },
      },
    },
  },
});
