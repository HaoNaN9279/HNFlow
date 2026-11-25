"""Run pytest with directories created without an explicit 0o700 mode.

The DSH Windows sandbox runs commands under a restricted token. A directory
created with mode 0o700 cannot be listed again by that token, which breaks
pytest's tmp_path factory (basetemp, numbered dirs). The project tests are
untouched; this wrapper only widens directory creation for the test process and
forces a single-level basetemp inside the repository.

Usage: .venv/Scripts/python.exe pytest-sandbox.py tests -q
"""

from __future__ import annotations

import os
import sys

_orig_mkdir = os.mkdir
_orig_makedirs = os.makedirs


def _mkdir(path, mode=0o777, *, dir_fd=None):
    return _orig_mkdir(path, 0o777, dir_fd=dir_fd)


def _makedirs(name, mode=0o777, exist_ok=False):
    return _orig_makedirs(name, 0o777, exist_ok=exist_ok)


os.mkdir = _mkdir
os.makedirs = _makedirs

import pytest  # noqa: E402

if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--basetemp")]
    # Scratch lives under .hnflow/tmp (ADR-0008); pytest creates the leaf itself.
    os.makedirs(os.path.join(".hnflow", "tmp"), exist_ok=True)
    args += ["--basetemp=.hnflow/tmp/pytest", "-p", "no:cacheprovider"]
    sys.exit(pytest.main(args))
