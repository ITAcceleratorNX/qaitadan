/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// По умолчанию — backend из npm run start:dev. API_TARGET=http://localhost:8080 —
// стенд infra/local/up.sh: адрес стенда подставляется и в Origin, его проверяет backend
const apiTarget = process.env.API_TARGET ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  build: {
    // Мелкие файлы (часть шрифтов) Vite встраивает как data:, а CSP разрешает шрифты
    // только с нашего адреса (font-src 'self', infra/web/Caddyfile)
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
        headers: { origin: apiTarget },
      },
    },
  },
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost:5173' } },
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
