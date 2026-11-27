"""Hooks install thin shims and point Git at them."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from hnflow_stack.errors import HNFlowError
from hnflow_stack.hooks import install, status


def git(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", "-C", str(root), *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=False,
    )


def repo(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    root.mkdir()
    git(root, "init", "-q")
    return root


def test_install_writes_shims_and_sets_hooks_path(tmp_path: Path) -> None:
    root = repo(tmp_path)
    state = install(root)
    assert state["hooks_path"] == ".githooks"
    assert (root / ".githooks/pre-commit").is_file()
    assert (root / ".githooks/commit-msg").is_file()
    assert "guard --staged" in (root / ".githooks/pre-commit").read_text(encoding="utf-8")
    assert 'guard --staged --message "$1"' in (root / ".githooks/commit-msg").read_text(
        encoding="utf-8"
    )
    assert status(root)["installed"] is True
    assert git(root, "config", "--get", "core.hooksPath").stdout.strip() == ".githooks"


def test_install_refuses_to_shadow_a_custom_hook(tmp_path: Path) -> None:
    root = repo(tmp_path)
    hook = root / ".git/hooks/pre-commit"
    hook.parent.mkdir(parents=True, exist_ok=True)
    hook.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    with pytest.raises(HNFlowError, match="shadowed"):
        install(root)
    assert not (root / ".githooks/pre-commit").exists()


def test_install_refuses_a_foreign_hooks_path(tmp_path: Path) -> None:
    root = repo(tmp_path)
    git(root, "config", "core.hooksPath", ".other")
    with pytest.raises(HNFlowError, match="core.hooksPath"):
        install(root)
    install(root, force=True)
    assert git(root, "config", "--get", "core.hooksPath").stdout.strip() == ".githooks"


def test_status_reports_missing_installation(tmp_path: Path) -> None:
    root = repo(tmp_path)
    state = status(root)
    assert state["installed"] is False
    assert any("pre-commit" in problem for problem in state["problems"])
