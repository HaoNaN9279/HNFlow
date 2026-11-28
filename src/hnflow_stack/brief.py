"""Read-only startup brief for a new session."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

from hnflow_stack.errors import HNFlowError
from hnflow_stack.frontmatter import parse_frontmatter
from hnflow_stack.guard import load_tasks

REVISION_RE = re.compile(r"^-\s*revision[：:]\s*(\d+)\s*$", re.MULTILINE)
UPDATED_RE = re.compile(r"^-\s*更新[：:]\s*(\d{4}-\d{2}-\d{2})\s*$", re.MULTILINE)
HISTORY_HEADER = "| id | 主题 | 结果 | 提交 | 验收 |"


def _section(text: str, title: str) -> str:
    match = re.search(rf"^##\s+{re.escape(title)}.*$", text, re.MULTILINE)
    if match is None:
        return ""
    start = match.end()
    end = re.search(r"^##\s+", text[start:], re.MULTILINE)
    return text[start : start + end.start()] if end else text[start:]


def _bullets(block: str) -> list[str]:
    return [line.strip()[2:] for line in block.splitlines() if line.strip().startswith("- ")]


def _next(block: str) -> list[str]:
    """Read the bullets after ``下一步`` until the next labelled block."""
    active = False
    out: list[str] = []
    for line in block.splitlines():
        stripped = line.strip()
        if stripped.startswith("- 下一步"):
            active = True
            text = stripped[2:].strip()
            text = re.sub(r"^下一步[：:]\s*", "", text)
            if text not in {"下一步", ""}:
                out.append(text)
            continue
        if not active:
            continue
        if not stripped.startswith("- "):
            break
        if stripped.startswith(("- 下一步候选", "- 待拍板", "- 基线")):
            break
        out.append(stripped[2:])
    return out


def _git(root: Path, *args: str) -> str:
    try:
        result = subprocess.run(
            ["git", "-C", str(root), *args],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
            timeout=3,
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return result.stdout.strip() if result.returncode == 0 else ""


def _history(root: Path, limit: int = 3) -> list[dict[str, str]]:
    path = root / "docs/plans/history.md"
    if not path.is_file():
        return []
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    try:
        start = lines.index(HISTORY_HEADER) + 2
    except ValueError:
        return []
    rows: list[dict[str, str]] = []
    for line in lines[start:]:
        if not line.startswith("|"):
            break
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(cells) < 5:
            continue
        rows.append(dict(zip(("id", "title", "result", "commit", "accepted"), cells)))
        if len(rows) == limit:
            break
    return rows


def _designs(root: Path) -> list[dict[str, str]]:
    folder = root / "docs/designs"
    if not folder.is_dir():
        return []
    active: list[dict[str, str]] = []
    for path in sorted(folder.rglob("*.md")):
        if path.name == "README.md":
            continue
        data = parse_frontmatter(path.read_text(encoding="utf-8-sig")).data
        status = str(data.get("status", ""))
        if status not in {"draft", "proposed", "decided"}:
            continue
        rel = path.relative_to(root).as_posix()
        active.append(
            {
                "topic": str(data.get("topic", path.stem)),
                "title": str(data.get("title", "")),
                "status": status,
                "commit": _git(root, "log", "-1", "--format=%h", "--", rel),
            }
        )
    return active


BLOCKED_ON_DESIGN_RE = re.compile(r"^\s*blocked_on:\s*design\s*$", re.MULTILINE)
DESIGN_TOPIC_RE = re.compile(r"^\s*设计[：:]\s*(.+?)\s*$", re.MULTILINE)


def _blocked(tasks: list[object]) -> list[dict[str, str]]:
    blocked: list[dict[str, str]] = []
    for task in tasks:
        if task.status != "blocked":  # type: ignore[attr-defined]
            continue
        design = ""
        if BLOCKED_ON_DESIGN_RE.search(task.body):  # type: ignore[attr-defined]
            match = DESIGN_TOPIC_RE.search(task.body)  # type: ignore[attr-defined]
            design = match.group(1).strip() if match else "-"
            reason = "design"
        else:
            reason = "blocked"
        blocked.append(
            {
                "id": task.id,  # type: ignore[attr-defined]
                "title": str(task.data.get("title", "")),  # type: ignore[attr-defined]
                "reason": reason,
                "design": design,
            }
        )
    return blocked


def build(root: Path) -> dict[str, object]:
    """Collect the brief from truth-layer files. Never writes."""
    plan_path = root / "docs/plans/plan.md"
    if not plan_path.is_file() or not (root / "capability-groups").is_dir():
        raise HNFlowError(f"not an HNFlow repository: {root}")
    text = plan_path.read_text(encoding="utf-8-sig")
    revision = REVISION_RE.search(text)
    updated = UPDATED_RE.search(text)
    now = _section(text, "现在")
    tasks = load_tasks(root)
    doing = [
        {
            "id": task.id,
            "title": str(task.data.get("title", "")),
            "kind": task.kind,
            "scope": len(task.data.get("scope") or []) + len(task.data.get("also") or []),
        }
        for task in tasks
        if task.status == "doing"
    ]
    review = [
        {"id": task.id, "title": str(task.data.get("title", ""))}
        for task in tasks
        if task.status == "review"
    ]
    next_lines = _next(now)
    designs = _designs(root)
    blocked = _blocked(tasks)
    branch = _git(root, "rev-parse", "--abbrev-ref", "HEAD")
    head = _git(root, "rev-parse", "--short", "HEAD")
    baseline = ""
    for line in _bullets(now):
        if line.startswith("基线"):
            baseline = re.sub(r"^基线[：:]\s*", "", line)
            break
    return {
        "repo": root.name,
        "branch": branch,
        "head": head,
        "plan_revision": int(revision.group(1)) if revision else None,
        "plan_updated": updated.group(1) if updated else "",
        "now": _bullets(now),
        "doing": doing,
        "blocked": blocked,
        "designs": designs,
        "review": review,
        "next": [line for line in next_lines if not line.startswith("下一步候选")],
        "baseline": baseline,
        "history": _history(root),
    }


def render(data: dict[str, object]) -> str:
    """Render at most 20 short lines."""
    lines = [
        f"repo: {data['repo']} @ {data['branch'] or '-'} {data['head'] or '-'}",
        f"plan: rev {data['plan_revision'] or '?'} {data['plan_updated'] or ''}".rstrip(),
    ]
    for item in (data["now"] or [])[:3]:  # type: ignore[index]
        lines.append(f"now: {item}")
    doing = data["doing"] or []
    if doing:
        for item in doing:  # type: ignore[union-attr]
            lines.append(f"doing: {item['id']} {item['title']} ({item['kind']}, scope {item['scope']})")
    else:
        lines.append("doing: -")
    designs = data["designs"] or []
    if designs:
        lines.append(
            "designs: "
            + ", ".join(
                f"{item['topic']} ({item['status']}"
                + (f" @{item['commit']}" if item.get("commit") else "")
                + ")"
                for item in designs  # type: ignore[union-attr]
            )
        )
    else:
        lines.append("designs: -")
    review = data["review"] or []
    lines.append(
        "review: " + (", ".join(f"{item['id']} {item['title']}" for item in review) if review else "-")  # type: ignore[index]
    )
    blocked = data["blocked"] or []
    if blocked:
        commits = {item["topic"]: item.get("commit", "") for item in designs}  # type: ignore[union-attr]
        parts = []
        for item in blocked[:2]:  # type: ignore[union-attr]
            suffix = ""
            if item["reason"] == "design":
                topic = item["design"]
                commit = commits.get(topic, "")
                suffix = f", {topic}" + (f" @{commit}" if commit else "")
            parts.append(f"{item['id']} {item['title']} ({item['reason']}{suffix})")
        if len(blocked) > 2:  # type: ignore[arg-type]
            parts.append(f"+{len(blocked) - 2}")
        lines.append("blocked: " + "; ".join(parts))
    else:
        lines.append("blocked: -")
    for item in (data["next"] or [])[:2]:  # type: ignore[index]
        lines.append(f"next: {item}")
    if data["baseline"]:
        lines.append(f"baseline: {data['baseline']}")
    history = data["history"] or []
    if history:
        lines.append("history: " + ", ".join(item["id"] for item in history))  # type: ignore[index]
    return "\n".join(lines[:20])
