import { defineConfig, devices } from '@playwright/test';

/**
 * Проверки в настоящем браузере против запущенного стека (§15.4): infra/test/ui.test.sh
 * запускает их в закреплённом образе Playwright. Адрес и пароли — из окружения.
 */
export default defineConfig({
  testDir: './e2e',
  // Сценарий меняет данные стенда: один поток и без повторов, чтобы сбой был виден
  workers: 1,
  retries: 0,
  forbidOnly: process.env.CI !== undefined,
  reporter: [['list']],
  globalSetup: './e2e/forward.ts',
  use: {
    baseURL: process.env.SMOKE_URL ?? 'http://localhost:8080',
    locale: 'ru-RU',
    timezoneId: 'Asia/Almaty',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
