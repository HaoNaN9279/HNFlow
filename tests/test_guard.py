"""The commit guard checks scope, task state and bookkeeping shape."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from hnflow_stack.guard import check_all, check_staged, path_matches


def git(root: Path, *args: str) -> None:
    subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=Test", "-c", "user.email=test@example.test", *args],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def init(root: Path) -> Path:
    root.mkdir()
    git(root, "init", "-q")
    git(root, "config", "user.name", "Test")
    git(root, "config", "user.email", "test@example.test")
    write(
        root / "docs/plans/plan.md",
        "---\nrevision: 1\n---\n\n- revision：1\n- 更新：2026-01-01\n\n| 版本 | 日期 | 变更 |\n| --- | --- | --- |\n| 1 | 2026-01-01 | 初始 |\n",
    )
    write(
        root / "docs/plans/history.md",
        "| id | 主题 | 结果 | 提交 | 验收 |\n| --- | --- | --- | --- | --- |\n",
    )
    write(
        root / ".tasks/T0001-work.md",
        "---\nid: T0001\ntitle: work\nstatus: doing\nkind: feature\nscope:\n  - src/**\nupdated: 2026-01-01\nverify: \"true\"\ndone_means: done\n---\n\n## 做什么\n\nx\n\n## 做完是什么样\n\nx\n\n## 验收\n\nx\n",
    )
    git(root, "add", ".")
    git(root, "commit", "-qm", "T0001: base")
    return root


def stage(root: Path, path: str, text: str) -> None:
    write(root / path, text)
    git(root, "add", path)


def test_scope_globs_match_files_and_directories() -> None:
    assert path_matches("src/**", "src/a.py")
    assert path_matches("src/**/*.py", "src/a/b.py")
    assert path_matches("docs/specs/*.md", "docs/specs/x.md")
    assert not path_matches("src/**", "tests/x.py")


def test_staged_scope_and_message_pass(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "src/a.py", "print(1)\n")
    result = check_staged(root, message="T0001: add a")
    assert result.ok, result.issues


def test_staged_path_outside_scope_fails(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "README.md", "x\n")
    result = check_staged(root, message="T0001: add a")
    assert not result.ok
    assert any("outside" in issue.message for issue in result.issues)


def test_done_contract_is_immutable(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    write(
        root / ".tasks/T0001-work.md",
        "---\nid: T0001\ntitle: work\nstatus: done\nkind: feature\nscope:\n  - src/**\nupdated: 2026-01-01\nverify: \"true\"\ndone_means: done\n---\n\n## 做什么\n\nx\n\n## 做完是什么样\n\nx\n\n## 验收\n\nx\n",
    )
    git(root, "add", ".tasks/T0001-work.md")
    git(root, "commit", "-qm", "T0001: done")
    write(root / ".tasks/T0001-work.md", (root / ".tasks/T0001-work.md").read_text(encoding="utf-8") + "\n")
    git(root, "add", ".tasks/T0001-work.md")
    result = check_staged(root, message="T0001: touch")
    assert not result.ok
    assert any("immutable" in issue.message for issue in result.issues)


def test_kind_only_addition_to_done_contract_is_allowed(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    task = root / ".tasks/T0001-work.md"
    text = task.read_text(encoding="utf-8").replace("status: doing", "status: done").replace("kind: feature\n", "")
    write(task, text)
    git(root, "add", ".tasks/T0001-work.md")
    git(root, "commit", "-qm", "T0001: done")
    write(task, text.replace("status: done", "status: done\nkind: feature"))
    git(root, "add", ".tasks/T0001-work.md")
    result = check_staged(root, message="T0001: migrate")
    assert result.ok, result.issues


def test_plan_revision_must_increase(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(
        root,
        "docs/plans/plan.md",
        "---\nrevision: 1\n---\n\n- revision：1\n- 更新：2026-01-02\n\n| 版本 | 日期 | 变更 |\n| --- | --- | --- |\n| 1 | 2026-01-01 | 初始 |\n",
    )
    result = check_staged(root, message="T0001: plan")
    assert not result.ok
    assert any("revision" in issue.message for issue in result.issues)


def test_history_only_appends_table_rows(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    write(
        root / ".tasks/T0001-work.md",
        (root / ".tasks/T0001-work.md").read_text(encoding="utf-8").replace("kind: feature", "kind: archive"),
    )
    git(root, "add", ".tasks/T0001-work.md")
    text = (root / "docs/plans/history.md").read_text(encoding="utf-8")
    stage(root, "docs/plans/history.md", text + "| T0001 | x | y | pending | Test 2026-01-01 |\n")
    result = check_staged(root, message="T0001: archive")
    assert result.ok, result.issues

    stage(root, "docs/plans/history.md", text.replace("| --- | --- | --- | --- | --- |", "| --- | --- |"))
    result = check_staged(root, message="T0001: archive")
    assert not result.ok


def test_small_limit_and_truth_are_enforced(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    for name in ("a.py", "b.py", "c.py", "d.py"):
        stage(root, f"src/{name}", "x\n")
    result = check_staged(root, message="small: four files")
    assert not result.ok

    other = init(tmp_path / "other")
    stage(other, "AGENTS.md", "x\n")
    result = check_staged(other, message="small: docs")
    assert not result.ok


def test_archive_commit_may_delete_the_done_contract(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    task = root / ".tasks/T0001-work.md"
    task.write_text(
        task.read_text(encoding="utf-8").replace("status: doing", "status: done"),
        encoding="utf-8",
        newline="\n",
    )
    git(root, "add", ".tasks/T0001-work.md")
    git(root, "commit", "-qm", "T0001: done")

    plan = root / "docs/plans/plan.md"
    plan.write_text(
        plan.read_text(encoding="utf-8").replace("revision: 1", "revision: 2").replace("revision：1", "revision：2"),
        encoding="utf-8",
        newline="\n",
    )
    history = root / "docs/plans/history.md"
    history.write_text(
        history.read_text(encoding="utf-8") + "| T0001 | work | done | abc | Test 2026-01-01 |\n",
        encoding="utf-8",
        newline="\n",
    )
    task.unlink()
    git(root, "add", "-A")

    result = check_staged(root, message="T0001: archive")
    assert result.ok, result.issues
    assert check_staged(root, message="").ok


def test_archive_commit_without_history_is_rejected(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    task = root / ".tasks/T0001-work.md"
    task.write_text(
        task.read_text(encoding="utf-8").replace("status: doing", "status: done"),
        encoding="utf-8",
        newline="\n",
    )
    git(root, "add", ".tasks/T0001-work.md")
    git(root, "commit", "-qm", "T0001: done")
    task.unlink()
    git(root, "add", "-A")

    result = check_staged(root, message="T0001: archive")
    assert not result.ok


DESIGN = """---
topic: demo
title: Demo
status: decided
updated: 2026-01-01
related: []
---

