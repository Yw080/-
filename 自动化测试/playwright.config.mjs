// Playwright 测试配置（适用于 @playwright/test 与 Playwright MCP 复用同一套 http 源）
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT || 4173);
const BASE = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './tests',
  timeout: 40_000,
  expect: { timeout: 6_000 },
  fullyParallel: false,          // 同一浏览器数据空间，串行执行更稳定
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'report/html', open: 'never' }],
    ['json', { outputFile: 'report/results.json' }]
  ],
  use: {
    baseURL: BASE,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }
  ],
  webServer: {
    command: 'node server.mjs',
    url: `${BASE}/index.html`,
    reuseExistingServer: true,
    timeout: 20_000
  }
});
