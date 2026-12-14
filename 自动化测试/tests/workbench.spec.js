// 内容创作运营台 · Playwright 端到端测试
// 覆盖：8 个页面导航、选题/热点/素材 CRUD、状态流转、日历排期、数据回流、搜索、
//       明暗模式持久化、数据备份导入导出、XSS 转义、localStorage 损坏兜底、离线可用、响应式。
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const APP = '/index.html';
const KEY = 'content_ops_workbench_v1';
const MODE_KEY = 'content_ops_workbench_mode';
const EMPTY = { version: '1.0.0', topics: [], hotspots: [], materials: [], metrics: [], settings: {} };
const BASE_HOST = '127.0.0.1';

/* ------------------------------ 通用工具 ------------------------------ */

// 阻断外网请求，保证测试可离线、可复现（应用本身不依赖外网）
test.beforeEach(async ({ context, baseURL }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
});

async function openApp(page) {
  await page.goto(APP);
  await expect(page.locator('#page-title')).toHaveText('总览');
}

// 清空本地数据后重新加载，得到“全空”数据空间
async function openClean(page) {
  await page.goto(APP);
  await page.evaluate(({ key, modeKey, data }) => {
    localStorage.clear();
    localStorage.setItem(key, JSON.stringify(data));
    localStorage.removeItem(modeKey);
  }, { key: KEY, modeKey: MODE_KEY, data: EMPTY });
  await page.reload();
  await expect(page.locator('#page-title')).toHaveText('总览');
}

async function gotoView(page, view, title) {
  await page.locator(`#nav [data-action="nav"][data-view="${view}"]`).click();
  await expect(page.locator('#page-title')).toHaveText(title);
}

function toast(page) {
  return page.locator('#toast-root .toast').last();
}

async function createTopic(page, { title, status, due, platforms = ['公众号'], note = '' } = {}) {
  await page.locator('.top-actions [data-action="new-topic"]').click();
  await expect(page.locator('#modal-form')).toBeVisible();
  await page.fill('#modal-form input[name="title"]', title);
  if (status) await page.selectOption('#modal-form select[name="status"]', status);
  if (due) await page.fill('#modal-form input[name="due"]', due);
  for (const p of platforms) await page.locator(`#modal-form input[name="platforms"][value="${p}"]`).check();
  if (note) await page.fill('#modal-form textarea[name="note"]', note);
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(page.locator('#modal-form')).toHaveCount(0);
}

async function confirmDialog(page) {
  await expect(page.locator('#modal-form')).toBeVisible();
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(page.locator('#modal-form')).toHaveCount(0);
}

function topicRow(page, title) {
  return page.locator('#view tbody tr', { hasText: title });
}

/* ------------------------------ 01 冒烟与导航 ------------------------------ */

test('冒烟：首页加载成功，导航 8 项与版本信息就位', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#nav .nav-item')).toHaveCount(8);
  await expect(page.locator('#version-label')).toContainText('v1.0.0');
  await expect(page.locator('#crumb')).toHaveText('CONTENT OPS · 总览');
  await expect(page.locator('.kpi-column .card.stat')).toHaveCount(4);
});

test('导航：8 个页面标题与关键内容正确切换', async ({ page }) => {
  await openApp(page);
  const pages = [
    ['topics', '选题库', '选题列表'],
    ['hotspots', '热点池', '热点池'],
    ['materials', '素材库', '素材库'],
    ['calendar', '发布日历', '排期'],
    ['metrics', '数据回流', '各平台累计阅读'],
    ['build', '搭建记录', '搭建时间线'],
    ['data', '数据管理', '数据备份'],
    ['overview', '总览', '近 7 日阅读趋势']
  ];
  for (const [view, title, marker] of pages) {
    await gotoView(page, view, title);
    await expect(page.locator(`[data-action="nav"][data-view="${view}"]`)).toHaveClass(/active/);
    await expect(page.locator('#view')).toContainText(marker);
  }
});

