import { framedRoles } from './shared/games/werewolf-portraits';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [react(), tailwindcss(), VitePWA({
    registerType: 'prompt',
    includeAssets: ['favicon.svg', 'icons/*.png', 'art/credits.txt', 'art/effects/kanaworks/LICENSE.txt'],
    manifest: {
      name: 'BoardGameWithLu', short_name: 'WithLu', lang: 'vi',
      description: 'Hẹn nhau vào ván. Board game cùng nhóm bạn.',
      theme_color: '#091a2c', background_color: '#091a2c', display: 'standalone',
      start_url: '/', scope: '/',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: { navigateFallbackDenylist: [/^\/api\//], globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,woff2}'], globIgnores: ['**/role-atlas.png', '**/arena-role-tiles.webp', ...Array.from(framedRoles, role => `art/roles/${role}.webp`), '**/meme/**', '**/ArenaRoom-*'], cleanupOutdatedCaches: true },
  })],
  server: {
    watch: { ignored: ['**/test-results-multiplayer/**'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.dev.vars*'] },
    proxy: { '/api': { target: 'http://127.0.0.1:8791', ws: true } },
  },
});
