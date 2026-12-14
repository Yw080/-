/* 内容创作运营台 - 主逻辑（原生 JavaScript，零依赖） */
(() => {
  'use strict';

  const STORAGE_KEY = 'content_ops_workbench_v1';
  const MODE_KEY = 'content_ops_workbench_mode';
  const APP_VERSION = '1.0.0';

  const PLATFORMS = [
    { name: '公众号', color: 'var(--pf-wechat)' },
    { name: '小红书', color: 'var(--pf-xhs)' },
    { name: '抖音', color: 'var(--pf-douyin)' },
    { name: 'B站', color: 'var(--pf-bili)' },
    { name: '知乎', color: 'var(--pf-zhihu)' },
    { name: '微博', color: 'var(--pf-weibo)' }
  ];
  const STATUS = {
    idea:      { label: '灵感',   cls: 'badge-idea',      next: 'writing' },
    writing:   { label: '写作中', cls: 'badge-writing',   next: 'scheduled' },
    scheduled: { label: '待发布', cls: 'badge-scheduled', next: 'published' },
    published: { label: '已发布', cls: 'badge-published', next: null }
  };
  const MATERIAL_TYPES = ['文章', '图片', '链接', '视频', '灵感'];
  const NAV = [
    { id: 'overview', label: '总览' },
    { id: 'topics', label: '选题库' },
    { id: 'hotspots', label: '热点池' },
    { id: 'materials', label: '素材库' },
    { id: 'calendar', label: '发布日历' },
    { id: 'metrics', label: '数据回流' },
    { id: 'build', label: '搭建记录' },
    { id: 'data', label: '数据管理' }
  ];
  const TITLES = {
    overview: '总览', topics: '选题库', hotspots: '热点池', materials: '素材库',
    calendar: '发布日历', metrics: '数据回流', build: '搭建记录', data: '数据管理'
  };
  const BUILD_INFO = [
    { date: '2026-12-13 · 01', title: '确定主题与范围', detail: '按选择确定内容创作运营台：选题库、热点池、素材库、发布日历、数据回流。' },
    { date: '2026-12-13 · 02', title: '技术选型', detail: '原生 HTML + CSS + JavaScript，零依赖、无构建步骤，双击 index.html 即可运行。' },
    { date: '2026-12-13 · 03', title: '核心功能', detail: '选题与素材增删改查、状态流转、按月排期、多平台数据录入与表现分析。' },
    { date: '2026-12-13 · 04', title: '特色模块', detail: '热点一键转选题并保留来源关联；发布状态与数据回流形成内容闭环。' },
    { date: '2026-12-13 · 05', title: '稳定性与安全', detail: '本地存储异常兜底、JSON 导入导出、删除二次确认；无第三方 CDN、无硬编码密钥。' },
    { date: '2026-12-13 · 06', title: '界面重设计', detail: '按用户反馈推翻此前四套主题，最终采用数据仪表盘风格：深色侧栏、大数字 KPI、紧凑数据表与图表网格，仅保留一套界面。' },
    { date: '2026-12-13 · 07', title: '总览布局重排', detail: 'KPI 改为左侧竖列，右侧放置放大阅读趋势图、热点/平台双栏与近期选题，重点更集中。' },
    { date: '2026-12-13 · 08', title: '全站布局统一', detail: '选题库/热点池/素材库把筛选移到左栏，日历左栏放月度概览与图例，数据回流左栏放 KPI，搭建记录与数据管理左栏放摘要；主内容区集中在右侧。' },
    { date: '2026-12-13 · 09', title: '视觉语言升级', detail: '改为「编辑部作战板」风格：编号导航、硬边框与偏移阴影、珊瑚红点缀、荧光绿标签、等宽字体与超大数字，避免常见后台的审美疲劳。' },
    { date: '2026-12-13 · 10', title: '收敛配色', detail: '用户反馈上一版过艳，改为「印刷编辑部」风格：黑白灰为底、深蓝为唯一强调色、赭石作极少量点缀，去掉偏移阴影和荧光色，靠线条与字体层级保持辨识度。' },
    { date: '2026-12-13 · 11', title: '边角圆润化', detail: '用户觉得太方正：卡片圆角 10px、按钮与标签 7px、小元素 5px，保留配色、布局与全部功能。' },
    { date: '2026-12-13 · 12', title: '一键启动', detail: '新增 start.bat，双击即可切换到脚本所在目录并用默认浏览器打开 index.html；缺少入口文件时给出提示。' },
    { date: '2026-12-13 · 13', title: '品牌标识', detail: '左上角 Logo 从单独的字母 C 换成稿件文档图标，与内容创作主题对应。' },
    { date: '2026-12-13 · 14', title: '明暗模式', detail: '顶栏新增浅色 / 深色切换，沿用印刷编辑部配色体系，选择保存在本地，刷新后保留。' }
  ];

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const offsetDate = (n) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + n);
    return iso(d);
  };
  const fmtMD = (s) => (s && s.length >= 10) ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : '未排期';
  const fmtNum = (n) => Number(n || 0).toLocaleString('zh-CN');
  const monthKey = (s) => String(s || '').slice(0, 7);
  const platformColor = (name) => (PLATFORMS.find((p) => p.name === name) || { color: '#94a3b8' }).color;
  const safeUrl = (u) => {
    const s = String(u || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  };
  const statusOf = (t) => STATUS[t && t.status] || STATUS.idea;
  const topicById = (id) => state.topics.find((t) => t.id === id);
  const hotById = (id) => state.hotspots.find((h) => h.id === id);

  /* ---------- 示例数据 ---------- */
  function seedState() {
    const hotspots = [
      { id: uid(), title: 'AI 工具如何改变内容生产流程', source: '微博热搜', heat: 92, url: 'https://example.com/hot/ai', note: '结合实测截图与效率对比', createdAt: offsetDate(-2) },
      { id: uid(), title: '周末城市漫步路线合集', source: '小红书热点', heat: 78, url: 'https://example.com/hot/walk', note: '适合做图文合集', createdAt: offsetDate(-1) },
      { id: uid(), title: '新手理财避坑指南', source: '知乎热榜', heat: 65, url: 'https://example.com/hot/finance', note: '可邀请从业者供稿', createdAt: offsetDate(-1) }
    ];
    const makeTopic = (title, status, due, platforms, extra) => Object.assign({
      id: uid(), title, status, due, platforms, source: 'manual', hotId: null,
      materialIds: [], note: '', createdAt: offsetDate(-6)
    }, extra || {});
    const topics = [
      makeTopic('AI 工具如何改变内容生产流程', 'writing', offsetDate(2), ['公众号', '知乎'], { source: 'hot', hotId: hotspots[0].id, note: '重点写真实工作流，不堆砌工具名单' }),
      makeTopic('周末城市漫步路线合集', 'scheduled', offsetDate(1), ['小红书'], { source: 'hot', hotId: hotspots[1].id }),
      makeTopic('一份可复用的选题评估清单', 'idea', offsetDate(5), ['公众号'], {}),
      makeTopic('三款剪辑工具实测对比', 'published', offsetDate(-3), ['抖音', 'B站'], {}),
      makeTopic('如何把一次灵感扩展成系列内容', 'published', offsetDate(-8), ['公众号', '知乎'], {}),
      makeTopic('读者最常问的五个问题', 'writing', offsetDate(4), ['小红书', '微博'], {})
    ];
    hotspots[0].convertedTopicId = topics[0].id;
    hotspots[1].convertedTopicId = topics[1].id;
    const materials = [
      { id: uid(), title: 'AI 效率工具实测截图集', type: '图片', tags: ['AI', '实测'], url: '', content: '包含 8 款工具的界面与耗时对比截图。', createdAt: offsetDate(-4) },
      { id: uid(), title: '城市漫步路线地图', type: '链接', tags: ['路线', '图文'], url: 'https://example.com/material/map', content: '串联 6 个适合步行的街区。', createdAt: offsetDate(-3) },
      { id: uid(), title: '选题评估清单模板', type: '文章', tags: ['方法', '模板'], url: '', content: '从受众、差异化、可延展性三个维度打分。', createdAt: offsetDate(-5) },
      { id: uid(), title: '剪辑工具对比原始记录', type: '灵感', tags: ['工具', '视频'], url: '', content: '导出耗时、学习成本、字幕体验三项记录。', createdAt: offsetDate(-2) },
      { id: uid(), title: '读者问答整理', type: '文章', tags: ['用户', '问答'], url: '', content: '近一个月后台高频问题汇总。', createdAt: offsetDate(-1) }
    ];
    const metrics = [
      { id: uid(), topicId: topics[3].id, platform: '抖音', date: offsetDate(-3), views: 18420, likes: 1260, comments: 183, favorites: 640, note: '前 3 秒完播率较好' },
      { id: uid(), topicId: topics[3].id, platform: 'B站', date: offsetDate(-3), views: 6380, likes: 410, comments: 76, favorites: 302, note: '' },
      { id: uid(), topicId: topics[4].id, platform: '公众号', date: offsetDate(-8), views: 4260, likes: 238, comments: 41, favorites: 156, note: '' },
      { id: uid(), topicId: topics[4].id, platform: '知乎', date: offsetDate(-8), views: 9130, likes: 522, comments: 94, favorites: 411, note: '被收录到话题页' },
      { id: uid(), topicId: topics[4].id, platform: '公众号', date: offsetDate(-2), views: 1870, likes: 96, comments: 12, favorites: 58, note: '长尾流量' },
      { id: uid(), topicId: topics[3].id, platform: '抖音', date: offsetDate(-1), views: 2310, likes: 145, comments: 22, favorites: 81, note: '' }
    ];
    return { version: APP_VERSION, topics, hotspots, materials, metrics, settings: {} };
  }

  /* ---------- 存储与工具 ---------- */
  function normalize(d) {
    return {
      version: APP_VERSION,
      topics: Array.isArray(d.topics) ? d.topics : [],
      hotspots: Array.isArray(d.hotspots) ? d.hotspots : [],
      materials: Array.isArray(d.materials) ? d.materials : [],
      metrics: Array.isArray(d.metrics) ? d.metrics : [],
      settings: (d.settings && typeof d.settings === 'object') ? d.settings : {}
    };
  }

  function toast(msg, type) {
    const el = document.createElement('div');
    el.className = 'toast' + (type && type !== 'ok' ? ' ' + type : '');
    el.textContent = msg;
    $('#toast-root').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity .2s';
      setTimeout(() => el.remove(), 220);
    }, 2600);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return seedState();
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') throw new Error('数据格式不正确');
      return normalize(d);
    } catch (err) {
      console.warn('[内容创作运营台] 读取本地数据失败：', err);
      setTimeout(() => toast('本地数据读取失败，已载入示例数据', 'warn'), 0);
      return seedState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.error('[内容创作运营台] 保存失败：', err);
      toast('保存失败：浏览器存储不可用或空间已满', 'error');
      return false;
    }
  }

  let state = loadState();
  const ui = {
    view: 'overview', search: '', statusFilter: 'all', hotSourceFilter: 'all', materialTypeFilter: 'all',
    calCursor: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    selectedDate: today(), onSubmit: null
  };

  function matchesSearch(text) {
    const q = ui.search.trim().toLowerCase();
    return !q || String(text || '').toLowerCase().includes(q);
  }

  function emptyState(title, desc, action) {
    return `<div class="empty"><div class="empty-mark">+</div><h3>${esc(title)}</h3><div class="small">${esc(desc)}</div>${action || ''}</div>`;
  }

  /* ---------- 明暗模式 ---------- */
  const ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';

  function currentMode() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function renderModeToggle() {
    const btn = $('#mode-toggle');
    if (!btn) return;
    const isDark = currentMode() === 'dark';
    btn.innerHTML = (isDark ? ICON_SUN : ICON_MOON) + '<span>' + (isDark ? '浅色' : '深色') + '</span>';
    const label = isDark ? '切换到浅色模式' : '切换到深色模式';
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }

  function applyMode(mode, silent) {
    const m = mode === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', m);
    try { localStorage.setItem(MODE_KEY, m); } catch (err) { /* 记忆失败不影响切换 */ }
    renderModeToggle();
    if (!silent) toast(m === 'dark' ? '已切换到深色模式' : '已切换到浅色模式');
  }

  /* ---------- 渲染 ---------- */
  function renderNav() {
    $('#nav').innerHTML = NAV.map((n, i) =>
      `<button class="nav-item ${ui.view === n.id ? 'active' : ''}" data-action="nav" data-view="${n.id}"><span class="nav-index">${pad(i + 1)}</span>${n.label}</button>`
    ).join('');
  }

  function render() {
    renderNav();
    $('#crumb').textContent = `CONTENT OPS · ${TITLES[ui.view]}`;
    $('#page-title').textContent = TITLES[ui.view];
    $('#version-label').textContent = `v${APP_VERSION} · 数据保存在本机浏览器`;
    const views = {
      overview: renderOverview, topics: renderTopics, hotspots: renderHotspots,
      materials: renderMaterials, calendar: renderCalendar, metrics: renderMetrics,
build: renderBuild, data: renderData
    };
    (views[ui.view] || renderOverview)();
  }

  function statCard(label, value, hint, tone, mark) {
    return `<div class="card stat"><div class="spread"><div class="stat-icon tone-${tone}">${esc(mark)}</div><span class="stat-label">${esc(label)}</span></div><div class="stat-value">${esc(value)}</div><div class="stat-hint">${esc(hint)}</div></div>`;
  }

  function renderOverview() {
    const pending = state.topics.filter((t) => t.status === 'scheduled' && (!t.due || t.due <= offsetDate(7))).length;
    const published = state.topics.filter((t) => t.status === 'published' && monthKey(t.due) === monthKey(today())).length;
    const views = state.metrics.filter((m) => monthKey(m.date) === monthKey(today())).reduce((s, m) => s + (Number(m.views) || 0), 0);
    const rate = state.topics.length ? Math.round(state.topics.filter((t) => t.status === 'published').length / state.topics.length * 100) : 0;

    const days = Array.from({ length: 7 }, (_, i) => offsetDate(i - 6));
    const vals = days.map((d) => state.metrics.filter((m) => m.date === d).reduce((s, m) => s + (Number(m.views) || 0), 0));
    const max = Math.max(1, ...vals);
    const bars = days.map((d, i) =>
      `<div class="bar-col" title="${d}：${fmtNum(vals[i])} 阅读"><div class="bar-value">${vals[i] ? fmtNum(vals[i]) : ''}</div><div class="bar ${vals[i] ? '' : 'zero'}" style="height:${Math.max(4, Math.round(vals[i] / max * 176))}px"></div><div class="bar-label">${fmtMD(d)}</div></div>`
    ).join('');

    const hotspots = state.hotspots.slice().sort((a, b) => (Number(b.heat) || 0) - (Number(a.heat) || 0)).slice(0, 4);
    const hotHtml = hotspots.length ? hotspots.map((h) =>
      `<div class="spread" style="padding:8px 0;border-bottom:1px solid var(--line-2)"><div style="min-width:0"><div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.title)}</div><div class="tiny muted">${esc(h.source)} · 热度 ${esc(h.heat)}</div></div>${h.convertedTopicId ? '<span class="badge badge-published">已转化</span>' : `<button class="btn btn-sm" data-action="convert-hot" data-id="${h.id}">转选题</button>`}</div>`
    ).join('') : emptyState('热点池还是空的', '添加热点后可一键转为选题');

    const totals = PLATFORMS.map((p) => ({ name: p.name, views: state.metrics.filter((m) => m.platform === p.name).reduce((s, m) => s + (Number(m.views) || 0), 0) }));
    const pmax = Math.max(1, ...totals.map((x) => x.views));
    const hbars = totals.filter((x) => x.views > 0).map((x) =>
      `<div class="hbar-row"><div class="hbar-top"><span>${esc(x.name)}</span><strong>${fmtNum(x.views)}</strong></div><div class="hbar-track"><div class="hbar-fill" style="width:${Math.round(x.views / pmax * 100)}%;background:${platformColor(x.name)}"></div></div></div>`
    ).join('') || '<div class="small muted">暂无数据，去「数据回流」录入第一条表现数据。</div>';

    const recent = state.topics.slice().sort((a, b) => String(b.due || '').localeCompare(String(a.due || ''))).slice(0, 5);
    const recentHtml = recent.length ? recent.map((t) =>
      `<div class="spread" style="padding:9px 0;border-bottom:1px solid var(--line-2)"><div style="min-width:0"><div class="topic-title" style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.title)}</div><div class="tiny muted">${fmtMD(t.due)} · ${(t.platforms || []).join(' / ')}</div></div><span class="badge ${statusOf(t).cls}">${statusOf(t).label}</span></div>`
    ).join('') : emptyState('还没有选题', '从右侧热点转化，或点击顶部「新建选题」');

    $('#view').innerHTML = `
      <div class="overview-grid">
        <div class="kpi-column">
          ${statCard('本周待发布', pending, '含已逾期未发选题', 'amber', '待')}
          ${statCard('本月已发布', published, monthKey(today()).replace('-', '年') + '月', 'green', '发')}
          ${statCard('本月总阅读', fmtNum(views), '来自数据回流', 'blue', '阅')}
          ${statCard('选题转化率', rate + '%', '已发布 / 全部选题', 'indigo', '率')}
        </div>
        <div class="overview-content">
          <section class="card"><div class="card-head"><h2>近 7 日阅读趋势</h2><span class="tiny muted">按数据录入日期统计</span></div><div class="card-body"><div class="chart chart-lg">${bars}</div></div></section>
          <div class="grid grid-2 mt14">
            <section class="card"><div class="card-head"><h2>热点速览</h2><button class="btn btn-sm" data-action="nav" data-view="hotspots">查看全部</button></div><div class="card-body">${hotHtml}</div></section>
            <section class="card"><div class="card-head"><h2>平台表现</h2><span class="tiny muted">累计阅读</span></div><div class="card-body">${hbars}</div></section>
          </div>
          <section class="card mt14"><div class="card-head"><h2>近期选题</h2><button class="btn btn-sm" data-action="nav" data-view="topics">进入选题库</button></div><div class="card-body">${recentHtml}</div></section>
        </div>
      </div>`;
  }

  function renderTopics() {
    let list = state.topics.filter((t) => ui.statusFilter === 'all' || t.status === ui.statusFilter);
    list = list.filter((t) => matchesSearch([t.title, t.note, (t.platforms || []).join(' ')].join(' ')));
    const statusItems = [['all', '全部选题'], ...Object.keys(STATUS).map((k) => [k, STATUS[k].label])].map(([k, label]) => {
      const count = k === 'all' ? state.topics.length : state.topics.filter((t) => t.status === k).length;
      return `<button class="rail-item ${ui.statusFilter === k ? 'active' : ''}" data-action="status-filter" data-status="${k}"><span>${label}</span><span class="rail-count">${count}</span></button>`;
    }).join('');
    const rows = list.map((t) => {
      const hot = hotById(t.hotId);
      const next = statusOf(t).next;
      return `<tr>
        <td><div class="topic-title">${esc(t.title)}</div><div class="tiny muted">${t.note ? esc(t.note.slice(0, 46)) : '暂无备注'}</div></td>
        <td>${hot ? `<span class="tag tag-link" title="${esc(hot.title)}">${esc(hot.title.slice(0, 12))}${hot.title.length > 12 ? '…' : ''}</span>` : '<span class="tiny muted">手动创建</span>'}</td>
        <td>${(t.platforms || []).map((p) => `<span class="tag" style="color:${platformColor(p)}">${esc(p)}</span>`).join('') || '-'}</td>
        <td><span class="badge ${statusOf(t).cls}">${statusOf(t).label}</span></td>
        <td class="nowrap">${esc(t.due || '未排期')}</td>
        <td><div class="actions">
          ${next ? `<button class="btn btn-sm" data-action="advance-topic" data-id="${t.id}" title="推进到${STATUS[next].label}">推进</button>` : ''}
          ${t.status === 'published' ? `<button class="btn btn-sm" data-action="log-metric" data-id="${t.id}">录数据</button>` : ''}
          <button class="btn btn-sm" data-action="edit-topic" data-id="${t.id}">编辑</button>
          <button class="btn btn-sm btn-danger" data-action="delete-topic" data-id="${t.id}">删除</button>
        </div></td>
      </tr>`;
    }).join('');
    $('#view').innerHTML = `<div class="split-layout">
      <aside class="side-rail">
        <section class="card rail-card"><div class="rail-title">状态筛选</div><div class="rail-list">${statusItems}</div></section>
        <section class="card rail-card"><button class="btn btn-sm btn-primary rail-btn" data-action="new-topic">+ 新建选题</button></section>
      </aside>
      <div class="main-pane"><section class="card">
        <div class="card-head"><h2>选题列表 <span class="small muted">· ${list.length} 条</span></h2><span class="tiny muted">按状态筛选 · 顶部可搜索</span></div>
        ${list.length ? `<div class="table-wrap"><table><thead><tr><th style="width:30%">选题</th><th>关联热点</th><th>目标平台</th><th>状态</th><th>计划发布</th><th class="right">操作</th></tr></thead><tbody>${rows}</tbody></table></div>` : emptyState('没有匹配的选题', '试试切换左侧筛选或清空搜索词', '<button class="btn btn-primary btn-sm mt16" data-action="new-topic">新建选题</button>')}
      </section></div>
    </div>`;
  }

  function renderHotspots() {
    const sources = Array.from(new Set(state.hotspots.map((h) => String(h.source || '未标注'))));
    const activeSource = sources.indexOf(ui.hotSourceFilter) >= 0 ? ui.hotSourceFilter : 'all';
    const sourceItems = [['all', '全部热点', state.hotspots.length]].concat(sources.map((s) => [s, s, state.hotspots.filter((h) => String(h.source || '未标注') === s).length])).map((row) =>
      `<button class="rail-item ${activeSource === row[0] ? 'active' : ''}" data-action="source-filter" data-source="${esc(row[0])}"><span>${esc(row[1])}</span><span class="rail-count">${row[2]}</span></button>`
    ).join('');
    const converted = state.hotspots.filter((h) => h.convertedTopicId).length;
    const list = state.hotspots.filter((h) =>
      (activeSource === 'all' || String(h.source || '未标注') === activeSource) &&
      matchesSearch([h.title, h.source, h.note].join(' '))
    );
    const cards = list.map((h) => {
      const heat = Math.max(0, Math.min(100, Number(h.heat) || 0));
      return `<div class="card hot-card ${h.convertedTopicId ? 'done' : ''}">
        <div class="spread"><span class="badge badge-scheduled">${esc(h.source)}</span><span class="small muted">热度 ${heat}</span></div>
        <div class="hot-title">${esc(h.title)}</div>
        <div class="heat-track"><div class="heat-fill" style="width:${heat}%"></div></div>
        <div class="small muted">${h.note ? esc(h.note) : '暂无备注'}</div>
        <div class="flex wrap small">${safeUrl(h.url) ? `<a href="${esc(safeUrl(h.url))}" target="_blank" rel="noopener noreferrer">查看来源</a>` : ''}</div>
        <div class="spread mt8">
          ${h.convertedTopicId ? '<span class="badge badge-published">已关联选题</span>' : `<button class="btn btn-sm btn-primary" data-action="convert-hot" data-id="${h.id}">一键转选题</button>`}
          <div class="flex"><button class="btn btn-sm" data-action="edit-hot" data-id="${h.id}">编辑</button><button class="btn btn-sm btn-danger" data-action="delete-hot" data-id="${h.id}">删除</button></div>
        </div>
      </div>`;
    }).join('');
    $('#view').innerHTML = `<div class="split-layout">
      <aside class="side-rail">
        <section class="card rail-card"><div class="rail-title">来源筛选</div><div class="rail-list">${sourceItems}</div><div class="rail-divider"></div><div class="rail-note">已转化 ${converted} / ${state.hotspots.length} 条热点</div></section>
        <section class="card rail-card"><button class="btn btn-sm btn-primary rail-btn" data-action="new-hot">+ 添加热点</button></section>
      </aside>
      <div class="main-pane"><section class="card"><div class="card-head"><h2>热点池 <span class="small muted">· ${list.length} 条</span></h2><span class="tiny muted">一键转为选题并保留来源</span></div>
        <div class="card-body">${list.length ? `<div class="grid grid-3">${cards}</div>` : emptyState('没有匹配的热点', '换个来源筛选或添加新热点', '<button class="btn btn-primary btn-sm mt16" data-action="new-hot">添加热点</button>')}</div></section></div>
    </div>`;
  }

  function renderMaterials() {
    const typeItems = [['all', '全部素材', state.materials.length]].concat(MATERIAL_TYPES.map((t) => [t, t, state.materials.filter((m) => m.type === t).length])).map((row) =>
      `<button class="rail-item ${ui.materialTypeFilter === row[0] ? 'active' : ''}" data-action="material-type-filter" data-type="${row[0]}"><span>${row[1]}</span><span class="rail-count">${row[2]}</span></button>`
    ).join('');
    const activeType = MATERIAL_TYPES.indexOf(ui.materialTypeFilter) >= 0 ? ui.materialTypeFilter : 'all';
    const list = state.materials.filter((m) =>
      (activeType === 'all' || m.type === activeType) &&
      matchesSearch([m.title, m.content, (m.tags || []).join(' ')].join(' '))
    );
    const cards = list.map((m) => `<div class="card material-card">
      <span class="material-type">${esc(m.type)}</span>
      <div class="material-title">${esc(m.title)}</div>
      <div class="material-content">${esc(m.content || '暂无摘要')}</div>
      <div class="mt8">${(m.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
      <div class="spread mt8"><div class="flex small">${safeUrl(m.url) ? `<a href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener noreferrer">打开链接</a>` : '<span class="muted">无外部链接</span>'}</div><div class="flex"><button class="btn btn-sm" data-action="edit-material" data-id="${m.id}">编辑</button><button class="btn btn-sm btn-danger" data-action="delete-material" data-id="${m.id}">删除</button></div></div>
    </div>`).join('');
    $('#view').innerHTML = `<div class="split-layout">
      <aside class="side-rail">
        <section class="card rail-card"><div class="rail-title">素材类型</div><div class="rail-list">${typeItems}</div></section>
        <section class="card rail-card"><button class="btn btn-sm btn-primary rail-btn" data-action="new-material">+ 添加素材</button></section>
      </aside>
      <div class="main-pane"><section class="card"><div class="card-head"><h2>素材库 <span class="small muted">· ${list.length} 条</span></h2><span class="tiny muted">可在选题编辑时关联</span></div>
        <div class="card-body">${list.length ? `<div class="grid grid-3">${cards}</div>` : emptyState('没有匹配的素材', '换个类型筛选或添加新素材', '<button class="btn btn-primary btn-sm mt16" data-action="new-material">添加素材</button>')}</div></section></div>
    </div>`;
  }

  function calCellHtml(dateStr, other) {
    const list = state.topics.filter((t) => t.due === dateStr);
    const chips = list.slice(0, 2).map((t) => {
      const key = STATUS[t.status] ? t.status : 'idea';
      return `<span class="cal-chip st-${key}" title="${esc(t.title)}">${esc(t.title)}</span>`;
    }).join('');
    const isToday = dateStr === today();
    return `<div class="cal-cell ${other ? 'other' : ''} ${ui.selectedDate === dateStr ? 'selected' : ''}" data-action="pick-date" data-date="${dateStr}">
      <div class="cal-day">${isToday ? '<span class="cal-today">' + Number(dateStr.slice(8, 10)) + '</span>' : Number(dateStr.slice(8, 10))}</div>
      ${chips}${list.length > 2 ? `<div class="cal-more">还有 ${list.length - 2} 条</div>` : ''}
    </div>`;
  }

  function renderCalendar() {
    const cur = ui.calCursor;
    const y = cur.getFullYear(), m = cur.getMonth();
    const startOffset = (new Date(y, m, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const prevDays = new Date(y, m, 0).getDate();
    let cells = '';
    for (let i = 0; i < startOffset; i++) cells += calCellHtml(iso(new Date(y, m - 1, prevDays - startOffset + 1 + i)), true);
    for (let d = 1; d <= daysInMonth; d++) cells += calCellHtml(iso(new Date(y, m, d)), false);
    const tail = (7 - (startOffset + daysInMonth) % 7) % 7;
    for (let i = 1; i <= tail; i++) cells += calCellHtml(iso(new Date(y, m + 1, i)), true);

    const selected = state.topics.filter((t) => t.due === ui.selectedDate);
    const selectedHtml = selected.length ? `<div class="table-wrap"><table><thead><tr><th>选题</th><th>平台</th><th>状态</th><th class="right">操作</th></tr></thead><tbody>${selected.map((t) => `<tr>
      <td class="topic-title">${esc(t.title)}</td>
      <td>${(t.platforms || []).map((p) => `<span class="tag" style="color:${platformColor(p)}">${esc(p)}</span>`).join('')}</td>
      <td><span class="badge ${statusOf(t).cls}">${statusOf(t).label}</span></td>
      <td class="right"><button class="btn btn-sm" data-action="edit-topic" data-id="${t.id}">编辑</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('这一天没有排期', '可以为该日期新建一个选题');

    const mk = `${y}-${pad(m + 1)}`;
    const monthTopics = state.topics.filter((t) => monthKey(t.due) === mk);
    const monthScheduled = monthTopics.filter((t) => t.status === 'scheduled').length;
    const monthPublished = monthTopics.filter((t) => t.status === 'published').length;
    const legendColors = { idea: '#94a3b8', writing: '#3b82f6', scheduled: '#d97706', published: '#10b981' };
    const legend = Object.keys(STATUS).map((k) => `<div><span class="legend-dot" style="background:${legendColors[k]}"></span>${STATUS[k].label}</div>`).join('');

    $('#view').innerHTML = `<div class="split-layout">
      <aside class="side-rail">
        <section class="card rail-card">
          <div class="rail-title">本月概览</div>
          <div class="rail-note">本月排期 <strong>${monthTopics.length}</strong> 条<br>待发布 ${monthScheduled} 条 · 已发布 ${monthPublished} 条</div>
          <div class="rail-divider"></div>
          <div class="rail-title">状态图例</div>
          <div class="rail-legend">${legend}</div>
        </section>
        <section class="card rail-card"><button class="btn btn-sm rail-btn" data-action="cal-today">回到今天</button></section>
      </aside>
      <div class="main-pane">
        <section class="card"><div class="card-head"><div class="cal-head">
          <button class="btn btn-sm" data-action="cal-prev">上月</button><h2>${y} 年 ${m + 1} 月</h2><button class="btn btn-sm" data-action="cal-next">下月</button>
        </div><span class="small muted">点击日期查看排期</span></div>
          <div class="card-body">
            <div class="cal-grid">${['一', '二', '三', '四', '五', '六', '日'].map((d) => `<div class="weekday">周${d}</div>`).join('')}</div>
            <div class="cal-grid">${cells}</div>
          </div>
        </section>
        <section class="card mt14"><div class="card-head"><h2>${esc(ui.selectedDate)} 的排期</h2><button class="btn btn-sm btn-primary" data-action="new-topic" data-date="${ui.selectedDate}">+ 为这天新建选题</button></div><div class="card-body">${selectedHtml}</div></section>
      </div>
    </div>`;
  }

  function renderMetrics() {
    const monthViews = state.metrics.filter((m) => monthKey(m.date) === monthKey(today())).reduce((s, m) => s + (Number(m.views) || 0), 0);
    const withViews = state.metrics.filter((m) => Number(m.views) > 0);
    const avgRate = withViews.length ? (withViews.reduce((s, m) => s + (Number(m.likes) + Number(m.comments) + Number(m.favorites)) / Number(m.views) * 100, 0) / withViews.length).toFixed(1) + '%' : '0.0%';
    const totals = PLATFORMS.map((p) => ({ name: p.name, views: state.metrics.filter((m) => m.platform === p.name).reduce((s, m) => s + (Number(m.views) || 0), 0) }));
    const best = totals.slice().sort((a, b) => b.views - a.views)[0];
    const pmax = Math.max(1, ...totals.map((x) => x.views));
    const hbars = totals.filter((x) => x.views > 0).map((x) => `<div class="hbar-row"><div class="hbar-top"><span>${esc(x.name)}</span><strong>${fmtNum(x.views)}</strong></div><div class="hbar-track"><div class="hbar-fill" style="width:${Math.round(x.views / pmax * 100)}%;background:${platformColor(x.name)}"></div></div></div>`).join('') || '<div class="small muted">暂无数据。</div>';

    const list = state.metrics.filter((m) => {
      const t = topicById(m.topicId);
      return matchesSearch([t ? t.title : '', m.platform, m.note].join(' '));
    }).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const rows = list.map((m) => {
      const t = topicById(m.topicId);
      const views = Number(m.views) || 0;
      const eng = views ? (((Number(m.likes) || 0) + (Number(m.comments) || 0) + (Number(m.favorites) || 0)) / views * 100).toFixed(1) + '%' : '0.0%';
      return `<tr><td><div class="topic-title">${t ? esc(t.title) : '<span class="muted">已删除的选题</span>'}</div><div class="tiny muted">${esc(m.note || '')}</div></td>
        <td><span class="tag" style="color:${platformColor(m.platform)}">${esc(m.platform)}</span></td>
        <td class="nowrap">${esc(m.date)}</td><td><strong>${fmtNum(m.views)}</strong></td><td>${eng}</td>
        <td><div class="actions"><button class="btn btn-sm" data-action="edit-metric" data-id="${m.id}">编辑</button><button class="btn btn-sm btn-danger" data-action="delete-metric" data-id="${m.id}">删除</button></div></td></tr>`;
    }).join('');

    $('#view').innerHTML = `<div class="split-layout">
      <aside class="side-rail">
        ${statCard('本月阅读', fmtNum(monthViews), '按录入日期统计', 'blue', '阅')}
        ${statCard('平均互动率', avgRate, '互动 / 阅读', 'green', '互')}
        ${statCard('表现最佳平台', best && best.views ? best.name : '暂无', best && best.views ? fmtNum(best.views) + ' 累计阅读' : '等待数据录入', 'amber', '优')}
        <section class="card rail-card"><button class="btn btn-sm btn-primary rail-btn" data-action="log-metric">+ 录入数据</button></section>
      </aside>
      <div class="main-pane">
        <section class="card"><div class="card-head"><h2>各平台累计阅读</h2><span class="tiny muted">按平台汇总</span></div>
          <div class="card-body">${hbars}<div class="note-box mt14">录入发布后的阅读、点赞、评论与收藏，系统自动计算互动率并汇总平台表现。数据仅保存在本机浏览器，不会上传。</div></div>
        </section>
        <section class="card mt14"><div class="card-head"><h2>表现明细 <span class="small muted">· ${list.length} 条</span></h2><button class="btn btn-sm" data-action="log-metric">+ 录入数据</button></div>
          ${list.length ? `<div class="table-wrap"><table><thead><tr><th style="width:30%">内容</th><th>平台</th><th>日期</th><th>阅读</th><th>互动率</th><th class="right">操作</th></tr></thead><tbody>${rows}</tbody></table></div>` : emptyState('还没有表现数据', '发布选题后，点击「录入数据」记录效果', '<button class="btn btn-primary btn-sm mt16" data-action="log-metric">录入数据</button>')}
        </section>
      </div>
    </div>`;
  }

  function renderBuild() {
    let bytes = 0;
    try { bytes = new Blob([localStorage.getItem(STORAGE_KEY) || '']).size; } catch (err) { bytes = 0; }
    $('#view').innerHTML = `<div class="split-layout">
      <aside class="side-rail">
        <section class="card rail-card">
          <div class="rail-title">运行与安全</div>
          <div class="rail-note">当前版本为纯本地应用：不需要账号、不请求任何外部接口、不使用第三方 CDN，因此不存在需要保管的访问密钥。</div>
          <div class="rail-divider"></div>
          <div class="rail-note">
            <div class="spread" style="padding:5px 0;border-bottom:1px solid var(--line-2)"><span class="muted">运行方式</span><strong>打开 index.html</strong></div>
            <div class="spread" style="padding:5px 0;border-bottom:1px solid var(--line-2)"><span class="muted">数据存储</span><strong>localStorage</strong></div>
            <div class="spread" style="padding:5px 0;border-bottom:1px solid var(--line-2)"><span class="muted">当前占用</span><strong>${(bytes / 1024).toFixed(1)} KB</strong></div>
            <div class="spread" style="padding:5px 0"><span class="muted">版本</span><strong>v${APP_VERSION}</strong></div>
          </div>
          <div class="rail-divider"></div>
          <div class="rail-note">如后续接入平台 API，密钥只通过后端环境变量读取；仓库仅保留 .env.example 模板。</div>
        </section>
      </aside>
      <div class="main-pane"><section class="card">
        <div class="card-head"><h2>搭建时间线</h2><span class="small muted">完整记录见 BUILD_LOG.md</span></div>
        <div class="card-body">
          <div class="timeline">${BUILD_INFO.map((b) => `<div class="tl-item"><div class="tl-date">${esc(b.date)}</div><div class="tl-title">${esc(b.title)}</div><div class="tl-detail">${esc(b.detail)}</div></div>`).join('')}</div>
        </div>
      </section></div>
    </div>`;
  }

  function renderData() {
    const counts = [['选题', state.topics.length], ['热点', state.hotspots.length], ['素材', state.materials.length], ['表现数据', state.metrics.length]];
    $('#view').innerHTML = `<div class="split-layout">
      <aside class="side-rail">
        <section class="card rail-card">
          <div class="rail-title">数据概览</div>
          ${counts.map((c) => `<div class="spread" style="padding:6px 0;border-bottom:1px solid var(--line-2)"><span class="small muted">${c[0]}</span><strong style="font-variant-numeric:tabular-nums">${c[1]}</strong></div>`).join('')}
          <div class="rail-note mt16">数据仅保存在当前浏览器，不会上传。</div>
        </section>
      </aside>
      <div class="main-pane">
        <section class="card"><div class="card-head"><h2>数据备份</h2></div><div class="card-body">
          <p class="small muted">导出为 JSON 文件，可在另一台电脑或浏览器中导入恢复。导入会覆盖当前数据，请先备份。</p>
          <div class="flex wrap mt16"><button class="btn btn-primary" data-action="export">导出备份</button><button class="btn" data-action="import">导入备份</button></div>
        </div></section>
        <section class="card mt14"><div class="card-head"><h2>数据重置</h2></div><div class="card-body">
          <div class="note-box">清空数据不可撤销，建议先导出备份。恢复示例数据会覆盖当前内容。</div>
          <div class="flex wrap mt16"><button class="btn btn-danger" data-action="clear-data">清空全部数据</button><button class="btn" data-action="seed-data">恢复示例数据</button></div>
          <p class="small muted mt16">所有操作仅在本地浏览器完成，不会向外部发送数据。</p>
        </div></section>
      </div>
    </div>`;
  }

  /* ---------- 弹窗与表单 ---------- */
  function openModal(opts) {
    ui.onSubmit = opts.onSubmit || null;
    $('#modal-root').innerHTML = `
      <div class="modal-backdrop">
        <div class="modal ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(opts.title)}">
          <div class="modal-head"><h2>${esc(opts.title)}</h2><button type="button" class="close-x" data-action="close-modal" aria-label="关闭">&times;</button></div>
          <form id="modal-form">
            <div class="modal-body">${opts.body}</div>
            <div class="modal-foot">${opts.extraFoot || ''}<button type="button" class="btn" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary">${esc(opts.submitText || '保存')}</button></div>
          </form>
        </div>
      </div>`;
    const backdrop = $('.modal-backdrop', $('#modal-root'));
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
    $('#modal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const result = ui.onSubmit ? ui.onSubmit(fd) : true;
      if (result === false) return;
      closeModal();
    });
    const first = $('#modal-form input:not([type=hidden]), #modal-form select, #modal-form textarea');
    if (first) first.focus();
  }

  function closeModal() {
    $('#modal-root').innerHTML = '';
    ui.onSubmit = null;
  }

  function confirmAction(message, onConfirm) {
    openModal({
      title: '确认操作', body: `<p style="margin:0">${esc(message)}</p>`, submitText: '确认',
      onSubmit: () => { onConfirm(); return true; }
    });
  }

  function openTopicModal(topic, prefill) {
    const t = topic || {
      title: '', status: 'idea', due: (prefill && prefill.due) || offsetDate(3), platforms: ['公众号'],
      source: 'manual', hotId: '', materialIds: [], note: ''
    };
    const hotOptions = `<option value="">不关联</option>` + state.hotspots.map((h) =>
      `<option value="${h.id}" ${t.hotId === h.id ? 'selected' : ''}>${esc(h.title)}</option>`
    ).join('');
    const materialChecks = state.materials.length ? state.materials.map((m) =>
      `<label class="check-item"><input type="checkbox" name="materialIds" value="${m.id}" ${(t.materialIds || []).indexOf(m.id) >= 0 ? 'checked' : ''}>${esc(m.title)}</label>`
    ).join('') : '<span class="small muted">暂无素材，可先在素材库添加</span>';
    const body = `<div class="form-grid">
      <div class="form-field full"><label>选题标题 <span class="required">*</span></label><input name="title" type="text" required maxlength="120" value="${esc(t.title)}" placeholder="例如：AI 工具实测对比"></div>
      <div class="form-field"><label>状态</label><select name="status">${Object.keys(STATUS).map((k) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${STATUS[k].label}</option>`).join('')}</select></div>
      <div class="form-field"><label>计划发布日期</label><input name="due" type="date" value="${esc(t.due || '')}"></div>
      <div class="form-field full"><label>目标平台</label><div class="check-row">${PLATFORMS.map((p) => `<label class="check-item"><input type="checkbox" name="platforms" value="${p.name}" ${(t.platforms || []).indexOf(p.name) >= 0 ? 'checked' : ''}>${p.name}</label>`).join('')}</div></div>
      <div class="form-field"><label>选题来源</label><select name="source"><option value="manual" ${t.source !== 'hot' ? 'selected' : ''}>手动创建</option><option value="hot" ${t.source === 'hot' ? 'selected' : ''}>热点转化</option></select></div>
      <div class="form-field"><label>关联热点</label><select name="hotId">${hotOptions}</select></div>
      <div class="form-field full"><label>关联素材</label><div class="check-row">${materialChecks}</div></div>
      <div class="form-field full"><label>备注</label><textarea name="note" maxlength="500" placeholder="写作角度、素材要求等">${esc(t.note || '')}</textarea></div>
    </div>`;
    openModal({
      title: topic ? '编辑选题' : '新建选题', body, wide: true,
      onSubmit(fd) {
        const title = String(fd.get('title') || '').trim();
        if (!title) { toast('请填写选题标题', 'warn'); return false; }
        const platforms = fd.getAll('platforms');
        if (!platforms.length) { toast('至少选择一个目标平台', 'warn'); return false; }
        const hotId = String(fd.get('hotId') || '');
        if (topic && topic.hotId && topic.hotId !== hotId) {
          const old = hotById(topic.hotId);
          if (old) old.convertedTopicId = null;
        }
        const nextTopic = {
          id: topic ? topic.id : uid(), title, status: String(fd.get('status') || 'idea'),
          due: String(fd.get('due') || ''), platforms, source: hotId ? 'hot' : String(fd.get('source') || 'manual'),
          hotId: hotId || null, materialIds: fd.getAll('materialIds'),
          note: String(fd.get('note') || '').trim(), createdAt: topic ? topic.createdAt : today()
        };
        if (topic) state.topics[state.topics.findIndex((x) => x.id === topic.id)] = nextTopic;
        else state.topics.unshift(nextTopic);
        if (hotId) {
          const h = hotById(hotId);
          if (h) h.convertedTopicId = nextTopic.id;
        }
        saveState(); render(); toast(topic ? '选题已更新' : '选题已创建');
      }
    });
  }

  function openHotModal(h) {
    const body = `<div class="form-grid">
      <div class="form-field full"><label>热点标题 <span class="required">*</span></label><input name="title" type="text" required maxlength="120" value="${esc(h ? h.title : '')}"></div>
      <div class="form-field"><label>来源</label><input name="source" type="text" maxlength="40" value="${esc(h ? h.source : '小红书热点')}" placeholder="例如：微博热搜"></div>
      <div class="form-field"><label>热度（0-100）</label><input name="heat" type="number" min="0" max="100" value="${h ? esc(h.heat) : '70'}"></div>
      <div class="form-field full"><label>来源链接</label><input name="url" type="url" value="${esc(h ? h.url : '')}" placeholder="https://example.com/..."></div>
      <div class="form-field full"><label>备注</label><textarea name="note" maxlength="300">${esc(h ? h.note : '')}</textarea></div>
    </div>`;
    openModal({
      title: h ? '编辑热点' : '添加热点', body,
      onSubmit(fd) {
        const title = String(fd.get('title') || '').trim();
        if (!title) { toast('请填写热点标题', 'warn'); return false; }
        const heat = Math.max(0, Math.min(100, Number(fd.get('heat')) || 0));
        const item = {
          id: h ? h.id : uid(), title, source: String(fd.get('source') || '未标注').trim(),
          heat, url: String(fd.get('url') || '').trim(), note: String(fd.get('note') || '').trim(),
          createdAt: h ? h.createdAt : today(), convertedTopicId: h ? h.convertedTopicId : null
        };
        if (h) state.hotspots[state.hotspots.findIndex((x) => x.id === h.id)] = item;
        else state.hotspots.unshift(item);
        saveState(); render(); toast(h ? '热点已更新' : '热点已添加');
      }
    });
  }

  function openMaterialModal(m) {
    const body = `<div class="form-grid">
      <div class="form-field full"><label>素材名称 <span class="required">*</span></label><input name="title" type="text" required maxlength="120" value="${esc(m ? m.title : '')}"></div>
      <div class="form-field"><label>类型</label><select name="type">${MATERIAL_TYPES.map((t) => `<option value="${t}" ${m && m.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="form-field"><label>标签（逗号分隔）</label><input name="tags" type="text" value="${esc(m ? (m.tags || []).join(', ') : '')}" placeholder="工具, 实测"></div>
      <div class="form-field full"><label>链接</label><input name="url" type="url" value="${esc(m ? m.url : '')}" placeholder="https://example.com/..."></div>
      <div class="form-field full"><label>摘要</label><textarea name="content" maxlength="500">${esc(m ? m.content : '')}</textarea></div>
    </div>`;
    openModal({
      title: m ? '编辑素材' : '添加素材', body,
      onSubmit(fd) {
        const title = String(fd.get('title') || '').trim();
        if (!title) { toast('请填写素材名称', 'warn'); return false; }
        const tags = String(fd.get('tags') || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean).slice(0, 8);
        const item = {
          id: m ? m.id : uid(), title, type: String(fd.get('type') || '文章'), tags,
          url: String(fd.get('url') || '').trim(), content: String(fd.get('content') || '').trim(),
          createdAt: m ? m.createdAt : today()
        };
        if (m) state.materials[state.materials.findIndex((x) => x.id === m.id)] = item;
        else state.materials.unshift(item);
        saveState(); render(); toast(m ? '素材已更新' : '素材已添加');
      }
    });
  }

  function openMetricModal(metric, topicId) {
    if (!state.topics.length) { toast('请先创建一个选题', 'warn'); return; }
    const m = metric || { topicId: topicId || state.topics[0].id, platform: (state.topics[0].platforms || ['公众号'])[0], date: today(), views: '', likes: '', comments: '', favorites: '', note: '' };
    const options = state.topics.map((t) => `<option value="${t.id}" ${m.topicId === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('');
    const body = `<div class="form-grid">
      <div class="form-field full"><label>对应选题</label><select name="topicId">${options}</select></div>
      <div class="form-field"><label>发布平台</label><select name="platform">${PLATFORMS.map((p) => `<option value="${p.name}" ${m.platform === p.name ? 'selected' : ''}>${p.name}</option>`).join('')}</select></div>
      <div class="form-field"><label>日期</label><input name="date" type="date" value="${esc(m.date)}"></div>
      <div class="form-field"><label>阅读 / 播放</label><input name="views" type="number" min="0" value="${esc(m.views)}"></div>
      <div class="form-field"><label>点赞</label><input name="likes" type="number" min="0" value="${esc(m.likes)}"></div>
      <div class="form-field"><label>评论</label><input name="comments" type="number" min="0" value="${esc(m.comments)}"></div>
      <div class="form-field"><label>收藏</label><input name="favorites" type="number" min="0" value="${esc(m.favorites)}"></div>
      <div class="form-field full"><label>备注</label><textarea name="note" maxlength="300">${esc(m.note || '')}</textarea></div>
    </div>`;
    openModal({
      title: metric ? '编辑表现数据' : '录入表现数据', body,
      onSubmit(fd) {
        const num = (k) => Math.max(0, Number(fd.get(k)) || 0);
        const item = {
          id: metric ? metric.id : uid(), topicId: String(fd.get('topicId')),
          platform: String(fd.get('platform')), date: String(fd.get('date') || today()),
          views: num('views'), likes: num('likes'), comments: num('comments'),
          favorites: num('favorites'), note: String(fd.get('note') || '').trim()
        };
        if (metric) state.metrics[state.metrics.findIndex((x) => x.id === metric.id)] = item;
        else state.metrics.unshift(item);
        saveState(); render(); toast(metric ? '数据已更新' : '数据已录入');
      }
    });
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const a = el.dataset.action;
    const id = el.dataset.id;
    switch (a) {
      case 'nav':
        ui.view = el.dataset.view;
        ui.search = '';
        $('#global-search').value = '';
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'close-modal': closeModal(); break;
      case 'toggle-mode': applyMode(currentMode() === 'dark' ? 'light' : 'dark'); break;
      case 'new-topic': openTopicModal(null, { due: el.dataset.date }); break;
      case 'edit-topic': openTopicModal(topicById(id)); break;
      case 'advance-topic': {
        const t = topicById(id);
        if (!t) break;
        const next = statusOf(t).next;
        if (!next) break;
        t.status = next;
        if (next === 'published' && !t.due) t.due = today();
        saveState(); render();
        toast(`状态已更新为「${STATUS[next].label}」` + (next === 'published' ? '，可到数据回流录入表现' : ''));
        break;
      }
      case 'delete-topic':
        confirmAction('删除该选题及其关联的表现数据？此操作不可撤销。', () => {
          state.topics = state.topics.filter((t) => t.id !== id);
          state.metrics = state.metrics.filter((m) => m.topicId !== id);
          state.hotspots.forEach((h) => { if (h.convertedTopicId === id) h.convertedTopicId = null; });
          saveState(); render(); toast('选题已删除');
        });
        break;
      case 'log-metric': openMetricModal(null, id); break;
      case 'edit-metric': openMetricModal(state.metrics.find((m) => m.id === id)); break;
      case 'delete-metric':
        confirmAction('确认删除这条表现数据？', () => {
          state.metrics = state.metrics.filter((m) => m.id !== id);
          saveState(); render(); toast('数据已删除');
        });
        break;
      case 'new-hot': openHotModal(null); break;
      case 'edit-hot': openHotModal(state.hotspots.find((h) => h.id === id)); break;
      case 'delete-hot':
        confirmAction('确认删除该热点？已转化的选题会保留，但来源关联会取消。', () => {
          state.hotspots = state.hotspots.filter((h) => h.id !== id);
          state.topics.forEach((t) => { if (t.hotId === id) t.hotId = null; });
          saveState(); render(); toast('热点已删除');
        });
        break;
      case 'convert-hot': {
        const h = hotById(id);
        if (!h) break;
        if (h.convertedTopicId) {
          ui.view = 'topics'; ui.statusFilter = 'all'; render();
          toast('该热点已关联选题', 'warn');
          break;
        }
        const t = {
          id: uid(), title: h.title, status: 'idea', due: offsetDate(3),
          platforms: String(h.source).indexOf('小红书') >= 0 ? ['小红书', '公众号'] : ['公众号'],
          source: 'hot', hotId: h.id, materialIds: [], note: h.note || '', createdAt: today()
        };
        state.topics.unshift(t);
        h.convertedTopicId = t.id;
        saveState();
        ui.view = 'topics'; ui.statusFilter = 'all'; ui.search = ''; $('#global-search').value = '';
        render(); toast('热点已转为选题，来源关联已保留');
        break;
      }
      case 'new-material': openMaterialModal(null); break;
      case 'edit-material': openMaterialModal(state.materials.find((m) => m.id === id)); break;
      case 'delete-material':
        confirmAction('确认删除该素材？选题中的关联会一并取消。', () => {
          state.materials = state.materials.filter((m) => m.id !== id);
          state.topics.forEach((t) => { t.materialIds = (t.materialIds || []).filter((x) => x !== id); });
          saveState(); render(); toast('素材已删除');
        });
        break;
      case 'status-filter': ui.statusFilter = el.dataset.status; render(); break;
      case 'source-filter': ui.hotSourceFilter = el.dataset.source || 'all'; render(); break;
      case 'material-type-filter': ui.materialTypeFilter = el.dataset.type || 'all'; render(); break;
      case 'cal-prev':
        ui.calCursor = new Date(ui.calCursor.getFullYear(), ui.calCursor.getMonth() - 1, 1); render(); break;
      case 'cal-next':
        ui.calCursor = new Date(ui.calCursor.getFullYear(), ui.calCursor.getMonth() + 1, 1); render(); break;
      case 'cal-today':
        ui.calCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        ui.selectedDate = today(); render(); break;
      case 'pick-date': ui.selectedDate = el.dataset.date; render(); break;
      case 'export': {
        try {
          const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `内容创作运营台-备份-${today()}.json`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast('备份文件已导出');
        } catch (err) { toast('导出失败：' + err.message, 'error'); }
        break;
      }
      case 'import': $('#import-file').click(); break;
      case 'clear-data':
        confirmAction('确认清空全部数据？建议先导出备份，此操作不可撤销。', () => {
          state = normalize({}); saveState(); render(); toast('数据已清空');
        });
        break;
      case 'seed-data':
        confirmAction('恢复示例数据会覆盖当前所有内容，确认继续？', () => {
          state = seedState(); saveState(); render(); toast('示例数据已恢复');
        });
        break;
    }
  });

  $('#global-search').addEventListener('input', (e) => {
    ui.search = e.target.value.trim();
    if (ui.search && ui.view === 'overview') {
      ui.view = 'topics';
      render();
      return;
    }
    if (['topics', 'hotspots', 'materials', 'metrics'].indexOf(ui.view) >= 0) renderViewOnly();
  });

  function renderViewOnly() {
    const views = {
      overview: renderOverview, topics: renderTopics, hotspots: renderHotspots,
      materials: renderMaterials, calendar: renderCalendar, metrics: renderMetrics,
build: renderBuild, data: renderData
    };
    (views[ui.view] || renderOverview)();
  }

  $('#import-file').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const d = JSON.parse(String(reader.result));
        if (!d || !Array.isArray(d.topics)) throw new Error('不是有效的备份文件');
        confirmAction('导入将覆盖当前全部数据，确认继续？', () => {
          state = normalize(d); saveState(); render(); toast('数据已导入');
        });
      } catch (err) { toast('导入失败：' + err.message, 'error'); }
    };
    reader.onerror = () => toast('读取文件失败', 'error');
    reader.readAsText(file);
    e.target.value = '';
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal();
  });

  let savedMode = 'light';
  try { savedMode = localStorage.getItem(MODE_KEY) || 'light'; } catch (err) { savedMode = 'light'; }
  applyMode(savedMode, true);
  render();
})();