# Demo

## 1. 目标与非目标

x

## 2. 约束与已定决策

x

## 3. 方案与取舍

x

## 4. 当前设计

x

## 5. 未决问题

无

## 6. 下一步与恢复入口

x
"""


def update_plan(root: Path, *, revision: int = 2, topic: str = "demo") -> None:
    text = (root / "docs/plans/plan.md").read_text(encoding="utf-8")
    text = text.replace("revision: 1", f"revision: {revision}").replace("revision：1", f"revision：{revision}")
    text += f"\n- 进行中的设计：`docs/designs/{topic}.md`（`decided`）\n"
    stage(root, "docs/plans/plan.md", text)


def test_docs_commit_accepts_design_only(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "docs/designs/demo.md", DESIGN)
    update_plan(root)

    result = check_staged(root, message="docs: demo 设计定稿")
    assert result.ok, result.issues


def test_docs_commit_rejects_code(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "docs/designs/demo.md", DESIGN)
    update_plan(root)
    stage(root, "src/a.py", "print(1)\n")

    result = check_staged(root, message="docs: demo 设计定稿")
    assert not result.ok
    assert any("design truth" in issue.message for issue in result.issues)


def test_docs_commit_requires_a_design_file(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    update_plan(root)

    result = check_staged(root, message="docs: demo 设计定稿")
    assert not result.ok
    assert any("requires at least one" in issue.message for issue in result.issues)


def test_docs_commit_topic_must_match(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "docs/designs/demo.md", DESIGN)
    update_plan(root)

    result = check_staged(root, message="docs: other 设计定稿")
    assert not result.ok
    assert any("does not match" in issue.message for issue in result.issues)


def test_docs_commit_plan_revision_must_increase(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "docs/designs/demo.md", DESIGN)
    update_plan(root, revision=1)

    result = check_staged(root, message="docs: demo 设计定稿")
    assert not result.ok
    assert any("revision" in issue.message for issue in result.issues)


def test_docs_commit_pre_commit_defers_then_commit_msg_checks(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "docs/designs/demo.md", DESIGN)
    update_plan(root)

    assert check_staged(root, message="").ok
    assert check_staged(root, message="T0001: not docs").ok is False


def test_docs_commit_deleted_design_does_not_crash(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "docs/designs/demo.md", DESIGN)
    update_plan(root)
    git(root, "commit", "-qm", "docs: demo 设计定稿")
    git(root, "rm", "-q", "docs/designs/demo.md")

    result = check_staged(root, message="docs: demo 设计定稿")
    assert not result.ok
    assert any("existing design" in issue.message for issue in result.issues)


def test_nested_design_is_validated(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    write(root / "docs/designs/sub/bad.md", "---\ntopic: bad\n---\n\n# bad\n")
    result = check_all(root)
    assert not result.ok
    assert any("docs/designs/sub/bad.md" in issue.path for issue in result.issues)


def test_docs_commit_reads_staged_design_not_worktree(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "docs/designs/demo.md", DESIGN)
    update_plan(root)
    write(root / "docs/designs/demo.md", "not a design\n")

    result = check_staged(root, message="docs: demo 设计定稿")
    assert result.ok, result.issues


BLOCKED_TITLE = """---
id: T0002
title: blocked work
status: blocked
kind: feature
blocked_on: design
scope:
  - src/**
updated: 2026-01-01
verify: "true"
done_means: done
---

## 做什么

x

## 设计变更请求

blocked_on: design
设计: demo
"""


def test_blocked_design_request_may_commit_its_contract(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, ".tasks/T0002-blocked.md", BLOCKED_TITLE)

    pre_commit = check_staged(root)
    assert pre_commit.ok, pre_commit.issues

    result = check_staged(root, message="T0002: 设计变更请求")
    assert result.ok, result.issues


def test_blocked_request_cannot_stage_code(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, ".tasks/T0002-blocked.md", BLOCKED_TITLE)
    stage(root, "src/a.py", "print(1)\n")

    result = check_staged(root, message="T0002: 设计变更请求")
    assert not result.ok
    assert any("may only commit its contract" in issue.message for issue in result.issues)


def test_blocked_without_design_on_is_rejected(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, ".tasks/T0002-blocked.md", BLOCKED_TITLE.replace("blocked_on: design\n", "", 1))

    result = check_staged(root, message="T0002: 设计变更请求")
    assert not result.ok
    assert any("not a design request" in issue.message for issue in result.issues)


def test_blocked_request_needs_section(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, ".tasks/T0002-blocked.md", BLOCKED_TITLE.replace("## 设计变更请求", "## 阻塞"))

    result = check_staged(root, message="T0002: 设计变更请求")
    assert not result.ok
    assert any("section is missing" in issue.message for issue in result.issues)


def test_blocked_request_needs_its_message(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, ".tasks/T0002-blocked.md", BLOCKED_TITLE)

    result = check_staged(root, message="T0002: 实现（待验收）")
    assert not result.ok
    assert any("设计变更请求" in issue.message for issue in result.issues)


def test_blocked_on_only_accepts_design(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, ".tasks/T0002-blocked.md", BLOCKED_TITLE.replace("blocked_on: design\n", "blocked_on: code\n", 1))

    result = check_staged(root, message="T0002: 设计变更请求")
    assert not result.ok
    assert any("blocked_on only accepts design" in issue.message for issue in result.issues)
