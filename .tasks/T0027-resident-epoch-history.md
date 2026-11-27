---
id: T0027
title: 常驻历史页与手动归档
status: done
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 常驻会话可把当前段手动归档为 epochs/<seq>.md；历史页列出段并分页读消息；缺 sessions 或文件损坏有可读错误；自动归档不在本任务。
acceptance: 2026-11-27 人回复“通过 继续”
depends_on: [T0022, T0026]
user_surface: true
change_kind: feature
kind: feature
updated: 2026-11-27
---

## 做什么

- 新增 `lib/resident/epochs.js`：扫描/读取/写入 `$DSH_HOME/resident/epochs/<seq>.md`；front-matter 存 id/sessionId/时间/消息数/摘要；正文每行一条 `- role: text`（换行转义）。
- 归档输入来自 `ctx.sessions.get(sessionId)` 的 `snapshotEvents()`，只取 `user/message` 与 `assistant/message` 的文本；不读工具调用全文。
- service 加 `archive/listEpochs/readEpoch`；`open()` 建 epochs 目录。
- 路由：`GET /api/resident/epochs?limit=`、`GET /api/resident/epoch?id=&offset=&limit=`、`POST /api/resident/archive`（body sessionId）。
- 客户端 `conversation.view` 注册“历史”tab，仅 resident preset：段列表、归档当前段、按 20 条分页查看。
- README 补手动归档与历史页。

## 做完是什么样

- 归档后 `epochs/1.md` 出现，列表按 id 倒序；再归档递增，不覆盖。
- 缺 sessions、会话不存在、空段或坏文件返回可读错误；未知 epoch 404。归档路由不校验目标会话的 preset，仅由历史 tab 的可见性约束。
- 历史页不一次性加载所有段；每段默认 20 条。

## 验收

`cd plugins/dsh; node test/run.mjs` → 260 tests / 259 pass / 0 fail / 1 skip。手工归档一段并重开历史页能看到消息。自动归档、段切换、记忆写入留 T0028。

## 评审卡

结论：可 review；独立复核无阻塞，服务端与客户端主路径已测，未跑真机浏览器。
看这三处：`lib/resident/epochs.js` 的事件提取与转义；`lib/resident/routes.js` 三条历史路由的 400/404；`client.js` 的 `ResidentHistory` 与 `disposeHistory` 清理。
复现：`cd plugins/dsh; node test/run.mjs`；打开 resident 会话 → 历史 → 归档当前段。
没碰：`docs/`、自动归档、段切换、记忆写入；未提交。
建议：人验历史页后转 done；下一步 T0028 做自动归档/段切换。

## 偏差与未做

- 历史 tab 只在 resident preset 注册；归档 API 本身不查 preset。
- 时间来自 `now()` 写入 front-matter，读取时不校验格式。
- 列表跳过坏文件并 warn，不因单个坏文件失败。
- 跨进程写同一 root 无文件锁，按单宿主单实例假设；崩溃残留的 `.tmp-*` 不自动清理。
- 归档把 `\r\n`/`\r` 归一为 LF；`id`/`limit` 只收正整数，`offset` 允许 0。
- 设计草案的 `before`/`:id` 路由以本契约为准；T0028 落地时同步 `docs/designs/m6-resident-agent.md`。
- 未做自动归档、阈值触发和旧段摘要注入。
