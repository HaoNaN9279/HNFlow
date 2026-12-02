"""The workspace scratch directory: ``<project>/.hnflow/tmp``.

Temp content is deletable at any time and never carries truth (ADR-0008). This
module is the one place that knows where it lives, how it is measured and how it
is removed; the CLI (`hnflow-stack tmp`) and the plugin tool both report the same
facts.
"""

from __future__ import annotations

import os
import shutil
from datetime import datetime, timezone
from pathlib import Path

from hnflow_stack.errors import HNFlowError

SCRATCH_DIR = ".hnflow"
SCRATCH_NAME = "tmp"

#: Why a scratch entry was left alone.
SKIP_LINK = "link"
SKIP_OUTSIDE = "outside-workspace"
SKIP_BUSY = "busy"


def scratch_root(project: Path) -> Path:
    """Return the scratch root for a workspace."""
    return (Path(project).expanduser() / SCRATCH_DIR / SCRATCH_NAME).resolve()


def _is_link(path: Path) -> bool:
    """True for a symlink or a Windows junction."""
    if path.is_symlink():
        return True
    is_junction = getattr(os.path, "isjunction", None)
    return bool(is_junction is not None and is_junction(path))


def _within(root: Path, candidate: Path) -> bool:
    """True when *candidate* resolves inside *root*."""
    try:
        candidate.resolve().relative_to(root)
    except (OSError, ValueError):
        return False
    return True


def _measure(path: Path) -> tuple[int, int, float]:
    """Count files, bytes and the newest mtime under *path*."""
    if _is_link(path):
        return 0, 0, 0.0
    if not path.is_dir():
        try:
            stat = path.stat()
        except OSError:
            return 0, 0, 0.0
        return 1, stat.st_size, stat.st_mtime
    files = 0
    size = 0
    newest = 0.0
    for base, _dirs, names in os.walk(path, followlinks=False):
        for name in names:
            try:
                stat = (Path(base) / name).stat()
            except OSError:
                continue
            files += 1
            size += stat.st_size
            newest = max(newest, stat.st_mtime)
    return files, size, newest


def _iso(timestamp: float) -> str | None:
    if timestamp <= 0:
        return None
    return datetime.fromtimestamp(timestamp, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def scan(project: Path) -> dict:
    """Describe the scratch directory without changing it."""
    root = scratch_root(project)
    document: dict = {
        "root": str(root),
        "exists": root.is_dir(),
        "entries": [],
        "files": 0,
        "bytes": 0,
    }
    if not root.is_dir():
        return document
    for entry in sorted(root.iterdir(), key=lambda item: item.name):
        files, size, newest = _measure(entry)
        document["entries"].append(
            {
                "name": entry.name,
                "kind": "dir" if entry.is_dir() and not _is_link(entry) else "file",
                "link": _is_link(entry),
                "files": files,
                "bytes": size,
                "newest": _iso(newest),
            }
        )
        document["files"] += files
        document["bytes"] += size
    return document


def clean(project: Path, *, apply: bool = False) -> dict:
    """Remove every scratch entry, or list what would be removed.

    Only paths that resolve inside the scratch root are touched. Links are
    skipped rather than followed, and an entry that cannot be deleted is
    reported instead of aborting the sweep.
    """
    root = scratch_root(project)
    project_root = Path(project).expanduser().resolve()
    document: dict = {
        "root": str(root),
        "exists": root.is_dir(),
        "dry_run": not apply,
        "deleted": [],
        "skipped": [],
        "files": 0,
        "bytes": 0,
    }
    if not _within(project_root, root) or root != project_root / SCRATCH_DIR / SCRATCH_NAME:
        raise HNFlowError(f"scratch directory escapes the workspace: {root}")
    if not root.is_dir():
        return document
    for entry in sorted(root.iterdir(), key=lambda item: item.name):
        if _is_link(entry) or not _within(root, entry):
            document["skipped"].append({"name": entry.name, "reason": SKIP_LINK})
            continue
        files, size, _newest = _measure(entry)
        if not apply:
            document["deleted"].append(entry.name)
            document["files"] += files
            document["bytes"] += size
            continue
        try:
            if entry.is_dir():
                shutil.rmtree(entry)
            else:
                entry.unlink()
        except OSError as error:
            document["skipped"].append({"name": entry.name, "reason": f"{SKIP_BUSY}: {error.strerror or error}"})
            continue
        document["deleted"].append(entry.name)
        document["files"] += files
        document["bytes"] += size
    return document


def human_scan(document: dict) -> str:
    """Render a scan for people."""
    lines = [f"scratch: {document['root']}"]
    if not document["exists"]:
        return "\n".join([*lines, "does not exist (nothing to clean)"])
    if not document["entries"]:
        return "\n".join([*lines, "empty"])
    for entry in document["entries"]:
        suffix = " (link)" if entry["link"] else ""
        newest = f", newest {entry['newest']}" if entry["newest"] else ""
        lines.append(f"- {entry['name']}{suffix}: {entry['files']} file(s), {entry['bytes']} B{newest}")
    lines.append(f"total: {document['files']} file(s), {document['bytes']} B")
    return "\n".join(lines)


def human_clean(document: dict) -> str:
    """Render a clean for people."""
    if not document["exists"]:
        return f"scratch: {document['root']}\ndoes not exist (nothing to clean)"
    if not document["deleted"] and not document["skipped"]:
        return f"scratch: {document['root']}\nempty"
    verb = "would delete" if document["dry_run"] else "deleted"
    lines = [f"scratch: {document['root']}", f"{verb}: {len(document['deleted'])} entr(y/ies), {document['files']} file(s), {document['bytes']} B"]
    for name in document["deleted"]:
        lines.append(f"- {name}")
    for skipped in document["skipped"]:
        lines.append(f"- skipped {skipped['name']}: {skipped['reason']}")
    if document["dry_run"]:
        lines.append("re-run with --yes to delete")
    return "\n".join(lines)
