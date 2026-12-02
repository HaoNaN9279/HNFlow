---
id: T0070
title: check 节点缓存（P0b-3b）
kind: feature
change_kind: feature
status: review
code_review: skip
user_surface: true
adr: [ADR-0040]
depends_on: [T0069]
done_means: 开启 cache 后重复调用命中且 receipt 标 cached；HEAD/工作区/未跟踪/inputs/cacheVersion/toolchainDigest 变化均 miss；执行中树变化报 check-inputs-changed 且不写缓存；非 git 退化为每次执行；损坏条目丢弃、超限 LRU 清理；verify 全绿
updated: 2026-12-02
verify: cd plugins/dsh && node test/run.mjs
scope:
  - plugins/dsh/lib/flow/checks.js
  - plugins/dsh/lib/flow/cache.js
  - plugins/dsh/lib/flow/definition.js
  - plugins/dsh/lib/service.js
  - plugins/dsh/lib/author.js
  - plugins/dsh/skills/hnflow-flows/SKILL.md
  - plugins/dsh/test/flow-checks.test.js
  - docs/specs/flow-check-node.md
  - .gitignore
---

# T0070 check 节点缓存（P0b-3b）

## 做什么

按设计 §4.13「P0b-3 并行与缓存」实现 `check` 缓存：登记表 `cache` 配置（默认关闭）、条目 `cacheable`/`inputs`/`cacheVersion`、`repoFingerprint` + `inputsDigest` key、命中返回新 receipt（`cached`）、pre/post fingerprint 不一致不写缓存并报 `check-inputs-changed`、single-flight、损坏条目丢弃与 LRU 清理、非 git 不缓存。

## 做完是什么样

- 默认 `cache.enabled: false` 时行为与 T0069 完全一致。
- 显式开启后，第二次相同调用命中缓存：不再 spawn，`receipt.cached: true`，输出带 `cache.hit`。
- 改动 HEAD/工作区/未跟踪文件/`inputs`/`cacheVersion`/`toolchainDigest` 任一即 miss。
- 执行中树变化：cacheable 检查返回 `check-inputs-changed`，不写缓存。
- 非 git 仓库或指纹失败时退化为每次执行，不影响检查结果。
- `hnflow-stack validate`、`node test/run.mjs`、`pytest-sandbox.py tests -q` 全绿。

## 验收

- 结论：缓存按设计 §4.13 落地；默认关闭，开启后命中/失效/损坏/LRU/树变化均有测试。建议接受。
- 看这三处：`plugins/dsh/lib/flow/cache.js`（指纹、key、读写、LRU）；`plugins/dsh/lib/flow/checks.js` 的 `runCheckBatch` 缓存分支（single-flight、pre/post）；`plugins/dsh/test/flow-checks.test.js` 新增缓存用例。
- 复现：`cd plugins/dsh && node test/run.mjs`（362 tests / 361 pass / 1 skip）；`pytest-sandbox.py tests -q`（265 passed）；`hnflow-stack validate` ok。
- 没碰：宿主 `nodeKinds`、check 的 argv/cwd/env 语义、registry 其余字段。
- 偏差：`results[].cache` 为逐条结果字段（非节点级单值），批量时每条各自可判断；spec 已按此写。
- code_review: skip；user_surface: true（登记表 `cache` 是项目可见配置）；change_kind: feature。
