"""Project registry and ``hnflow-stack projects`` tests."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from hnflow_stack.cli import main
from hnflow_stack.errors import HNFlowError
from hnflow_stack.projects import (
    projects_document,
    read_registry,
    record_project,
    registry_path,
)


def _read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _posix(path: Path) -> str:
    return str(path.resolve()).replace("\\", "/")


def test_read_missing_registry_is_empty(repo: Path) -> None:
    document = read_registry(repo)
    assert document == {"schema_version": 1, "projects": []}


def test_record_project_creates_entry(repo: Path, project: Path) -> None:
    path = record_project(repo, project, now="2026-11-26T13:54:05Z")
    document = _read(path)
    assert document["schema_version"] == 1
    assert len(document["projects"]) == 1
    entry = document["projects"][0]
    assert entry["path"] == _posix(project)
    assert entry["name"] == project.name
    assert entry["hnflow_repo"] == _posix(repo)
    assert entry["first_seen"] == "2026-11-26T13:54:05Z"
    assert entry["last_seen"] == "2026-11-26T13:54:05Z"


def test_record_project_upserts_and_keeps_first_seen(repo: Path, project: Path) -> None:
    record_project(repo, project, now="2026-11-26T13:54:05Z")
    path = record_project(repo, project, now="2026-11-27T09:00:00Z")
    document = _read(path)
    assert len(document["projects"]) == 1
    entry = document["projects"][0]
    assert entry["first_seen"] == "2026-11-26T13:54:05Z"
    assert entry["last_seen"] == "2026-11-27T09:00:00Z"


def test_record_project_sorts_by_path(repo: Path, tmp_path: Path) -> None:
    second = tmp_path / "z-project"
    first = tmp_path / "a-project"
    second.mkdir()
    first.mkdir()
    record_project(repo, second, now="2026-11-26T13:54:05Z")
    path = record_project(repo, first, now="2026-11-26T13:54:05Z")
    document = _read(path)
    names = [entry["name"] for entry in document["projects"]]
    assert names == ["a-project", "z-project"]


def test_projects_document_marks_missing_and_stack(repo: Path, project: Path) -> None:
    record_project(repo, project, now="2026-11-26T13:54:05Z")
    document = projects_document(repo)
    entry = document["projects"][0]
    assert entry["exists"] is True
    assert entry["has_stack"] is False
    (project / ".hnflow").mkdir()
    (project / ".hnflow" / "stack.json").write_text("{}\n", encoding="utf-8")
    assert projects_document(repo)["projects"][0]["has_stack"] is True
    shutil.rmtree(project)
    document = projects_document(repo)
    assert document["projects"][0]["exists"] is False


def test_record_project_refuses_corrupt_registry(repo: Path, project: Path) -> None:
    path = registry_path(repo)
    path.write_text("{broken", encoding="utf-8")
    with pytest.raises(HNFlowError):
        record_project(repo, project)
    assert path.read_text(encoding="utf-8") == "{broken"


def test_cli_projects_json(repo: Path, project: Path, capsysbinary) -> None:
    record_project(repo, project, now="2026-11-26T13:54:05Z")
    assert main(["--repo", str(repo), "projects", "--json"]) == 0
    output = capsysbinary.readouterr().out
    document = json.loads(output.decode("utf-8"))
    assert document["schema_version"] == 1
    assert document["repo"] == _posix(repo)
    assert document["file"] == _posix(registry_path(repo))
    assert document["projects"][0]["exists"] is True
    assert document["projects"][0]["has_stack"] is False


def test_cli_projects_human(repo: Path, project: Path, capsys) -> None:
    record_project(repo, project, now="2026-11-26T13:54:05Z")
    assert main(["--repo", str(repo), "projects"]) == 0
    output = capsys.readouterr().out
    assert f"projects: 1" in output
    assert f"{project.name}" in output
    assert "(no stack)" in output


def test_cli_init_and_activate_write_registry(repo: Path, project: Path) -> None:
    base = ["--repo", str(repo), "--project", str(project)]
    assert main([*base, "init"]) == 0
    assert registry_path(repo).is_file()
    assert len(read_registry(repo)["projects"]) == 1
    assert main([*base, "activate", "data"]) == 0
    document = read_registry(repo)
    assert len(document["projects"]) == 1
    assert document["projects"][0]["path"] == _posix(project)


def test_cli_init_survives_corrupt_registry(
    repo: Path, project: Path, capsys
) -> None:
    path = registry_path(repo)
    path.write_text("{broken", encoding="utf-8")
    assert main(["--repo", str(repo), "--project", str(project), "init"]) == 0
    assert (project / ".hnflow" / "stack.json").is_file()
    assert "warning: cannot update" in capsys.readouterr().err
    assert path.read_text(encoding="utf-8") == "{broken"


def test_cli_projects_rejects_corrupt_registry(repo: Path, capsys) -> None:
    registry_path(repo).write_text("{broken", encoding="utf-8")
    assert main(["--repo", str(repo), "projects"]) == 1
    assert "error:" in capsys.readouterr().err