test('总览：KPI、趋势图与热点/选题面板渲染正常', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.chart .bar-col')).toHaveCount(7);
  await expect(page.locator('#view')).toContainText('热点速览');
  await expect(page.locator('#view')).toContainText('近期选题');
  await expect(page.locator('#view')).toContainText('平台表现');
  const firstKpi = page.locator('.kpi-column .card.stat').first();
  await expect(firstKpi).toContainText('本周待发布');
});

/* ------------------------------ 02 选题 ------------------------------ */

test('选题：必填与平台校验会阻止无效提交', async ({ page }) => {
  await openClean(page);
  await page.locator('.top-actions [data-action="new-topic"]').click();
  // 平台默认勾选「公众号」，取消后提交应被应用层拦截（弹窗不关闭）
  await page.locator('#modal-form input[name="platforms"][value="公众号"]').uncheck();
  await page.fill('#modal-form input[name="title"]', '校验用选题');
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(toast(page)).toContainText('至少选择一个目标平台');
  await expect(page.locator('#modal-form')).toBeVisible();
  // 标题为空时由 HTML required 原生校验拦截，不应产生数据
  await page.fill('#modal-form input[name="title"]', '');
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(page.locator('#modal-form')).toBeVisible();
  await page.locator('#modal-form [data-action="close-modal"]').first().click();
  await expect(page.locator('#modal-form')).toHaveCount(0);
});

test('选题：新建 → 编辑 → 推进到已发布 → 删除 全链路', async ({ page }) => {
  await openClean(page);
  await createTopic(page, { title: '自动化测试选题', platforms: ['公众号', '小红书'], note: '由 Playwright 创建' });
  await expect(toast(page)).toContainText('选题已创建');
  await gotoView(page, 'topics', '选题库');
  const row = topicRow(page, '自动化测试选题');
  await expect(row).toHaveCount(1);
  await expect(row.locator('.badge')).toHaveText('灵感');

  // 推进三次：灵感 → 写作中 → 待发布 → 已发布
  for (const status of ['写作中', '待发布', '已发布']) {
    await row.locator('[data-action="advance-topic"]').click();
    await expect(toast(page)).toContainText(`状态已更新为「${status}」`);
    await expect(topicRow(page, '自动化测试选题').locator('.badge')).toHaveText(status);
  }
  await expect(row.locator('[data-action="advance-topic"]')).toHaveCount(0);
  await expect(row.locator('[data-action="log-metric"]')).toHaveCount(1);

  // 编辑标题
  await row.locator('[data-action="edit-topic"]').click();
  await expect(page.locator('#modal-form input[name="title"]')).toHaveValue('自动化测试选题');
  await page.fill('#modal-form input[name="title"]', '自动化测试选题（已改名）');
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(toast(page)).toContainText('选题已更新');
  await expect(topicRow(page, '自动化测试选题（已改名）')).toHaveCount(1);

  // 删除：先取消，再确认
  await topicRow(page, '自动化测试选题（已改名）').locator('[data-action="delete-topic"]').click();
  await page.locator('#modal-form [data-action="close-modal"]').first().click();
  await expect(topicRow(page, '自动化测试选题（已改名）')).toHaveCount(1);
  await topicRow(page, '自动化测试选题（已改名）').locator('[data-action="delete-topic"]').click();
  await confirmDialog(page);
  await expect(toast(page)).toContainText('选题已删除');
  await expect(topicRow(page, '自动化测试选题（已改名）')).toHaveCount(0);
  await expect(page.locator('#view')).toContainText('没有匹配的选题');
});

