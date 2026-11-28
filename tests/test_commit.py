"""The commit wrapper runs the guard, then bypasses only the shell hook."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from hnflow_stack.cli import main
from hnflow_stack.commit import commit


def git(root: Path, *args: str) -> str:
    proc = subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=Test", "-c", "user.email=test@example.test", *args],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    return proc.stdout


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
        "---\nrevision: 1\n---\n\n- revision：1\n- 更新：2026-01-01\n\n"
        "| 版本 | 日期 | 变更 |\n| --- | --- | --- |\n| 1 | 2026-01-01 | 初始 |\n",
    )
    write(
        root / "docs/plans/history.md",
        "| id | 主题 | 结果 | 提交 | 验收 |\n| --- | --- | --- | --- | --- |\n",
    )
    write(
        root / ".tasks/T0001-work.md",
        "---\nid: T0001\ntitle: work\nstatus: doing\nkind: feature\nscope:\n  - src/**\n"
        'updated: 2026-01-01\nverify: "true"\ndone_means: done\n---\n\n'
        "## 做什么\n\nx\n\n## 做完是什么样\n\nx\n\n## 验收\n\nx\n",
    )
    git(root, "add", ".")
    git(root, "commit", "-qm", "T0001: base")
    return root


def install_failing_hook(root: Path) -> None:
    hook = root / ".githooks/pre-commit"
    write(hook, "#!/bin/sh\nexit 1\n")
    hook.chmod(0o755)
    git(root, "config", "core.hooksPath", ".githooks")


def stage(root: Path, path: str, text: str) -> None:
    write(root / path, text)
    git(root, "add", path)


def log_count(root: Path) -> int:
    return len(git(root, "rev-list", "--count", "HEAD").split())


def test_commit_bypasses_failing_hook(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    install_failing_hook(root)
    stage(root, "src/a.py", "print(1)\n")

    assert commit(root, message="T0001: add a") == 0
    assert git(root, "log", "-1", "--pretty=%s").strip() == "T0001: add a"


def test_guard_failure_does_not_commit(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    install_failing_hook(root)
    stage(root, "README.md", "x\n")
    before = log_count(root)

    assert commit(root, message="T0001: outside") == 1
    assert log_count(root) == before


def test_amend_uses_head_message_and_skips_hook(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    install_failing_hook(root)
    stage(root, "src/a.py", "print(1)\n")
    assert commit(root, message="T0001: add a") == 0
    before = log_count(root)

    assert commit(root, amend=True, no_edit=True) == 0
    assert log_count(root) == before
    assert git(root, "log", "-1", "--pretty=%s").strip() == "T0001: add a"


def test_amend_rejects_message_with_no_edit(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    with pytest.raises(Exception, match="--no-edit"):
        commit(root, message="T0001: reword", amend=True, no_edit=True)


def test_commit_requires_message(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage(root, "src/a.py", "print(1)\n")
    with pytest.raises(Exception, match="message is required"):
        commit(root)


def test_commit_requires_staged_files(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    with pytest.raises(Exception, match="nothing staged"):
        commit(root, message="T0001: empty")


def test_no_edit_without_amend_is_rejected(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    with pytest.raises(Exception, match="requires --amend"):
        commit(root, message="T0001: x", no_edit=True)


def test_bare_git_commit_is_blocked_by_hook(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    install_failing_hook(root)
    stage(root, "src/a.py", "print(1)\n")
    before = log_count(root)

    proc = subprocess.run(
        ["git", "-C", str(root), "commit", "-qm", "T0001: raw"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    assert proc.returncode != 0
    assert log_count(root) == before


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


def stage_design(root: Path) -> None:
    stage(root, "docs/designs/demo.md", DESIGN)
    plan = root / "docs/plans/plan.md"
    text = plan.read_text(encoding="utf-8")
    text = text.replace("revision: 1", "revision: 2").replace("revision：1", "revision：2")
    text += "\n- 进行中的设计：`docs/designs/demo.md`（`decided`）\n"
    stage(root, "docs/plans/plan.md", text)


def test_docs_commit_uses_docs_lane(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage_design(root)
    assert commit(root, message="docs: demo 设计定稿") == 0
    assert git(root, "log", "-1", "--pretty=%s").strip() == "docs: demo 设计定稿"


def test_docs_commit_rejects_code_mix(tmp_path: Path) -> None:
    root = init(tmp_path / "repo")
    stage_design(root)
    stage(root, "src/a.py", "print(1)\n")
    before = log_count(root)
    assert commit(root, message="docs: demo 设计定稿") == 1
    assert log_count(root) == before


def test_cli_commit_uses_current_project(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = init(tmp_path / "repo")
    install_failing_hook(root)
    stage(root, "src/a.py", "print(1)\n")
    monkeypatch.chdir(root)

    assert main(["commit", "-m", "T0001: add a"]) == 0
    assert git(root, "log", "-1", "--pretty=%s").strip() == "T0001: add a"
