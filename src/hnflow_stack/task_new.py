"""Create task contract skeletons with the guard's exact schema."""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path

from hnflow_stack.errors import HNFlowError

ID_RE = re.compile(r"^T\d{4}$")


def _slug(text: str, fallback: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or fallback


def _next_id(tasks: Path) -> str:
    ids = [int(match.group(1)) for path in tasks.glob("T*.md") if (match := re.match(r"T(\d{4})", path.name))]
    return f"T{(max(ids) + 1) if ids else 1:04d}"


def create(
    root: Path,
    *,
    task_id: str = "",
    title: str,
    kind: str,
    scope: list[str] | None = None,
    also: list[str] | None = None,
    adr: list[str] | None = None,
    depends_on: list[str] | None = None,
    status: str = "doing",
    slug: str = "",
) -> Path:
    """Write ``.tasks/T####-slug.md`` and return its path."""
    root = root.resolve()
    tasks = root / ".tasks"
    tasks.mkdir(parents=True, exist_ok=True)
    if not title.strip():
        raise HNFlowError("title is required")
    task_id = task_id.strip().upper() or _next_id(tasks)
    if not ID_RE.fullmatch(task_id):
        raise HNFlowError("id must look like T0000")
    if status not in {"todo", "doing", "review", "blocked"}:
        raise HNFlowError("new tasks may start as todo/doing/review/blocked")
    if kind not in {"feature", "fix", "docs", "refactor", "bookkeeping", "archive"}:
        raise HNFlowError("kind must be feature/fix/docs/refactor/bookkeeping/archive")
    name = _slug(slug or title, "task")
    path = tasks / f"{task_id}-{name}.md"
    if path.exists():
        raise HNFlowError(f"task already exists: {path.relative_to(root).as_posix()}")
    scopes = [item.strip() for item in (scope or []) if item.strip()]
    if not scopes:
        raise HNFlowError("scope is required; pass --scope one or more times")
    lines = [
        "---",
        f"id: {task_id}",
        f"title: {title.strip()}",
        f"status: {status}",
        f"kind: {kind}",
    ]
    if adr:
        lines.append(f"adr: [{', '.join(adr)}]")
    if depends_on:
        lines.append(f"depends_on: [{', '.join(depends_on)}]")
    if kind == "feature":
        lines.append("user_surface: true")
    lines.append(f"updated: {date.today().isoformat()}")
    lines.append('verify: ""')
    lines.append('done_means: ""')
    lines.append("scope:")
    lines.extend(f"  - {item}" for item in scopes)
    if also:
        lines.append("also:")
        lines.extend(f"  - {item}" for item in also)
    lines.append("---")
    lines.append("")
    lines.append("## 做什么")
    lines.append("")
    lines.append("## 做完是什么样")
    lines.append("")
    lines.append("## 验收")
    lines.append("")
    lines.append("（进 review 前写评审卡）")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    return path