test('选题：状态筛选与左栏计数一致', async ({ page }) => {
  await openClean(page);
  await createTopic(page, { title: '灵感选题A' });
  await createTopic(page, { title: '写作中选题B', status: 'writing' });
  await gotoView(page, 'topics', '选题库');
  await expect(page.locator('[data-action="status-filter"][data-status="all"] .rail-count')).toHaveText('2');
  await page.locator('[data-action="status-filter"][data-status="writing"]').click();
  await expect(page.locator('#view')).toContainText('· 1 条');
  await expect(topicRow(page, '写作中选题B')).toHaveCount(1);
  await expect(topicRow(page, '灵感选题A')).toHaveCount(0);
  await page.locator('[data-action="status-filter"][data-status="idea"]').click();
  await expect(topicRow(page, '灵感选题A')).toHaveCount(1);
  await expect(topicRow(page, '写作中选题B')).toHaveCount(0);
});

/* ------------------------------ 03 热点池 ------------------------------ */

test('热点：一键转选题后跳转选题库并保留来源关联', async ({ page }) => {
  await openApp(page);
  await gotoView(page, 'hotspots', '热点池');
  // 示例数据里 2 条已转化、1 条未转化
  await expect(page.locator('[data-action="convert-hot"]')).toHaveCount(1);
  await page.locator('[data-action="convert-hot"]').first().click();
  await expect(page.locator('#page-title')).toHaveText('选题库');
  await expect(toast(page)).toContainText('热点已转为选题，来源关联已保留');
  const row = topicRow(page, '新手理财避坑指南');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('新手理财避坑指南'); // 关联热点列
  await gotoView(page, 'hotspots', '热点池');
  await expect(page.locator('[data-action="convert-hot"]')).toHaveCount(0);
  await expect(page.locator('#view')).toContainText('已转化 3 / 3 条热点');
});

test('热点：添加热点、来源筛选与热度展示', async ({ page }) => {
  await openClean(page);
  await gotoView(page, 'hotspots', '热点池');
  await page.locator('[data-action="new-hot"]').first().click();
  await page.fill('#modal-form input[name="title"]', 'Playwright 自动化热点');
  await page.fill('#modal-form input[name="source"]', '自动化测试源');
  await page.fill('#modal-form input[name="heat"]', '88');
  await page.fill('#modal-form input[name="url"]', 'https://example.com/e2e');
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(toast(page)).toContainText('热点已添加');
  await expect(page.locator('#view')).toContainText('热度 88');
  await page.locator('[data-action="source-filter"][data-source="自动化测试源"]').click();
  await expect(page.locator('#view .hot-card')).toHaveCount(1);
  await expect(page.locator('#view .hot-card')).toContainText('Playwright 自动化热点');
});

/* ------------------------------ 04 素材库 ------------------------------ */

test('素材：添加素材、类型筛选并可在选题中关联', async ({ page }) => {
  await openClean(page);
  await gotoView(page, 'materials', '素材库');
  await page.locator('[data-action="new-material"]').first().click();
  await page.fill('#modal-form input[name="title"]', 'E2E 素材图');
  await page.selectOption('#modal-form select[name="type"]', '图片');
  await page.fill('#modal-form input[name="tags"]', '自动化, 配图');
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(toast(page)).toContainText('素材已添加');
  await page.locator('[data-action="material-type-filter"][data-type="图片"]').click();
  await expect(page.locator('#view .material-card')).toHaveCount(1);

  // 在选题编辑弹窗中勾选素材，保存后重新打开仍是勾选状态
  await createTopic(page, { title: '关联素材的选题' });
  await gotoView(page, 'topics', '选题库');
  await topicRow(page, '关联素材的选题').locator('[data-action="edit-topic"]').click();
  const materialItem = page.locator('#modal-form .check-item', { hasText: 'E2E 素材图' });
  await expect(materialItem).toHaveCount(1);
  await materialItem.locator('input[type="checkbox"]').check();
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(toast(page)).toContainText('选题已更新');
  await topicRow(page, '关联素材的选题').locator('[data-action="edit-topic"]').click();
  await expect(page.locator('#modal-form .check-item', { hasText: 'E2E 素材图' }).locator('input')).toBeChecked();
});

