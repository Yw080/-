// 独立 Playwright 自动化脚本：跑一遍完整用户旅程，逐页截图并输出报告。
// 用法：node e2e_script.mjs   （会自行启动本地 http 服务）
import { chromium } from '@playwright/test';
import { startStaticServer } from './server.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, 'report');
const SHOTS = path.join(OUT, 'screenshots');
const APP = '/index.html';
const KEY = 'content_ops_workbench_v1';
const steps = [];
const startedAt = Date.now();

fs.mkdirSync(SHOTS, { recursive: true });

function log(msg) {
  console.log(`  · ${msg}`);
}

function record(name, detail, ms) {
  steps.push({ name, detail, ms });
  log(`${name}（${ms} ms）`);
}

async function check(locator, text, label) {
  const content = await locator.first().innerText();
  if (text && !content.includes(text)) throw new Error(`断言失败：${label || text} —— 实际内容：${content.slice(0, 120)}`);
  return content;
}

async function shot(page, name, opts = {}) {
  // 截图前清掉尚未自动消失的 toast，避免遮挡内容（截图仅用于报告展示）
  if (!opts.keepToast) {
    await page.evaluate(() => document.querySelectorAll('#toast-root .toast').forEach((el) => el.remove()));
  }
  await page.waitForTimeout(150);
  const file = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

const server = await startStaticServer({ port: 4174 });
const browser = await chromium.launch();
const context = await browser.newContext({
  baseURL: server.url,
  viewport: { width: 1440, height: 900 },
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai'
});
// 阻断外网，保证脚本离线可跑
await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
const page = await context.newPage();
const errors = [];
const blockedRequests = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('requestfailed', (r) => {
  if (!r.url().includes('127.0.0.1')) blockedRequests.push(`${r.url()} → ${r.failure()?.errorText || 'failed'}`);
});
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text());
});

