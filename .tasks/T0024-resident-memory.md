---
id: T0024
title: 常驻记忆检索
status: done
updated: 2026-11-27
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 常驻 preset 有 memory_search/memory_read；索引按文件集重建，内容命中才用索引，否则 grep；读文件限库内与 2KB；段首注入 user.md 摘要≤1.5KB；测试覆盖索引、兜底、路径、UTF-8 截断与服务接线。
adr: [ADR-0015]
depends_on: [T0022]
user_surface: false
---

## 做什么

按 `docs/designs/m6-resident-agent.md` §4 记忆与 D0016，落 P2 的只读检索：

- 记忆根默认 `$DSH_HOME/resident/memory`；`DSH_RESIDENT_MEMORY_DIR` 或配置 `memoryDir` 覆盖。
- 固定结构 `user.md`、`machine.md`、`projects/`、`episodes/`、`procedures/`；首次打开建目录与种子文件。
- `index.md` 由文件集生成，固定按路径排序；open 或文件集变化时重建，内容相同不写盘。
- `memory_search` 索引优先，最多 8 条；索引条目正文不含查询词时仍走 grep，返回路径、行号、摘要。
- `memory_read` 只读库内 `.md`，按行取命中段，正文单次 ≤2KB；拒绝 `..`、绝对路径、根 index 与符号链接出库。
- preset 增加 `memory_search`/`memory_read` 与 `resident:memory` 段；段首只注入 `user.md` 摘要（≤1.5KB）。

## 做完是什么样

常驻 Agent 能先搜索引、再读命中段，读不到时 grep 兜底；索引不存在或文件增删后自动重建；越界路径报错；提示词里只有 user.md 摘要，不整库注入。写入仍用 preset 自带 fs 工具，写后由下次 search 重建索引。

## 评审卡

- 结论：可 review；P1 提示词矛盾与 UTF-8 截断已修，P2 假命中/嵌套 index/摘要/测试已补。
- 看这三处：`memory.js` 的 `truncateUtf8`、`search` 内容校验、`resolveFile` 根 index 与 realpath。
- 复现：`cd plugins/dsh; node test/run.mjs`，242 tests / 241 pass / 1 skip。
- 没碰：docs、设置页、宿主真机 fs 写权限、向量检索。
- 建议：P3 补 `memory_write` 或设置页，确认 `$DSH_HOME` 可写。
- `code_review: skip`，本次未看 diff；`user_surface: false`；`change_kind: feature`。

## 验收

- `memory_search` 命中 front-matter tags 时返回指针；只出现在正文的词走 grep 命中。
- `memory_read` 超 2KB 截断；`../`、绝对路径、`index.md` 返回 error。
- 删除/新增 md 后索引条目跟着变；内容未变不重写 index。
- `resident-preset` 注册 3 个工具与 `resident:core`、`resident:memory` 两个段。
- 全量 `cd plugins/dsh; node test/run.mjs` 全绿。
- 验收：2026-11-27 人回复“全部通过”。

## 偏差与未做

- 设置页的 memoryDir 选择、仓库内 opt-in、向量检索留 P3。
- 漏查率记账留 P3；P2 只做检索与结构。
- 设计 line 72 的 `resident/skills/memory-recall/SKILL.md` 未建：resident preset 没有 skills 注册通道，细节放在 `memory.md`（12 行）；设计写 `config.json` 覆盖，实现只读插件 config 与 `DSH_RESIDENT_MEMORY_DIR`。
- 记忆写入仍靠 preset 的 fs 工具；若宿主 fs 沙箱不能写 `$DSH_HOME`，写入会失败，未真机验证。P3 可加 `memory_write` 或设置页。