test('素材：删除需要二次确认，取消后素材保留', async ({ page }) => {
  await openClean(page);
  await gotoView(page, 'materials', '素材库');
  await page.locator('[data-action="new-material"]').first().click();
  await page.fill('#modal-form input[name="title"]', '待删除素材');
  await page.locator('#modal-form button[type="submit"]').click();
  await page.locator('#view .material-card').first().locator('[data-action="delete-material"]').click();
  await page.locator('#modal-form [data-action="close-modal"]').first().click();
  await expect(page.locator('#view .material-card')).toHaveCount(1);
  await page.locator('#view .material-card').first().locator('[data-action="delete-material"]').click();
  await confirmDialog(page);
  await expect(toast(page)).toContainText('素材已删除');
  await expect(page.locator('#view .material-card')).toHaveCount(0);
});

/* ------------------------------ 05 发布日历 ------------------------------ */

test('日历：切换月份、选择日期并按日期排期新建', async ({ page }) => {
  await openClean(page);
  await gotoView(page, 'calendar', '发布日历');
  const head = page.locator('.cal-head h2');
  const startText = await head.innerText();           // 例：2026 年 12 月
  const startMonth = startText.match(/(\d{4})\s*年\s*(\d{1,2})\s*月/);
  expect(startMonth).not.toBeNull();

  await page.locator('[data-action="cal-next"]').click();
  const nextMonth = await head.innerText();
  expect(nextMonth).not.toBe(startText);
  await page.locator('[data-action="cal-prev"]').click();
  await expect(head).toHaveText(startText);
  await page.locator('[data-action="cal-next"]').click();
  await page.locator('[data-action="cal-today"]').click();
  await expect(head).toHaveText(startText);

  // 在当前月 15 号新建排期
  const y = Number(startMonth[1]);
  const m = Number(startMonth[2]);
  const due = `${y}-${String(m).padStart(2, '0')}-15`;
  await page.locator(`[data-action="pick-date"][data-date="${due}"]`).click();
  await expect(page.locator('#view')).toContainText(`${due} 的排期`);
  await page.locator('#view [data-action="new-topic"]').click();
  await expect(page.locator('#modal-form input[name="due"]')).toHaveValue(due);
  await page.fill('#modal-form input[name="title"]', '15 号排期选题');
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(toast(page)).toContainText('选题已创建');
  await expect(page.locator(`[data-action="pick-date"][data-date="${due}"]`)).toContainText('15 号排期选题');
  await expect(page.locator('#view tbody')).toContainText('15 号排期选题');
});

/* ------------------------------ 06 数据回流 ------------------------------ */

test('数据回流：录入数据后互动率与平台汇总计算正确', async ({ page }) => {
  await openClean(page);
  await createTopic(page, { title: '数据回流测试选题', status: 'published', platforms: ['公众号'] });
  await gotoView(page, 'metrics', '数据回流');
  await page.locator('[data-action="log-metric"]').first().click();
  await expect(page.locator('#modal-form select[name="topicId"]')).toContainText('数据回流测试选题');
  await page.fill('#modal-form input[name="views"]', '1000');
  await page.fill('#modal-form input[name="likes"]', '50');
  await page.fill('#modal-form input[name="comments"]', '20');
  await page.fill('#modal-form input[name="favorites"]', '30');
  await page.locator('#modal-form button[type="submit"]').click();
  await expect(toast(page)).toContainText('数据已录入');

  // (50+20+30)/1000 = 10.0%
  const row = page.locator('#view tbody tr').first();
  await expect(row).toContainText('1,000');
  await expect(row).toContainText('10.0%');
  await expect(page.locator('#view')).toContainText('本月阅读');
  await expect(page.locator('#view .hbar-row')).toContainText('公众号');
  await expect(page.locator('#view .hbar-row')).toContainText('1,000');
  await gotoView(page, 'overview', '总览');
  await expect(page.locator('.kpi-column')).toContainText('1,000');
});

test('数据回流：没有选题时录入会被提示拦截', async ({ page }) => {
  await openClean(page);
  await gotoView(page, 'metrics', '数据回流');
  await page.locator('[data-action="log-metric"]').first().click();
  await expect(toast(page)).toContainText('请先创建一个选题');
  await expect(page.locator('#modal-form')).toHaveCount(0);
});