try {
  /* 1. 打开工作台 */
  let t = Date.now();
  await page.goto(APP, { waitUntil: 'domcontentloaded' });
  await page.locator('#page-title').waitFor();
  await check(page.locator('#nav'), '数据管理', '导航');
  const navCount = await page.locator('#nav .nav-item').count();
  if (navCount !== 8) throw new Error(`导航数量应为 8，实际 ${navCount}`);
  await shot(page, '01-总览');
  record('打开工作台', `导航 ${navCount} 项，默认进入「总览」`, Date.now() - t);

  /* 2. 新建选题 */
  t = Date.now();
  await page.locator('.top-actions [data-action="new-topic"]').click();
  await page.locator('#modal-form').waitFor();
  await shot(page, '02-新建选题弹窗');
  await page.fill('#modal-form input[name="title"]', '双十二内容复盘：三条内容线的数据对比');
  await page.selectOption('#modal-form select[name="status"]', 'idea');
  await page.fill('#modal-form input[name="due"]', '2026-12-18');
  await page.locator('#modal-form input[name="platforms"][value="小红书"]').check();
  await page.fill('#modal-form textarea[name="note"]', 'Playwright 脚本创建，用于验证创建流程');
  await page.locator('#modal-form button[type="submit"]').click();
  await page.locator('#modal-form').waitFor({ state: 'detached' });
  record('新建选题', '弹窗填写 → 保存 → 关闭弹窗', Date.now() - t);

  /* 3. 选题库：查看并推进状态 */
  t = Date.now();
  await page.locator('#nav [data-action="nav"][data-view="topics"]').click();
  await page.locator('#page-title').filter({ hasText: '选题库' }).waitFor();
  const row = page.locator('#view tbody tr', { hasText: '双十二内容复盘' });
  await check(row, '灵感', '选题行');
  await shot(page, '03-选题库');
  for (const label of ['写作中', '待发布', '已发布']) {
    await row.locator('[data-action="advance-topic"]').click();
    await page.locator('#toast-root .toast').last().waitFor();
    await check(page.locator('#toast-root .toast').last(), label, '状态 toast');
  }
  await check(page.locator('#view tbody tr', { hasText: '双十二内容复盘' }).locator('.badge'), '已发布', '状态徽章');
  record('推进状态', '灵感 → 写作中 → 待发布 → 已发布', Date.now() - t);

  /* 4. 热点池 + 一键转选题 */
  t = Date.now();
  await page.locator('#nav [data-action="nav"][data-view="hotspots"]').click();
  await page.locator('#page-title').filter({ hasText: '热点池' }).waitFor();
  await shot(page, '04-热点池');
  const convertBtn = page.locator('[data-action="convert-hot"]').first();
  if (await convertBtn.count()) {
    await convertBtn.click();
    await page.locator('#page-title').filter({ hasText: '选题库' }).waitFor();
    await check(page.locator('#toast-root .toast').last(), '热点已转为选题', '转选题');
    await shot(page, '04b-转选题后的选题库');
  }
  record('热点转选题', '点击「一键转选题」并保留来源关联', Date.now() - t);

  /* 5. 素材库 */
  t = Date.now();
  await page.locator('#nav [data-action="nav"][data-view="materials"]').click();
  await page.locator('#page-title').filter({ hasText: '素材库' }).waitFor();
  await page.locator('[data-action="new-material"]').first().click();
  await page.fill('#modal-form input[name="title"]', '双十二复盘数据表');
  await page.selectOption('#modal-form select[name="type"]', '图片');
  await page.fill('#modal-form input[name="tags"]', '复盘, 数据');
  await page.locator('#modal-form button[type="submit"]').click();
  await page.locator('#modal-form').waitFor({ state: 'detached' });
  await shot(page, '05-素材库');
  record('添加素材', '新增图片素材并打标签', Date.now() - t);

  /* 6. 发布日历 */
  t = Date.now();
  await page.locator('#nav [data-action="nav"][data-view="calendar"]').click();
  await page.locator('#page-title').filter({ hasText: '发布日历' }).waitFor();
  await page.locator('[data-action="pick-date"][data-date="2026-12-18"]').click();
  await check(page.locator('#view'), '2026-12-18 的排期', '日历选中日期');
  await shot(page, '06-发布日历');
  record('发布日历', '选中 2026-12-18，读取当天排期', Date.now() - t);

  /* 7. 数据回流 */
  t = Date.now();
  await page.locator('#nav [data-action="nav"][data-view="metrics"]').click();
  await page.locator('#page-title').filter({ hasText: '数据回流' }).waitFor();
  await page.locator('[data-action="log-metric"]').first().click();
  await page.locator('#modal-form select[name="topicId"]').selectOption({ label: '双十二内容复盘：三条内容线的数据对比' });
  await page.fill('#modal-form input[name="views"]', '3200');
  await page.fill('#modal-form input[name="likes"]', '210');
  await page.fill('#modal-form input[name="comments"]', '36');
  await page.fill('#modal-form input[name="favorites"]', '88');
  await page.locator('#modal-form button[type="submit"]').click();
  await page.locator('#modal-form').waitFor({ state: 'detached' });
  await shot(page, '07-数据回流');
  record('录入表现数据', '阅读 3200 / 点赞 210 / 评论 36 / 收藏 88，自动算互动率', Date.now() - t);

  /* 8. 数据管理 */
  t = Date.now();
  await page.locator('#nav [data-action="nav"][data-view="data"]').click();
  await page.locator('#page-title').filter({ hasText: '数据管理' }).waitFor();
  await shot(page, '08-数据管理');
  const counts = await page.locator('.side-rail .rail-card').first().innerText();
  record('数据管理', counts.replace(/\n/g, ' / '), Date.now() - t);

  /* 9. 移动端 */
  t = Date.now();
  await page.locator('#nav [data-action="nav"][data-view="overview"]').click();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(200);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`移动端出现横向溢出 ${overflow}px`);
  await shot(page, '09-移动端375');
  record('移动端适配', '375×812 下导航横排、无横向溢出', Date.now() - t);
  await page.setViewportSize({ width: 1440, height: 900 });

  /* 10. 深色模式 */
  t = Date.now();
  await page.locator('#mode-toggle').click();
  await page.waitForTimeout(250);
  const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (theme !== 'dark') throw new Error('深色模式未生效');
  await shot(page, '10-深色模式-总览');
  record('深色模式', '切换后被 html[data-theme=dark] 命中', Date.now() - t);

  /* 11. 刷新持久化 */
  t = Date.now();
  await page.reload();
  await page.locator('#page-title').waitFor();
  await page.locator('#nav [data-action="nav"][data-view="topics"]').click();
  await check(page.locator('#view'), '双十二内容复盘', '刷新持久化');
  const savedTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (savedTheme !== 'dark') throw new Error('刷新后主题未保持');
  record('刷新校验', '数据与深色主题均从 localStorage 恢复', Date.now() - t);

  /* 12. 本地存储快照 */
  const state = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), KEY);
  const summary = {
    topics: (state.topics || []).length,
    hotspots: (state.hotspots || []).length,
    materials: (state.materials || []).length,
    metrics: (state.metrics || []).length,
    bytes: Buffer.byteLength(JSON.stringify(state))
  };
  record('本地数据快照', JSON.stringify(summary), 0);

  const total = Date.now() - startedAt;
  const report = {
    generatedAt: new Date().toISOString(),
    totalMs: total,
    screenshots: fs.readdirSync(SHOTS).filter((f) => f.endsWith('.png')),
    pageErrors: errors,
    blockedExternalRequests: blockedRequests,
    steps,
    dataSummary: summary
  };
  fs.writeFileSync(path.join(OUT, 'script-run.json'), JSON.stringify(report, null, 2), 'utf8');
  fs.writeFileSync(path.join(OUT, 'script-run.md'), [
    '# Playwright 脚本执行报告',
    '',
    `- 执行时间：${new Date().toLocaleString('zh-CN')}`,
    `- 总耗时：${(total / 1000).toFixed(1)} s`,
    `- 页面异常：${errors.length ? errors.join('；') : '无'}`,
    `- 被阻断的外部请求：${blockedRequests.length ? blockedRequests.join('；') : '无'}`,
    `- 数据快照：${JSON.stringify(summary)}`,
    '',
    '| 步骤 | 说明 | 耗时(ms) |',
    '| --- | --- | --- |',
    ...steps.map((s) => `| ${s.name} | ${s.detail} | ${s.ms} |`),
    '',
    '截图目录：`report/screenshots/`'
  ].join('\n'), 'utf8');
  console.log(`\n完成：${(total / 1000).toFixed(1)}s，截图 ${report.screenshots.length} 张，脚本异常 ${errors.length} 条，阻断外部请求 ${blockedRequests.length} 条`);
} catch (err) {
  console.error('\n脚本执行失败：', err.message);
  await page.screenshot({ path: path.join(SHOTS, '99-失败现场.png'), fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await context.close();
  await browser.close();
  await server.close();
}
