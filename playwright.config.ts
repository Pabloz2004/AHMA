// End-to-end tests in a real browser (Chromium). The test servers use the test database,
// the AI service in stub mode and the built web client (npm run test:e2e builds it first).
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const isWindows = process.platform === 'win32';
const python = path.join('ai-service', '.venv', isWindows ? 'Scripts' : 'bin', isWindows ? 'python.exe' : 'python');
const AI_PORT = 8101;
const API_PORT = 3100;

// The fake camera plays a rating-plate video written by e2e/global-setup.ts.
const fakeCameraFile = path.join(__dirname, '.test-output', 'fake-camera.y4m');
const fakeMedia = [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  `--use-file-for-fake-video-capture=${fakeCameraFile}`,
];

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['json', { outputFile: '.test-output/e2e.json' }]],
  outputDir: 'test-results',
  use: {
    baseURL: `http://localhost:${API_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    permissions: ['camera'],
    launchOptions: { args: fakeMedia },
  },
  projects: [
    { name: 'e2e', testIgnore: /screenshots\.spec\.ts/, use: { ...devices['Desktop Chrome'], permissions: ['camera'], launchOptions: { args: fakeMedia } } },
    { name: 'screenshots', testMatch: /screenshots\.spec\.ts/, use: { ...devices['Desktop Chrome'], deviceScaleFactor: 2, permissions: ['camera'], launchOptions: { args: fakeMedia } } },
  ],
  webServer: [
    {
      command: `"${python}" ai-service/service.py`,
      url: `http://127.0.0.1:${AI_PORT}/health`,
      env: { AI_MODE: 'stub', AI_SERVICE_PORT: String(AI_PORT) },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'node node_modules/tsx/dist/cli.mjs server/src/main.ts',
      url: `http://127.0.0.1:${API_PORT}/api/session`,
      env: {
        NODE_ENV: 'test',
        API_PORT: String(API_PORT),
        AI_SERVICE_URL: `http://127.0.0.1:${AI_PORT}`,
        AI_MODE: 'stub',
        RATE_LIMIT_REGISTER_MAX: '1000',
        RATE_LIMIT_LOGIN_MAX: '1000',
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
