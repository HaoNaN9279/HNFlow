---
id: T0071
title: tmpdir 链接处理修复（CI 红）
kind: fix
change_kind: fix
status: doing
code_review: skip
user_surface: false
updated: 2026-12-02
verify: .\.venv\Scripts\python.exe pytest-sandbox.py tests/test_tmpdir.py -q
done_means: Linux 上 clean 对越界 scratch 根报错、scan 对链接不跟随；CI 的 pytest 全绿
scope:
  - src/hnflow_stack/tmpdir.py
  - tests/test_tmpdir.py
---

## 做什么

- `clean()`：把 `_within(project_root, root)` 检查移到 `root.is_dir()` 早返回之前，越界根即使不存在也报 `escapes the workspace`。
- `_measure()`：链接直接返回 `0,0,0.0`，不读目标内容；`scan()` 仍标 `link: true`、`files: 0`。

## 做完是什么样

- Linux CI 的 `test_clean_refuses_a_scratch_root_outside_the_workspace` 与 `test_scan_reports_a_link_without_following_it` 通过；其余 tmpdir 行为不变。
- `pytest-sandbox.py tests/test_tmpdir.py -q` 在 Windows 仍全过（链接用例跳过）。

## 验收

- 结论：修复 CI 红；Windows 链接用例跳过，逻辑按 POSIX 语义核对。建议接受。
- 看这三处：`src/hnflow_stack/tmpdir.py` 的 `clean` 早返回顺序、`_measure` 链接分支、`scan` 的 `link/files` 断言。
- 复现：`pytest-sandbox.py tests/test_tmpdir.py -q`；CI `pytest tests -q`。
- 没碰：scratch 目录位置、CLI 输出格式、插件工具。
- code_review: skip；user_surface: false（仅 Linux 链接边界行为）；change_kind: fix。
