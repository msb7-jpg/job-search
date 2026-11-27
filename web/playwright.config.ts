import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const e2eDataDir = path.join(os.tmpdir(), 'job_search_e2e_data');
const systemChromium = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find(
  candidate => fs.existsSync(candidate)
);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: 'http://127.0.0.1:15173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions: systemChromium ? { executablePath: systemChromium } : undefined,
  },
  webServer: [
    {
      command: 'uv run python -m tests.e2e.e2e_server',
      cwd: '..',
      url: 'http://127.0.0.1:18000/api/health',
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        DATA_DIR: e2eDataDir,
        DATABASE_PATH: path.join(e2eDataDir, 'job_search.db'),
        LLM_BASE_URL: 'http://127.0.0.1:18765/v1',
        LLM_MODEL_NAME: 'fake-e2e-model',
        LLM_API_KEY: 'fake-e2e-key',
      },
    },
    {
      command: 'VITE_API_PROXY_TARGET=http://127.0.0.1:18000 bun run dev --port 15173 --host 127.0.0.1',
      url: 'http://127.0.0.1:15173',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
