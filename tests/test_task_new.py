"""Task creation produces a contract the guard can accept."""

from __future__ import annotations

from pathlib import Path

import pytest

from hnflow_stack.errors import HNFlowError
from hnflow_stack.frontmatter import parse_frontmatter
from hnflow_stack.guard import check_all
from hnflow_stack.task_new import create


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def seed(root: Path) -> None:
    write(
        root / "docs/plans/plan.md",
        "---\nrevision: 1\n---\n\n- revision：1\n- 更新：2026-01-01\n\n| 版本 | 日期 | 变更 |\n| --- | --- | --- |\n| 1 | 2026-01-01 | x |\n",
    )
    write(
        root / "docs/plans/history.md",
        "| id | 主题 | 结果 | 提交 | 验收 |\n| --- | --- | --- | --- | --- |\n",
    )


def test_create_writes_the_next_id_and_schema(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    seed(root)
    path = create(root, title="Add guard", kind="feature", scope=["src/**"])
    assert path.name == "T0001-add-guard.md"
    parsed = parse_frontmatter(path.read_text(encoding="utf-8"))
    assert parsed.data["id"] == "T0001"
    assert parsed.data["kind"] == "feature"
    assert parsed.data["scope"] == ["src/**"]
    assert parsed.data["user_surface"] == "true"


def test_create_respects_an_explicit_id_and_also(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    seed(root)
    path = create(
        root,
        task_id="T0042",
        title="Rewrite",
        kind="refactor",
        scope=["src/**"],
        also=["README.md"],
        adr=["ADR-0001"],
    )
    parsed = parse_frontmatter(path.read_text(encoding="utf-8"))
    assert path.name == "T0042-rewrite.md"
    assert parsed.data["also"] == ["README.md"]
    assert parsed.data["adr"] == ["ADR-0001"]


def test_create_requires_scope(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    seed(root)
    with pytest.raises(HNFlowError, match="scope"):
        create(root, title="x", kind="feature")


def test_created_contract_is_valid_once_filled(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    seed(root)
    path = create(root, title="Add guard", kind="feature", scope=["src/**"])
    text = path.read_text(encoding="utf-8").replace('verify: ""', 'verify: "true"').replace(
        'done_means: ""', 'done_means: "shipped"'
    )
    path.write_text(text, encoding="utf-8")
    assert check_all(root).ok
