"""The startup brief reads the truth layer and never writes."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from hnflow_stack.brief import build, render
from hnflow_stack.cli import main


def _repo(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    (root / "capability-groups").mkdir(parents=True)
    (root / "docs/plans").mkdir(parents=True)
    (root / "docs/designs").mkdir(parents=True)
    (root / ".tasks").mkdir(parents=True)
    (root / "docs/plans/plan.md").write_text(
        "# Plan\n\n- revision：7\n- 更新：2026-11-28\n\n"
        "## 现在（读到这里就够）\n\n"
        "- 已落地。\n- 进行中：无。\n- 下一步：做 M1。\n- 基线：规则 100B。\n\n"
        "## 1. 目标\n",
        encoding="utf-8",
    )
    (root / "docs/designs/a.md").write_text(
        "---\ntopic: a\ntitle: A\nstatus: decided\n---\n\n# A\n", encoding="utf-8"
    )
    (root / "docs/designs/b.md").write_text(
        "---\ntopic: b\ntitle: B\nstatus: implemented\n---\n\n# B\n", encoding="utf-8"
    )
    (root / "docs/plans/history.md").write_text(
        "| id | 主题 | 结果 | 提交 | 验收 |\n| --- | --- | --- | --- | --- |\n"
        "| T0003 | C | ok | abc | 人 |\n| T0002 | B | ok | def | 人 |\n"
        "| T0001 | A | ok | ghi | 人 |\n",
        encoding="utf-8",
    )
    return root


def _task(root: Path, task_id: str, status: str) -> None:
    (root / f".tasks/{task_id}-x.md").write_text(
        f"---\nid: {task_id}\ntitle: 任务\nstatus: {status}\nkind: feature\n"
        "scope:\n  - src/a.py\nverify: \"true\"\ndone_means: \"done\"\n---\n\n正文\n",
        encoding="utf-8",
    )


def _blocked_task(root: Path, task_id: str, design: str = "a") -> None:
    (root / f".tasks/{task_id}-x.md").write_text(
        f"---\nid: {task_id}\ntitle: 设计问题\nstatus: blocked\nkind: feature\n"
        "scope:\n  - src/a.py\nverify: \"true\"\ndone_means: \"done\"\n---\n\n"
        "## 设计变更请求\n\n"
        "blocked_on: design\n"
        f"设计: {design}\n"
        "失败假设: 设计假设不成立\n"
        "证据: src/a.py:1\n",
        encoding="utf-8",
    )


def _commit_design(root: Path) -> str:
    subprocess.run(["git", "-C", str(root), "init", "-q"], check=True)
    subprocess.run(["git", "-C", str(root), "config", "user.email", "test@example.com"], check=True)
    subprocess.run(["git", "-C", str(root), "config", "user.name", "test"], check=True)
    subprocess.run(["git", "-C", str(root), "add", "docs/designs/a.md"], check=True)
    subprocess.run(["git", "-C", str(root), "commit", "-qm", "add design"], check=True)
    return subprocess.run(
        ["git", "-C", str(root), "log", "-1", "--format=%h", "--", "docs/designs/a.md"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def test_brief_collects_a_single_doing_task(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _task(root, "T0004", "doing")

    data = build(root)

    assert data["plan_revision"] == 7
    assert data["doing"] == [{"id": "T0004", "title": "任务", "kind": "feature", "scope": 1}]
    assert [item["topic"] for item in data["designs"]] == ["a"]
    assert data["next"] == ["做 M1。"]
    assert data["baseline"] == "规则 100B。"
    assert [item["id"] for item in data["history"]] == ["T0003", "T0002", "T0001"]
    assert len(render(data).splitlines()) <= 20


def test_brief_without_tasks_or_designs(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    (root / "docs/designs/a.md").unlink()

    data = build(root)

    assert data["doing"] == []
    assert data["review"] == []
    assert data["designs"] == []
    assert "doing: -" in render(data)


def test_brief_json_and_outside_repo(tmp_path: Path, capsys) -> None:
    root = _repo(tmp_path)
    _task(root, "T0005", "review")

    assert main(["--repo", str(root), "brief", "--json"]) == 0
    data = json.loads(capsys.readouterr().out)
    assert data["review"][0]["id"] == "T0005"

    assert main(["--repo", str(tmp_path / "missing"), "brief"]) == 1
    assert "not a HNFlow repository" in capsys.readouterr().err


def test_brief_does_not_write(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _task(root, "T0006", "doing")
    before = {
        path.relative_to(root): (path.stat().st_mtime_ns, path.stat().st_size)
        for path in root.rglob("*")
        if path.is_file()
    }

    build(root)

    after = {
        path.relative_to(root): (path.stat().st_mtime_ns, path.stat().st_size)
        for path in root.rglob("*")
        if path.is_file()
    }
    assert after == before


def test_brief_caps_long_output(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    for index in range(25):
        _task(root, f"T{index:04d}", "doing")

    assert len(render(build(root)).splitlines()) <= 20


def test_brief_reports_blocked_design_and_design_commit(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    commit = _commit_design(root)
    _blocked_task(root, "T0007")

    data = build(root)

    assert data["blocked"] == [
        {"id": "T0007", "title": "设计问题", "reason": "design", "design": "a"}
    ]
    assert data["designs"][0]["commit"] == commit
    text = render(data)
    assert "blocked: T0007 设计问题 (design, a @" in text
    assert f"designs: a (decided @{commit})" in text


def test_brief_caps_blocked_entries_to_two(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    for index in range(3):
        _blocked_task(root, f"T000{index + 7}", "a")

    text = render(build(root))

    assert "+1" in text
    assert "blocked: T0007" in text
    assert "T0009" not in text


def test_brief_marks_non_design_blocked(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _task(root, "T0010", "blocked")

    data = build(root)

    assert data["blocked"] == [
        {"id": "T0010", "title": "任务", "reason": "blocked", "design": ""}
    ]
    assert "blocked: T0010 任务 (blocked)" in render(data)
