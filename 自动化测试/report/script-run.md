# Playwright 脚本执行报告

- 执行时间：2026/12/14 11:01:15
- 总耗时：3.9 s
- 页面异常：无
- 被阻断的外部请求：https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-analytics@latest/lib/analytics.global.js → net::ERR_FAILED；https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-analytics@latest/lib/analytics.global.js → net::ERR_FAILED
- 数据快照：{"topics":8,"hotspots":3,"materials":6,"metrics":7,"bytes":5010}

| 步骤 | 说明 | 耗时(ms) |
| --- | --- | --- |
| 打开工作台 | 导航 8 项，默认进入「总览」 | 333 |
| 新建选题 | 弹窗填写 → 保存 → 关闭弹窗 | 358 |
| 推进状态 | 灵感 → 写作中 → 待发布 → 已发布 | 351 |
| 热点转选题 | 点击「一键转选题」并保留来源关联 | 466 |
| 添加素材 | 新增图片素材并打标签 | 331 |
| 发布日历 | 选中 2026-12-18，读取当天排期 | 287 |
| 录入表现数据 | 阅读 3200 / 点赞 210 / 评论 36 / 收藏 88，自动算互动率 | 335 |
| 数据管理 | 数据概览 / 选题 / 8 / 热点 / 3 / 素材 / 6 / 表现数据 / 7 / 数据仅保存在当前浏览器，不会上传。 | 210 |
| 移动端适配 | 375×812 下导航横排、无横向溢出 | 445 |
| 深色模式 | 切换后被 html[data-theme=dark] 命中 | 508 |
| 刷新校验 | 数据与深色主题均从 localStorage 恢复 | 80 |
| 本地数据快照 | {"topics":8,"hotspots":3,"materials":6,"metrics":7,"bytes":5010} | 0 |

截图目录：`report/screenshots/`