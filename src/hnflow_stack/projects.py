"""Machine-local registry of projects that activated HNFlow.

The registry lives at the HNFlow repository root and is ignored by git. It is a
lookup index for maintainers, not the source of truth for whether a project is
still active: entries are upserted on activation and never pruned automatically.
"""

from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from hnflow_stack.errors import HNFlowError

REGISTRY_FILE = "projects.local.json"
SCHEMA_VERSION = 1
_FIELDS = ("path", "name", "hnflow_repo", "first_seen", "last_seen")


def registry_path(repo: Path) -> Path:
    """Return the registry path for a repository root."""
    return repo / REGISTRY_FILE


def utc_now() -> str:
    """Return the current UTC time as a second-precision RFC 3339 string."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _posix(value: Path | str) -> str:
    return str(value).replace("\\", "/")


def _key(value: str) -> str:
    """Comparison key: Windows paths are case-insensitive, POSIX paths are not."""
    normalized = value.replace("\\", "/").rstrip("/")
    return normalized.casefold() if os.name == "nt" else normalized


def _empty() -> dict[str, object]:
    return {"schema_version": SCHEMA_VERSION, "projects": []}


def read_registry(repo: Path) -> dict[str, object]:
    """Read and validate the registry, returning an empty document when absent."""
    path = registry_path(repo)
    if not path.is_file():
        return _empty()
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HNFlowError(f"cannot read {path}: {exc}") from exc
    if not isinstance(data, dict) or data.get("schema_version") != SCHEMA_VERSION:
        raise HNFlowError(f"unsupported {path}: schema_version must be {SCHEMA_VERSION}")
    items = data.get("projects")
    if not isinstance(items, list):
        raise HNFlowError(f"invalid {path}: projects must be a list")
    projects: list[dict[str, str]] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        if all(isinstance(item.get(field), str) and item.get(field) for field in _FIELDS):
            projects.append({field: str(item[field]) for field in _FIELDS})
    return {"schema_version": SCHEMA_VERSION, "projects": projects}


def record_project(repo: Path, project: Path, *, now: str | None = None) -> Path:
    """Upsert one project and return the registry path.

    A corrupt or future-version registry is left untouched and reported; callers
    decide whether the failure is fatal (the CLI treats it as a warning during
    activation, and as an error when the registry is the requested output).
    """
    repo = repo.resolve()
    project_path = _posix(project.resolve())
    name = Path(project_path).name or project_path
    timestamp = now or utc_now()
    document = read_registry(repo)
    projects = document["projects"]
    assert isinstance(projects, list)
    key = _key(project_path)
    for item in projects:
        assert isinstance(item, dict)
        if _key(item["path"]) == key:
            item["name"] = name
            item["hnflow_repo"] = _posix(repo)
            item["last_seen"] = timestamp
            break
    else:
        projects.append(
            {
                "path": project_path,
                "name": name,
                "hnflow_repo": _posix(repo),
                "first_seen": timestamp,
                "last_seen": timestamp,
            }
        )
    projects.sort(key=lambda item: _key(item["path"]))
    _write(repo, document)
    return registry_path(repo)


def _write(repo: Path, document: dict[str, object]) -> None:
    path = registry_path(repo)
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(
        prefix=f".{path.name}.", suffix=".tmp", dir=path.parent
    )
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(json.dumps(document, ensure_ascii=False, indent=2) + "\n")
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def projects_document(repo: Path) -> dict[str, object]:
    """Return the registry plus CLI-derived ``exists`` / ``has_stack`` fields."""
    doc = read_registry(repo)
    projects = doc["projects"]
    assert isinstance(projects, list)
    rows: list[dict[str, object]] = []
    for item in projects:
        assert isinstance(item, dict)
        project = Path(str(item["path"]))
        rows.append(
            {
                **item,
                "exists": project.is_dir(),
                "has_stack": (project / ".hnflow" / "stack.json").is_file(),
            }
        )
    rows.sort(key=lambda item: _key(str(item["path"])))
    rows.sort(key=lambda item: str(item["last_seen"]), reverse=True)
    return {
        "schema_version": SCHEMA_VERSION,
        "repo": _posix(repo.resolve()),
        "file": _posix(registry_path(repo).resolve()),
        "projects": rows,
    }


def render_projects(document: dict[str, object]) -> str:
    """Render ``projects_document`` output as a compact table."""
    rows = document["projects"]
    assert isinstance(rows, list)
    lines = [
        f"repo: {document['repo']}",
        f"file: {document['file']}",
        f"projects: {len(rows)}",
    ]
    if not rows:
        lines.append("(none)")
        return "\n".join(lines)
    for row in rows:
        assert isinstance(row, dict)
        flags = []
        if not row["exists"]:
            flags.append("missing")
        if not row["has_stack"]:
            flags.append("no stack")
        suffix = f"  ({', '.join(flags)})" if flags else ""
        lines.append(f"{row['last_seen']}  {row['name']}  {row['path']}{suffix}")
    return "\n".join(lines)
