"""Tests for the workspace scratch directory (ADR-0008)."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from hnflow_stack.errors import HNFlowError
from hnflow_stack.tmpdir import clean, human_clean, human_scan, scan, scratch_root


def _write(path: Path, text: str = "x") -> None:
    """Create a file with its parents."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _link(target: Path, link: Path) -> None:
    """Create a directory symlink or skip the test when the host refuses."""
    try:
        os.symlink(target, link, target_is_directory=True)
    except (OSError, NotImplementedError) as error:  # pragma: no cover - Windows without privileges
        pytest.skip(f"symlinks unavailable: {error}")


def test_scratch_root_sits_under_the_workspace(project: Path) -> None:
    assert scratch_root(project) == project.resolve() / ".hnflow" / "tmp"


def test_scan_reports_a_missing_directory(project: Path) -> None:
    document = scan(project)

    assert document["exists"] is False
    assert document["entries"] == []
    assert "does not exist" in human_scan(document)


def test_scan_counts_nested_files(project: Path) -> None:
    _write(scratch_root(project) / "T0001" / "a.txt", "12345")
    _write(scratch_root(project) / "T0001" / "nested" / "b.txt", "123")

    document = scan(project)

    assert document["exists"] is True
    assert [entry["name"] for entry in document["entries"]] == ["T0001"]
    assert document["entries"][0]["kind"] == "dir"
    assert document["files"] == 2
    assert document["bytes"] == 8
    assert document["entries"][0]["newest"] is not None


def test_clean_dry_run_lists_without_deleting(project: Path) -> None:
    entry = scratch_root(project) / "adhoc"
    _write(entry / "draft.txt")

    document = clean(project)

    assert document["dry_run"] is True
    assert document["deleted"] == ["adhoc"]
    assert document["files"] == 1
    assert entry.exists(), "a dry run must not touch the directory"
    assert "would delete" in human_clean(document)


def test_clean_deletes_every_entry(project: Path) -> None:
    root = scratch_root(project)
    _write(root / "T0001" / "a.txt")
    _write(root / "pytest" / "b.txt")
    _write(root / "loose.txt")

    document = clean(project, apply=True)

    assert document["dry_run"] is False
    assert sorted(document["deleted"]) == ["T0001", "loose.txt", "pytest"]
    assert document["files"] == 3
    assert list(root.iterdir()) == []
    assert "deleted" in human_clean(document)


def test_clean_skips_a_link(project: Path) -> None:
    outside = project / "outside"
    _write(outside / "keep.txt")
    root = scratch_root(project)
    root.mkdir(parents=True, exist_ok=True)
    _link(outside, root / "escape")

    document = clean(project, apply=True)

    assert document["deleted"] == []
    assert document["skipped"] == [{"name": "escape", "reason": "link"}]
    assert (outside / "keep.txt").exists(), "a link must never be followed"


def test_clean_refuses_a_scratch_root_outside_the_workspace(project: Path) -> None:
    outside = project / "secret"
    outside.mkdir()
    _link(outside, project / ".hnflow")

    with pytest.raises(HNFlowError, match="escapes the workspace"):
        clean(project, apply=True)


def test_scan_reports_a_link_without_following_it(project: Path) -> None:
    outside = project / "outside"
    _write(outside / "keep.txt")
    root = scratch_root(project)
    root.mkdir(parents=True, exist_ok=True)
    _link(outside, root / "escape")

    document = scan(project)

    assert document["entries"][0]["link"] is True
    assert document["entries"][0]["files"] == 0
