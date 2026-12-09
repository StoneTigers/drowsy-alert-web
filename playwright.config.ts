import { defineConfig } from '@playwright/test';

// E2E: 빌드된 앱을 vite preview로 띄우고, 크롬 가짜 카메라에 tests/media/*.y4m 영상을 넣는다.
// 영상이 없으면 먼저: python3 scripts/make-media.py
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    screenshot: 'off',
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
