# ADR-0007 to-html 静态资产移出 core，进独立工具包

- 状态：已采纳
- 日期：2026-11-25
- 决策者：HaoNaN
- 影响范围：`capability-groups/core/0.1.0/skills/to-html/`、`tools/`

## 背景

`to-html` 技能自带 5 个静态文件（`alasql.min.js` 442306B、`echarts.min.js` 1029248B、`math.min.js` 668155B、`pico.min.css` 82197B、`example-demo.html` 37617B），合计约 2.3MB，占 core 体积的绝大部分。

这些文件不进提示词（只有 `SKILL.md` 的 frontmatter 索引和正文按需加载），但它们让 core 仓库变重、clone 变慢，也让「core 有多小」这个指标失真。

## 决策

1. **静态资产移进独立工具包**：`tools/to-html-<version>/`（或等价的可发布单元），由 `core` 的 `group.json` 以 `tool:<guid>@v<version>` 引用（保留工具版本，见 ADR-0005 第 5 条）。
2. `core` 的 `skills/to-html/SKILL.md` 只保留用法与「资产在工具包里」的位置说明，不再携带大文件。
3. **不改为运行时取 CDN**：离线可用性优先；生成的自包含 HTML 必须能直接从本地资产产出。

## 后果

- core 体积从约 2.5MB 降到几十 KB 量级。
- 代价：资产多一层「工具包」概念；`SKILL.md` 里的路径要写对，否则引用断链。
- 被否掉的替代：
  - 留在 `skills/` 里：每次 clone 都要拖 2.3MB，且与「core 只留任何项目都要用的少量内容」冲突。
  - 改为 CDN 链接：失去离线可用性，用户断网即失效。
  - 移到领域组：to-html 是通用能力，不属于任何领域。