/* ------------------------------ 07 搜索 ------------------------------ */

test('搜索：当前页关键词过滤与空结果引导', async ({ page }) => {
  await openApp(page);
  await gotoView(page, 'topics', '选题库');
  await expect(page.locator('#view')).toContainText('· 6 条');
  await page.fill('#global-search', '城市漫步');
  await expect(page.locator('#view tbody tr')).toHaveCount(1);
  await expect(topicRow(page, '周末城市漫步路线合集')).toHaveCount(1);
  await page.fill('#global-search', '不存在的关键词XYZ');
  await expect(page.locator('#view tbody tr')).toHaveCount(0);
  await expect(page.locator('#view')).toContainText('没有匹配的选题');
  await page.fill('#global-search', '');
  await expect(page.locator('#view tbody tr')).toHaveCount(6);
});

test('搜索：在总览输入关键词自动切换到选题库', async ({ page }) => {
  await openApp(page);
  await page.fill('#global-search', '剪辑');
  await expect(page.locator('#page-title')).toHaveText('选题库');
  await expect(page.locator('#view tbody tr')).toHaveCount(1);
  await expect(topicRow(page, '三款剪辑工具实测对比')).toHaveCount(1);
});

/* ------------------------------ 08 主题与持久化 ------------------------------ */

test('主题：深色模式切换并在刷新后保持', async ({ page }) => {
  await openApp(page);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.locator('#mode-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(toast(page)).toContainText('已切换到深色模式');
  await expect(page.locator('#mode-toggle')).toContainText('浅色');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const saved = await page.evaluate((k) => localStorage.getItem(k), MODE_KEY);
  expect(saved).toBe('dark');
});

test('持久化：新建数据刷新后仍在（localStorage）', async ({ page }) => {
  await openClean(page);
  await createTopic(page, { title: '刷新后仍存在的选题' });
  await page.reload();
  await gotoView(page, 'topics', '选题库');
  await expect(topicRow(page, '刷新后仍存在的选题')).toHaveCount(1);
  const raw = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), KEY);
  expect(raw.topics.length).toBe(1);
});

/* ------------------------------ 09 数据管理 ------------------------------ */

test('数据管理：导出备份文件名与 JSON 内容正确', async ({ page }) => {
  await openApp(page);
  await gotoView(page, 'data', '数据管理');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="export"]').click()
  ]);
  expect(download.suggestedFilename()).toMatch(/^内容创作运营台-备份-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(json).toHaveProperty('topics');
  expect(json.topics.length).toBe(6);
  expect(json.hotspots.length).toBe(3);
  expect(json.materials.length).toBe(5);
  expect(toast(page)).toContainText('备份文件已导出');
});

test('数据管理：导入备份覆盖现有数据', async ({ page }) => {
  await openClean(page);
  const backup = {
    version: '1.0.0',
    topics: [{ id: 't_import', title: '导入进来的选题', status: 'idea', due: '2026-12-20', platforms: ['知乎'], source: 'manual', hotId: null, materialIds: [], note: '', createdAt: '2026-12-14' }],
    hotspots: [], materials: [], metrics: [], settings: {}
  };
  const tmp = path.join(os.tmpdir(), `e2e-import-${Date.now()}.json`);
  fs.writeFileSync(tmp, JSON.stringify(backup), 'utf8');

  await gotoView(page, 'data', '数据管理');
  const chooserPromise = page.waitForEvent('filechooser');
  await page.locator('[data-action="import"]').click();
  const chooser = await chooserPromise;
  await chooser.setFiles(tmp);
  await confirmDialog(page);
  await expect(toast(page)).toContainText('数据已导入');
  await gotoView(page, 'topics', '选题库');
  await expect(page.locator('#view tbody tr')).toHaveCount(1);
  await expect(topicRow(page, '导入进来的选题')).toHaveCount(1);
});

