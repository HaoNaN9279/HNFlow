"""Commit through the guard without running the sandbox-fragile shell hook."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from hnflow_stack.errors import HNFlowError
from hnflow_stack.guard import check_staged, render as render_guard


def _git(root: Path, *args: str, capture: bool = False) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", "-C", str(root), *args],
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=capture,
        check=False,
    )


def _head_message(root: Path) -> str:
    proc = _git(root, "log", "-1", "--pretty=%B", capture=True)
    if proc.returncode != 0:
        return ""
    return proc.stdout.rstrip("\n")


def _has_staged(root: Path) -> bool:
    proc = _git(root, "diff", "--cached", "--quiet", capture=True)
    return proc.returncode == 1


def commit(
    root: Path,
    *,
    message: str = "",
    amend: bool = False,
    no_edit: bool = False,
    quiet: bool = False,
) -> int:
    """Run the staged guard, then commit with ``--no-verify``.

    ``--no-verify`` skips only the project's shell hook. The guard is run here,
    in Python, before git is called, so the same rules still apply.
    """
    root = root.resolve()
    if no_edit and not amend:
        raise HNFlowError("--no-edit requires --amend")
    if amend and no_edit and message.strip():
        raise HNFlowError("--no-edit cannot be combined with --message")
    if amend and not message.strip():
        message = _head_message(root)
        if not message.strip():
            raise HNFlowError("cannot amend: no HEAD commit message")
        no_edit = True
    if not message.strip():
        raise HNFlowError("commit message is required; pass -m/--message")
    if not amend and not _has_staged(root):
        raise HNFlowError("nothing staged; git add the files first")

    result = check_staged(root, message=message)
    if not result.ok:
        print(render_guard(result), file=sys.stderr)
        return 1

    args = ["commit", "--no-verify"]
    if amend:
        args.append("--amend")
    if no_edit:
        args.append("--no-edit")
    else:
        args.extend(["-m", message])
    proc = _git(root, *args, capture=quiet)
    if quiet and proc.returncode != 0 and proc.stderr:
        print(proc.stderr, file=sys.stderr, end="")
    return proc.returncode
