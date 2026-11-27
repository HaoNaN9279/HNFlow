"""Archive a finished task: append history, delete contract, bump plan."""

from __future__ import annotations

import re
import subprocess
from datetime import date
from pathlib import Path

from hnflow_stack.errors import HNFlowError
from hnflow_stack.frontmatter import parse_frontmatter

REVISION_RE = re.compile(r"^-\s*revision[：:]\s*(\d+)\s*$", re.MULTILINE)
UPDATED_RE = re.compile(r"^-\s*更新[：:]\s*\d{4}-\d{2}-\d{2}\s*$", re.MULTILINE)
HISTORY_HEADER = "| id | 主题 | 结果 | 提交 | 验收 |"
HISTORY_RULE = "| --- | --- | --- | --- | --- |"


def _git(root: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    return result.stdout.strip() if result.returncode == 0 else ""


def _commit_for(root: Path, task_id: str) -> str:
    output = _git(root, "log", "--format=%H", "--grep", f"^{task_id}:", "-1")
    return output[:7] if output else "pending"


def _acceptance_default(root: Path) -> str:
    name = _git(root, "config", "user.name") or "人"
    return f"{name} {date.today().isoformat()}"


def _short(text: str, limit: int = 80) -> str:
    clean = " ".join(str(text).split())
    return clean if len(clean) <= limit else clean[: limit - 1] + "…"


def _append_history(history: Path, row: str) -> None:
    text = history.read_text(encoding="utf-8-sig")
    lines = text.splitlines()
    if row.strip() in text:
        raise HNFlowError(f"history already contains {row}")
    try:
        header = lines.index(HISTORY_HEADER)
    except ValueError as exc:
        raise HNFlowError(f"{history}: missing history header") from exc
    insert_at = header + 1
    if insert_at < len(lines) and lines[insert_at].strip() == HISTORY_RULE:
        insert_at += 1
    lines.insert(insert_at, row)
    history.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


def _bump_plan(plan: Path, task_id: str, title: str) -> int:
    text = plan.read_text(encoding="utf-8-sig")
    match = REVISION_RE.search(text)
    if match is None:
        raise HNFlowError(f"{plan}: missing revision")
    revision = int(match.group(1)) + 1
    text = REVISION_RE.sub(f"- revision：{revision}", text, count=1)
    text = UPDATED_RE.sub(f"- 更新：{date.today().isoformat()}", text, count=1)
    row = f"| {revision} | {date.today().isoformat()} | {task_id} 验收归档：{_short(title, 60)} |"
    lines = text.splitlines()
    table_end = None
    for index in range(len(lines) - 1, -1, -1):
        if lines[index].startswith("| ") and lines[index].count("|") >= 4:
            table_end = index
            break
    if table_end is None:
        lines.extend(["", row])
    else:
        lines.insert(table_end + 1, row)
    plan.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")
    return revision


def archive(root: Path, task_id: str, *, accepted_by: str = "", commit: str = "") -> dict[str, object]:
    """Archive ``T####``; no git commit is created."""
    root = root.resolve()
    task_path = next((root / ".tasks").glob(f"{task_id}-*.md"), None)
    if task_path is None:
        raise HNFlowError(f"task not found: {task_id}")
    parsed = parse_frontmatter(task_path.read_text(encoding="utf-8-sig"))
    data = parsed.data
    if str(data.get("status", "")) != "done":
        raise HNFlowError(f"{task_id} is not done; acceptance must set status: done first")
    title = _short(str(data.get("title", "")), 60)
    result = _short(str(data.get("done_means", "")), 120)
    acceptance = accepted_by.strip() or _acceptance_default(root)
    commit_hash = commit.strip() or _commit_for(root, task_id)
    row = f"| {task_id} | {title} | {result} | {commit_hash} | {acceptance} |"
    _append_history(root / "docs/plans/history.md", row)
    revision = _bump_plan(root / "docs/plans/plan.md", task_id, title)
    task_path.unlink()
    return {
        "task": task_id,
        "path": task_path.relative_to(root).as_posix(),
        "history": "docs/plans/history.md",
        "plan_revision": revision,
        "commit": commit_hash,
    }
