import { defineConfig, devices } from '@playwright/test';

// Headless only. Never run with --headed (the Mac is in use).
const PORT = 4173;
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${PORT}/ketchup/`, headless: true },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], headless: true } }],
  webServer: {
    command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/ketchup/`,
    reuseExistingServer: false,
    timeout: 120000,
  },
});