test('数据管理：非法 JSON 导入提示失败且不覆盖数据', async ({ page }) => {
  await openApp(page);
  const tmp = path.join(os.tmpdir(), `e2e-bad-${Date.now()}.json`);
  fs.writeFileSync(tmp, '{ 这不是合法 JSON', 'utf8');
  await gotoView(page, 'data', '数据管理');
  const chooserPromise = page.waitForEvent('filechooser');
  await page.locator('[data-action="import"]').click();
  const chooser = await chooserPromise;
  await chooser.setFiles(tmp);
  await expect(toast(page)).toContainText('导入失败');
  await expect(page.locator('#modal-form')).toHaveCount(0);
  await gotoView(page, 'topics', '选题库');
  await expect(page.locator('#view')).toContainText('· 6 条');
});

test('数据管理：清空数据与恢复示例数据（二次确认）', async ({ page }) => {
  await openApp(page);
  await gotoView(page, 'data', '数据管理');
  await page.locator('[data-action="clear-data"]').click();
  await confirmDialog(page);
  await expect(toast(page)).toContainText('数据已清空');
  await expect(page.locator('#view')).toContainText('0');
  await gotoView(page, 'topics', '选题库');
  await expect(page.locator('#view')).toContainText('没有匹配的选题');
  await gotoView(page, 'data', '数据管理');
  await page.locator('[data-action="seed-data"]').click();
  await confirmDialog(page);
  await expect(toast(page)).toContainText('示例数据已恢复');
  await gotoView(page, 'topics', '选题库');
  await expect(page.locator('#view')).toContainText('· 6 条');
});

/* ------------------------------ 10 安全与健壮性 ------------------------------ */

test('安全：标题输入 HTML/脚本被转义且不执行', async ({ page }) => {
  await openClean(page);
  const payload = '<img src=x onerror="window.__pwned=1">注入测试';
  await createTopic(page, { title: payload });
  await gotoView(page, 'topics', '选题库');
  const cell = page.locator('#view td .topic-title').first();
  await expect(cell).toHaveText(payload);                       // 以纯文本显示
  await expect(page.locator('#view td .topic-title img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
});

test('健壮性：localStorage 数据损坏时回退示例数据并提示', async ({ page }) => {
  await openApp(page);
  await page.evaluate((k) => localStorage.setItem(k, '{ broken json'), KEY);
  await page.reload();
  await expect(toast(page)).toContainText('本地数据读取失败，已载入示例数据');
  await expect(page.locator('#page-title')).toHaveText('总览');
  await expect(page.locator('.kpi-column .card.stat')).toHaveCount(4);
  await expect(page.locator('#view tbody')).toHaveCount(0); // 总览无表格
  await gotoView(page, 'topics', '选题库');
  await expect(page.locator('#view')).toContainText('· 6 条');
});

test('离线：阻断全部第三方请求后应用仍完整可用', async ({ page, request }) => {
  // beforeEach 已阻断外网；这里额外断言页面没有因外部依赖而卡住
  await page.goto(APP);
  await expect(page.locator('#page-title')).toHaveText('总览');
  await expect(page.locator('#nav .nav-item')).toHaveCount(8);
  const failed = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter((e) => e.name.startsWith('http') && !e.name.includes('127.0.0.1'))
    .map((e) => e.name));
  test.info().annotations.push({ type: '外部依赖', description: failed.join(', ') || '无' });
});

/* ------------------------------ 11 响应式 ------------------------------ */

test('响应式：375×812 无横向溢出且导航横排', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openApp(page);
  const sidebarWidth = await page.locator('.sidebar').evaluate((el) => el.getBoundingClientRect().width);
  expect(Math.round(sidebarWidth)).toBe(375);
  const navDisplay = await page.locator('#nav').evaluate((el) => getComputedStyle(el).display);
  expect(navDisplay).toBe('flex');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.locator('#global-search')).toBeVisible();
  await expect(page.locator('#mode-toggle')).toBeVisible();
});
