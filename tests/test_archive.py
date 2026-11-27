"""Archiving is a code action: history row, plan bump, contract removal."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from hnflow_stack.archive import archive
from hnflow_stack.errors import HNFlowError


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


def repo(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    root.mkdir()
    git(root, "init", "-q")
    write(
        root / "docs/plans/plan.md",
        "---\nrevision: 3\n---\n\n- revision：3\n- 更新：2026-01-01\n\n| 版本 | 日期 | 变更 |\n| --- | --- | --- |\n| 3 | 2026-01-01 | x |\n",
    )
    write(
        root / "docs/plans/history.md",
        "| id | 主题 | 结果 | 提交 | 验收 |\n| --- | --- | --- | --- | --- |\n",
    )
    write(
        root / ".tasks/T0002-done.md",
        "---\nid: T0002\ntitle: done thing\nstatus: done\nkind: feature\nscope:\n  - src/**\nupdated: 2026-01-01\nverify: \"true\"\ndone_means: shipped\n---\n\n## 做什么\n\nx\n\n## 做完是什么样\n\nx\n\n## 验收\n\nx\n",
    )
    git(root, "add", ".")
    git(root, "commit", "-qm", "T0002: done")
    return root


def test_archive_appends_history_bumps_plan_and_removes_contract(tmp_path: Path) -> None:
    root = repo(tmp_path)
    data = archive(root, "T0002", accepted_by="Test 2026-01-02")
    assert data["plan_revision"] == 4
    assert len(str(data["commit"])) == 7
    assert str(data["commit"]) != "pending"
    history = (root / "docs/plans/history.md").read_text(encoding="utf-8")
    assert "| T0002 | done thing | shipped | " + str(data["commit"]) + " | Test 2026-01-02 |" in history
    plan = (root / "docs/plans/plan.md").read_text(encoding="utf-8")
    assert "- revision：4" in plan
    assert "| 4 |" in plan
    assert not (root / ".tasks/T0002-done.md").exists()


def test_archive_requires_done(tmp_path: Path) -> None:
    root = repo(tmp_path)
    task = root / ".tasks/T0002-done.md"
    task.write_text(task.read_text(encoding="utf-8").replace("status: done", "status: review"), encoding="utf-8")
    with pytest.raises(HNFlowError, match="not done"):
        archive(root, "T0002")


def test_archive_rejects_unknown_task(tmp_path: Path) -> None:
    root = repo(tmp_path)
    with pytest.raises(HNFlowError, match="not found"):
        archive(root, "T9999")
