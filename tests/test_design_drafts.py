"""Design drafts keep undecided detail out of plan and remain recoverable."""

from __future__ import annotations

import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DESIGNS = REPO / "docs" / "designs"
PLAN = REPO / "docs" / "plans" / "plan.md"

ACTIVE = {"draft", "proposed", "decided"}
ALLOWED = ACTIVE | {"implemented", "superseded"}
REQUIRED = {"topic", "title", "status", "updated", "related"}
SECTIONS = (
    "目标与非目标",
    "约束与已定决策",
    "方案与取舍",
    "当前设计",
    "未决问题",
    "下一步与恢复入口",
)


def _files() -> list[Path]:
    return sorted(p for p in DESIGNS.rglob("*.md") if p.name != "README.md")


def _frontmatter(path: Path) -> tuple[dict[str, str], str]:
    text = path.read_text(encoding="utf-8")
    assert text.startswith("---\n"), f"{path}: missing frontmatter"
    end = text.find("\n---", 4)
    assert end > 0, f"{path}: unclosed frontmatter"
    data: dict[str, str] = {}
    for line in text[4:end].splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition(":")
        assert sep, f"{path}: bad frontmatter line {line!r}"
        data[key.strip()] = value.strip()
    return data, text[end + 4 :]


def test_designs_have_valid_frontmatter() -> None:
    assert _files(), "no design drafts found"
    for path in _files():
        data, _ = _frontmatter(path)
        assert REQUIRED <= set(data), f"{path}: missing {REQUIRED - set(data)}"
        assert data["status"] in ALLOWED, f"{path}: bad status {data['status']!r}"
        assert data["topic"], f"{path}: empty topic"
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", data["updated"]), f"{path}: bad updated"
        assert data["related"].startswith("[") and data["related"].endswith("]"), (
            f"{path}: related must be a list"
        )


def test_designs_keep_the_six_sections() -> None:
    for path in _files():
        _, body = _frontmatter(path)
        positions = [body.find(name) for name in SECTIONS]
        assert all(pos >= 0 for pos in positions), f"{path}: missing a required section"
        assert positions == sorted(positions), f"{path}: sections out of order"


def test_active_designs_are_linked_from_plan() -> None:
    plan = PLAN.read_text(encoding="utf-8")
    for path in _files():
        data, _ = _frontmatter(path)
        if data["status"] not in ACTIVE:
            continue
        rel = path.relative_to(REPO).as_posix()
        assert rel in plan, f"{path}: active draft not linked from docs/plans/plan.md"


def test_plan_only_has_plan_and_history() -> None:
    names = {p.name for p in (REPO / "docs" / "plans").iterdir() if p.is_file()}
    assert names == {"plan.md", "history.md"}, f"unexpected plan files: {names}"


def test_plan_has_no_fenced_design_blocks() -> None:
    plan = PLAN.read_text(encoding="utf-8")
    assert "```" not in plan, "plan.md contains a fenced block; move design detail to docs/designs"
