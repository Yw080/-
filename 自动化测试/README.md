# 内容创作运营台 · Playwright 自动化测试

给 `../工作台`（原生 HTML + CSS + JS 的本地单页应用）配套的浏览器自动化测试，包含两种用法：

- **测试套件**：`@playwright/test` 编写，25 条用例，覆盖 8 个页面的主要交互与异常分支。
- **独立脚本**：`node e2e_script.mjs` 跑一遍完整用户旅程，逐页截图并输出报告。

同时提供 Playwright MCP 配置（`playwright-mcp.json`），可在支持 MCP 的客户端里用自然语言驱动同一套浏览器环境。

## 目录结构

```
自动化测试/
├─ server.mjs               # 零依赖静态服务器（给 Playwright 提供 http 源）
├─ playwright.config.mjs    # 测试配置：串行、chromium、HTML/JSON 报告
├─ tests/workbench.spec.js  # 25 条端到端用例
├─ e2e_script.mjs           # 独立脚本：完整旅程 + 截图 + 报告
├─ playwright-mcp.json      # Playwright MCP 服务器配置
└─ report/
   ├─ 测试报告.md            # 本次执行结果与发现的问题
   ├─ html/                  # Playwright HTML 报告（index.html）
   ├─ results.json           # 机器可读结果
   ├─ script-run.md/.json    # 脚本执行记录
   └─ screenshots/           # 11 张逐页截图
```

## 环境要求

- Node.js ≥ 18（本次在 Node 22 上验证）
- 首次运行需要下载 Chromium（约 130 MB）

国内网络下载浏览器可指定镜像：

```powershell
$env:PLAYWRIGHT_DOWNLOAD_HOST = "https://cdn.npmmirror.com/binaries/playwright"
npm install
npx playwright install chromium
```

## 运行方式

```powershell
cd 自动化测试
npm install
npx playwright install chromium

# 1) 跑全部用例（自动启动 127.0.0.1:4173 静态服务）
npx playwright test

# 2) 带界面观察执行过程
npx playwright test --headed

# 3) 查看 HTML 报告
npx playwright show-report report/html

# 4) 只跑独立脚本（换端口 4174，输出截图与 script-run.md）
node e2e_script.mjs
```

`playwright.config.mjs` 的 `webServer` 会自动执行 `node server.mjs`；如果端口已被占用，`reuseExistingServer` 会直接复用。

## 用例清单（25 条）

| 模块 | 用例 |
| --- | --- |
| 冒烟 / 导航 | 首页加载与 8 项导航、8 个页面切换 |
| 总览 | KPI、近 7 日趋势、热点/平台/近期选题面板 |
| 选题库 | 必填与平台校验、新建→编辑→三次推进→删除、状态筛选计数 |
| 热点池 | 一键转选题并保留来源、添加热点与来源筛选 |
| 素材库 | 添加与类型筛选、选题中关联素材、删除二次确认 |
| 发布日历 | 切月/回到今天、选日期、按日期排期新建 |
| 数据回流 | 互动率与平台汇总计算、无选题时拦截录入 |
| 搜索 | 当前页过滤与空结果、总览输入自动跳转选题库 |
| 主题 / 持久化 | 深色模式切换与刷新保持、数据刷新后仍在 |
| 数据管理 | 导出 JSON、导入覆盖、非法 JSON、清空/恢复示例 |
| 安全 / 健壮性 | XSS 转义、localStorage 损坏兜底、断网可用、375 窄屏适配 |

## Playwright MCP 用法

`playwright-mcp.json` 可直接放进支持 MCP 的客户端（Cursor / Claude Desktop / Cline 等）：

```json
{
  "mcpServers": {
    "playwright": {
      "command": "npx",
      "args": ["@playwright/mcp@latest", "--browser", "chromium", "--viewport-size", "1440x900"]
    }
  }
}
```

使用步骤：

1. 先启动被测应用：`node server.mjs`（或双击 `../工作台/start.bat`）。
2. 在 MCP 客户端里让 Playwright 打开 `http://127.0.0.1:4173/index.html`。
3. 之后可用自然语言驱动，例如：
   - 「打开选题库，截图当前页面」
   - 「点新建选题，标题填 X，勾选小红书后保存，确认列表出现这条」
   - 「切到深色模式，刷新页面，检查是否仍为深色」
   - 「读取 localStorage 里 content_ops_workbench_v1 的选题数量」

MCP 适合探索式验证；需要回归、断言和 CI 时用 `tests/workbench.spec.js`。

## 说明

- 测试通过 `context.route` 阻断所有非 `127.0.0.1` 请求，保证离线可复现，也验证了应用不依赖外网。
- 每条用例使用独立浏览器上下文；需要“空数据空间”的用例会先写入空的 `localStorage` 再刷新。
- 截图中的 toast 会在截图前清理，仅影响报告观感，不改变应用逻辑。
