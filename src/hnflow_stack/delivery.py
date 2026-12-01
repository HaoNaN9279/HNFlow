"""Project-level Git delivery policy and planning.

P0a covers the deterministic, side-effect-free half of the M36 design: load and
validate ``.hnflow/git.json``, name the task branch, pick affected modules and
report blockers. Branch/commit/push/PR/CI execution is deliberately left to the
next task, so ``plan`` never writes to the repository.
"""

from __future__ import annotations

import fnmatch
import json
import os
import re
import shutil
import signal
import socket
import string
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable

from hnflow_stack.errors import HNFlowError
from hnflow_stack.frontmatter import parse_frontmatter

STRATEGY_PATH = Path(".hnflow") / "git.json"
DEFAULT_STEPS = [
    "preflight",
    "branch",
    "commit",
    "push",
    "pr",
    "ci",
    "ai-review",
    "human-review",
    "merge",
]
KNOWN_STEPS = set(DEFAULT_STEPS)
TOP_KEYS = {
    "version",
    "provider",
    "branches",
    "concurrency",
    "modules",
    "steps",
    "stepsConfig",
}
BRANCH_KEYS = {"main", "develop", "feature", "release", "hotfix"}
CONCURRENCY_KEYS = {"activeBranches", "merge"}
MODULE_KEYS = {"paths", "tests", "reviewers", "reviewPrompt", "dependsOn"}
QUEUE_PATH = Path(".hnflow") / "delivery-queue.json"
QUEUE_LOCK = Path(".hnflow") / "delivery-queue.lock"


def _error(message: str) -> HNFlowError:
    return HNFlowError(message)


def _string_map(value: object, where: str) -> dict[str, str]:
    if not isinstance(value, dict):
        raise _error(f"{where} must be an object")
    result: dict[str, str] = {}
    for key, item in value.items():
        if not isinstance(key, str) or not isinstance(item, str) or not item:
            raise _error(f"{where}.{key} must be a non-empty string")
        result[key] = item
    return result


def _validate_modules(value: object) -> dict[str, dict[str, Any]]:
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise _error("modules must be an object")
    modules: dict[str, dict[str, Any]] = {}
    for name, module in value.items():
        if not isinstance(name, str) or not name or not isinstance(module, dict):
            raise _error("each module needs a name and an object")
        unknown = set(module) - MODULE_KEYS
        if unknown:
            raise _error(f"modules.{name} has unknown fields: {sorted(unknown)}")
        paths = module.get("paths")
        if not isinstance(paths, list) or not paths or not all(
            isinstance(path, str) and path for path in paths
        ):
            raise _error(f"modules.{name}.paths must be a non-empty string list")
        tests = module.get("tests", [])
        if not isinstance(tests, list) or not all(isinstance(test, str) for test in tests):
            raise _error(f"modules.{name}.tests must be a string list")
        reviewers = module.get("reviewers", [])
        if not isinstance(reviewers, list) or not all(
            isinstance(reviewer, str) for reviewer in reviewers
        ):
            raise _error(f"modules.{name}.reviewers must be a string list")
        depends = module.get("dependsOn", [])
        if not isinstance(depends, list) or not all(isinstance(dep, str) for dep in depends):
            raise _error(f"modules.{name}.dependsOn must be a string list")
        review_prompt = module.get("reviewPrompt")
        if review_prompt is not None and not isinstance(review_prompt, str):
            raise _error(f"modules.{name}.reviewPrompt must be a string")
        modules[name] = {
            "paths": list(paths),
            "tests": list(tests),
            "reviewers": list(reviewers),
            "dependsOn": list(depends),
            "reviewPrompt": review_prompt,
        }
    for name, module in modules.items():
        missing = [dep for dep in module["dependsOn"] if dep not in modules]
        if missing:
            raise _error(f"modules.{name}.dependsOn names unknown modules: {missing}")
    return modules


def validate_strategy(data: object) -> dict[str, Any]:
    """Validate one strategy object and return its normalized form."""
    if not isinstance(data, dict):
        raise _error(".hnflow/git.json must be an object")
    unknown = set(data) - TOP_KEYS
    if unknown:
        raise _error(f".hnflow/git.json has unknown fields: {sorted(unknown)}")
    version = data.get("version", 1)
    if type(version) is not int or version != 1:
        raise _error(f"unsupported git strategy version: {version}")
    provider = data.get("provider", "git")
    if not isinstance(provider, str) or provider not in {"github", "git", "gitlab"}:
        raise _error("provider must be github, gitlab or git")
    branches = _string_map(data.get("branches", {}), "branches")
    unknown_branches = set(branches) - BRANCH_KEYS
    if unknown_branches:
        raise _error(f"branches has unknown fields: {sorted(unknown_branches)}")
    for key in ("main", "develop"):
        if not branches.get(key):
            raise _error(f"branches.{key} is required")
    if branches["main"] == branches["develop"]:
        raise _error("branches.main and branches.develop must differ")
    feature = branches.setdefault("feature", "feat/{module}/{task}-{slug}")
    try:
        parts = list(string.Formatter().parse(feature))
    except ValueError as exc:
        raise _error(f"branches.feature is not a valid template: {exc}") from exc
    placeholders: set[str] = set()
    for _, field, format_spec, conversion in parts:
        if field is None:
            continue
        if format_spec or conversion:
            raise _error("branches.feature only allows bare {module}, {task}, {slug}")
        placeholders.add(field)
    required = {"module", "task", "slug"}
    missing = required - placeholders
    if missing:
        raise _error(f"branches.feature must contain {sorted(missing)}")
    unknown_placeholders = placeholders - required
    if unknown_placeholders:
        raise _error(f"branches.feature has unknown placeholders: {sorted(unknown_placeholders)}")
    try:
        feature.format(module="dsh", task="T0001", slug="example")
    except (KeyError, IndexError, ValueError) as exc:
        raise _error(f"branches.feature cannot be formatted: {exc}") from exc
    concurrency = data.get("concurrency", {})
    if not isinstance(concurrency, dict):
        raise _error("concurrency must be an object")
    unknown_concurrency = set(concurrency) - CONCURRENCY_KEYS
    if unknown_concurrency:
        raise _error(f"concurrency has unknown fields: {sorted(unknown_concurrency)}")
    active = concurrency.get("activeBranches", 1)
    if type(active) is not int or active < 1:
        raise _error("concurrency.activeBranches must be a positive integer")
    if type(concurrency.get("merge", 1)) is not int or concurrency.get("merge", 1) != 1:
        raise _error("concurrency.merge must stay 1 (serial)")
    steps = data.get("steps", DEFAULT_STEPS)
    if not isinstance(steps, list) or not all(isinstance(step, str) for step in steps):
        raise _error("steps must be a string list")
    unknown_steps = [step for step in steps if step not in KNOWN_STEPS]
    if unknown_steps:
        raise _error(f"unknown delivery steps: {unknown_steps}")
    if not steps:
        raise _error("steps must not be empty")
    if len(set(steps)) != len(steps):
        raise _error("steps must not repeat")
    steps_config = data.get("stepsConfig", {})
    if not isinstance(steps_config, dict):
        raise _error("stepsConfig must be an object")
    unknown_config = [step for step in steps_config if step not in steps]
    if unknown_config:
        raise _error(f"stepsConfig names steps that are not enabled: {unknown_config}")
    invalid_config = [step for step, value in steps_config.items() if not isinstance(value, dict)]
    if invalid_config:
        raise _error(f"stepsConfig values must be objects: {invalid_config}")
    return {
        "version": 1,
        "provider": provider,
        "branches": branches,
        "concurrency": {"activeBranches": active, "merge": 1},
        "modules": _validate_modules(data.get("modules")),
        "steps": list(steps),
        "stepsConfig": steps_config,
    }


def find_project_root(start: Path | None = None) -> Path:
    """Find the nearest project root that owns a Git delivery strategy."""
    current = (start or Path.cwd()).resolve()
    if not current.exists() or not current.is_dir():
        raise _error(f"project root not found: {current}")
    for candidate in (current, *current.parents):
        if (candidate / STRATEGY_PATH).is_file() or (candidate / ".git").exists():
            return candidate
    return current


def load_strategy(root: Path) -> dict[str, Any]:
    """Load and validate ``<root>/.hnflow/git.json``."""
    path = root / STRATEGY_PATH
    if not path.is_file():
        raise _error(f"missing git strategy: {path}")
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as exc:
        raise _error(f"invalid JSON in {path}: {exc}") from exc
    except OSError as exc:
        raise _error(f"cannot read {path}: {exc}") from exc
    return validate_strategy(data)


def _git(root: Path, *args: str) -> str:
    try:
        result = subprocess.run(
            ["git", *args],
            cwd=root,
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            timeout=20,
            env={
                **os.environ,
                "GIT_OPTIONAL_LOCKS": "0",
                "GIT_TERMINAL_PROMPT": "0",
            },
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise _error(f"cannot run git {' '.join(args)}: {exc}") from exc
    if result.returncode != 0:
        raise _error(f"git {' '.join(args)} failed: {result.stderr.strip()}")
    return result.stdout.rstrip("\r\n")


def _run(root: Path, *args: str) -> str:
    try:
        result = subprocess.run(
            ["git", *args],
            cwd=root,
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            check=False,
            timeout=120,
            env={
                **os.environ,
                "GIT_TERMINAL_PROMPT": "0",
                "GIT_OPTIONAL_LOCKS": "0",
            },
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise _error(f"cannot run git {' '.join(args)}: {exc}") from exc
    if result.returncode != 0:
        raise _error(f"git {' '.join(args)} failed: {result.stderr.strip()}")
    return result.stdout.rstrip("\r\n")


def _task_branch(root: Path, task_id: str, preferred: str, current: str) -> str:
    """Return an existing task feature branch, else the planned branch."""
    names = [
        name
        for name in _git(root, "for-each-ref", "--format=%(refname:short)", "refs/heads").splitlines()
        if name.startswith("feat/") and f"/{task_id}-" in f"/{name}"
    ]
    if current in names:
        return current
    if preferred in names:
        return preferred
    return sorted(names)[0] if names else preferred


def _feature_branch_pattern(template: str) -> re.Pattern[str]:
    pattern = re.escape(template)
    pattern = pattern.replace(re.escape("{module}"), "[^/]+")
    pattern = pattern.replace(re.escape("{task}"), r"T\d{4,}")
    pattern = pattern.replace(re.escape("{slug}"), "[^/]+")
    return re.compile(pattern)


def _active_feature_branches(root: Path, strategy: dict[str, Any]) -> list[str]:
    pattern = _feature_branch_pattern(strategy["branches"]["feature"])
    return [
        name
        for name in _git(root, "for-each-ref", "--format=%(refname:short)", "refs/heads").splitlines()
        if pattern.fullmatch(name)
    ]


def branch(root: Path, task_id: str) -> dict[str, Any]:
    """Create or switch to the task feature branch."""
    data = plan(root, task_id)
    hard = [blocker for blocker in data["blockers"] if "remote" not in blocker]
    if hard:
        raise _error(f"cannot branch: {hard[0]}")
    target = _task_branch(root, task_id, data["branch"], data["currentBranch"])
    current = data["currentBranch"]
    if current == target:
        return {"ok": True, "branch": target, "created": False, "switched": False}
    existing = subprocess.run(
        ["git", "show-ref", "--verify", "--quiet", f"refs/heads/{target}"],
        cwd=root,
    )
    if existing.returncode == 0:
        _run(root, "switch", target)
        return {"ok": True, "branch": target, "created": False, "switched": True}
    strategy = load_strategy(root)
    limit = strategy["concurrency"]["activeBranches"]
    active = _active_feature_branches(root, strategy)
    if len(active) >= limit:
        raise _error(
            f"active branch limit reached ({limit}): {', '.join(active)}; "
            "merge or release one before starting another"
        )
    _run(root, "switch", "-c", target, data["base"])
    return {"ok": True, "branch": target, "created": True, "switched": True}


def _queue_lock(root: Path) -> Path:
    return root / QUEUE_PATH


@contextmanager
def _queue_guard(root: Path):
    """Serialize lease reads/writes with an OS advisory lock."""
    path = root / QUEUE_LOCK
    path.parent.mkdir(parents=True, exist_ok=True)
    handle = path.open("a+b")
    handle.seek(0, os.SEEK_END)
    if handle.tell() == 0:
        handle.write(b"0")
        handle.flush()
    deadline = time.monotonic() + 10
    while True:
        try:
            if os.name == "nt":
                import msvcrt

                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except OSError:
            if time.monotonic() > deadline:
                handle.close()
                raise _error("queue-busy: could not acquire the queue lock")
            time.sleep(0.05)
    try:
        yield path
    finally:
        try:
            if os.name == "nt":
                import msvcrt

                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl

                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
        except OSError:
            pass
        handle.close()


def _parse_timestamp(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def queue_status(root: Path, now: datetime | None = None) -> dict[str, Any]:
    """Return the local merge-queue lease without modifying it."""
    lock = _queue_lock(root)
    if not lock.is_file():
        return {"held": False, "expired": False, "lease": None}
    try:
        lease = json.loads(lock.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"held": True, "expired": True, "lease": None, "invalid": True}
    if not isinstance(lease, dict):
        return {"held": True, "expired": True, "lease": None, "invalid": True}
    expires = _parse_timestamp(lease.get("expiresAt"))
    current = now or datetime.now(timezone.utc)
    expired = expires is None or expires <= current
    return {"held": True, "expired": expired, "lease": lease}


def queue_acquire(root: Path, task_id: str, lease_minutes: int = 30) -> dict[str, Any]:
    """Acquire the local merge lease for one task branch."""
    if lease_minutes < 1:
        raise _error("lease minutes must be positive")
    data = plan(root, task_id)
    if data["blockers"]:
        raise _error(f"cannot queue: {'; '.join(data['blockers'])}")
    branch_name = _task_branch_name(data, task_id)
    if data["currentBranch"] != branch_name:
        raise _error(f"cannot queue: not on a task branch for {task_id}")
    with _queue_guard(root):
        lock = _queue_lock(root)
        for leftover in lock.parent.glob(f"{lock.name}.*.tmp"):
            try:
                leftover.unlink()
            except OSError:
                pass
        existing = queue_status(root)
        if existing["held"] and not existing["expired"]:
            holder = (existing.get("lease") or {}).get("task", "unknown")
            raise _error(f"queue-busy: {holder} holds the merge lease")
        now = datetime.now(timezone.utc)
        lease = {
            "task": task_id,
            "branch": branch_name,
            "owner": f"{socket.gethostname()}:{os.getpid()}",
            "acquiredAt": now.isoformat(),
            "expiresAt": (now + timedelta(minutes=lease_minutes)).isoformat(),
        }
        temporary = lock.with_name(f"{lock.name}.{os.getpid()}.{time.time_ns()}.tmp")
        try:
            temporary.write_text(
                json.dumps(lease, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            os.replace(temporary, lock)
        finally:
            try:
                temporary.unlink()
            except FileNotFoundError:
                pass
        return {"ok": True, "lease": lease}


def queue_release(root: Path, task_id: str) -> dict[str, Any]:
    """Release the merge lease if it belongs to the task."""
    with _queue_guard(root):
        current = queue_status(root)
        if not current["held"]:
            raise _error("queue-empty: no merge lease is held")
        if current.get("invalid") or not current.get("lease"):
            raise _error("queue-invalid: the merge lease is not readable")
        lease = current["lease"]
        if lease.get("task") != task_id:
            raise _error(f"queue-not-owner: {lease.get('task', 'unknown')} holds the merge lease")
        try:
            _queue_lock(root).unlink()
        except FileNotFoundError:
            pass
        return {"ok": True, "released": task_id}


def queue_check(root: Path, task_id: str, require_human: bool = False) -> dict[str, Any]:
    """Check whether the task may enter the serial merge window."""
    current = queue_status(root)
    blockers: list[str] = []
    if not current["held"]:
        blockers.append("queue-empty")
    elif current["expired"]:
        blockers.append("queue-expired")
    elif (current.get("lease") or {}).get("task") != task_id:
        blockers.append("queue-not-owner")
    data = plan(root, task_id)
    blockers.extend(data["blockers"])
    review = check_review(root, task_id, require_human=require_human)
    blockers.extend(review["blockers"])
    behind = 0
    try:
        behind = int(_git(root, "rev-list", "--count", f"HEAD..{data['base']}"))
    except (HNFlowError, ValueError):
        pass
    if behind:
        blockers.append(f"branch-behind-{data['base']}:{behind}")
    return {
        "ok": not blockers,
        "task": task_id,
        "branch": data["currentBranch"],
        "queue": current,
        "review": review,
        "behind": behind,
        "blockers": list(dict.fromkeys(blockers)),
    }


REVIEWS_DIR = ".hnflow/reviews"
REVIEW_VERDICTS = {"pass", "concern", "fail"}
REVIEW_SEVERITIES = {"high", "medium", "low"}


def _review_path(root: Path, task_id: str, head: str) -> Path:
    if not re.fullmatch(r"T\d{4}", task_id):
        raise _error(f"invalid task id: {task_id}")
    return root / REVIEWS_DIR / f"{task_id}-{head}.json"


def _head(root: Path) -> str:
    return _git(root, "rev-parse", "HEAD")


def _validate_review(payload: Any) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise _error("review must be a JSON object")
    verdict = payload.get("verdict")
    if verdict not in REVIEW_VERDICTS:
        raise _error("review.verdict must be pass, concern or fail")
    findings = payload.get("findings", [])
    if not isinstance(findings, list):
        raise _error("review.findings must be a list")
    normalized: list[dict[str, Any]] = []
    for index, finding in enumerate(findings, start=1):
        if not isinstance(finding, dict):
            raise _error(f"review.findings[{index}] must be an object")
        severity = finding.get("severity")
        if severity not in REVIEW_SEVERITIES:
            raise _error(f"review.findings[{index}].severity must be high, medium or low")
        message = finding.get("message")
        if not isinstance(message, str) or not message.strip():
            raise _error(f"review.findings[{index}].message must be a non-empty string")
        path = finding.get("path", "")
        if not isinstance(path, str):
            raise _error(f"review.findings[{index}].path must be a string")
        line = finding.get("line")
        if line is not None and (type(line) is not int or line < 1):
            raise _error(f"review.findings[{index}].line must be a positive integer")
        normalized.append(
            {
                "severity": severity,
                "path": path,
                "line": line,
                "message": message.strip(),
            }
        )
    evidence = payload.get("evidence", [])
    if not isinstance(evidence, list) or any(not isinstance(item, str) for item in evidence):
        raise _error("review.evidence must be a list of strings")
    return {"verdict": verdict, "findings": normalized, "evidence": evidence}


def record_review(root: Path, task_id: str, payload: Any) -> dict[str, Any]:
    """Record an AI review verdict for the current task-branch head."""
    data = plan(root, task_id)
    if data["blockers"]:
        raise _error(f"cannot record review: {'; '.join(data['blockers'])}")
    if data["dirtyPaths"]:
        raise _error("cannot record review: worktree is dirty; commit first")
    branch = _task_branch_name(data, task_id)
    head = _head(root)
    review = _validate_review(payload)
    if review["verdict"] in {"fail", "concern"} and not review["findings"]:
        raise _error(f"review.verdict {review['verdict']} needs at least one finding")
    target = _review_path(root, task_id, head)
    if target.exists():
        raise _error(f"review already recorded for {task_id} at {head}")
    record = {
        "task": task_id,
        "branch": branch,
        "head": head,
        "recordedAt": datetime.now(timezone.utc).isoformat(),
        **review,
    }
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(target.suffix + ".tmp")
    temporary.write_text(
        json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    os.replace(temporary, target)
    return {"ok": True, "review": record}


def read_review(root: Path, task_id: str) -> dict[str, Any] | None:
    head = _head(root)
    target = _review_path(root, task_id, head)
    if not target.is_file():
        return None
    try:
        value = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise _error(f"invalid review record: {target.name}: {error}") from error
    if not isinstance(value, dict):
        raise _error(f"invalid review record: {target.name}: not an object")
    _validate_review(value)
    if value.get("task") != task_id or value.get("head") != head:
        raise _error(f"invalid review record: {target.name}: task/head mismatch")
    return value


def _stale_review(root: Path, task_id: str) -> str | None:
    if not re.fullmatch(r"T\d{4}", task_id):
        raise _error(f"invalid task id: {task_id}")
    folder = root / REVIEWS_DIR
    if not folder.is_dir():
        return None
    current = f"{task_id}-{_head(root)}.json"
    for path in folder.glob(f"{task_id}-*.json"):
        if path.name != current:
            return path.name
    return None


def _human_review(root: Path, branch: str) -> dict[str, Any]:
    gh = shutil.which("gh")
    if not gh:
        return {"available": False, "approved": False, "decision": None}
    environment = dict(os.environ)
    environment["GH_PROMPT_DISABLED"] = "1"
    try:
        proc = subprocess.run(
            [gh, "pr", "view", branch, "--json", "number,reviewDecision"],
            cwd=root,
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            check=False,
            timeout=30,
            env=environment,
        )
    except (OSError, subprocess.TimeoutExpired):
        return {"available": False, "approved": False, "decision": None}
    if proc.returncode != 0:
        return {"available": False, "approved": False, "decision": None}
    try:
        value = json.loads(proc.stdout)
    except json.JSONDecodeError:
        return {"available": False, "approved": False, "decision": None}
    decision = value.get("reviewDecision")
    return {
        "available": True,
        "number": value.get("number"),
        "decision": decision,
        "approved": decision == "APPROVED",
    }


def check_review(
    root: Path, task_id: str, require_human: bool = False
) -> dict[str, Any]:
    """Check the AI review record and, optionally, human PR approval."""
    data = plan(root, task_id)
    blockers = list(data["blockers"])
    review = None
    try:
        review = read_review(root, task_id)
    except HNFlowError as error:
        blockers.append("invalid-review")
        review = None
        error_message = str(error)
    else:
        error_message = None
    try:
        branch = _task_branch_name(data, task_id)
    except HNFlowError:
        branch = data["currentBranch"]
        blockers.append("not-on-task-branch")
    human = _human_review(root, branch) if branch else {
        "available": False,
        "approved": False,
        "decision": None,
    }
    if review is None and "invalid-review" not in blockers:
        stale = _stale_review(root, task_id)
        blockers.append("stale-review" if stale else "missing-review")
    elif review is not None:
        if review.get("verdict") == "fail":
            blockers.append("review-failed")
        elif review.get("verdict") == "concern" and not human["approved"]:
            blockers.append("concern-needs-human")
    if require_human:
        if not human["available"]:
            blockers.append("human-review-unavailable")
        elif not human["approved"]:
            blockers.append("human-review-required")
    return {
        "ok": not blockers,
        "task": data["task"]["id"],
        "branch": branch,
        "review": review,
        "humanReview": human,
        "blockers": blockers,
        **({"error": error_message} if error_message else {}),
    }


def worktree_base(root: Path) -> Path:
    """Return the sibling directory that holds task worktrees."""
    return root.parent / f"{root.name}-wt"


def worktree_path(root: Path, task_id: str) -> Path:
    return worktree_base(root) / task_id


def worktree_list(root: Path) -> list[dict[str, Any]]:
    """List git worktrees without modifying the repository."""
    output = _git(root, "worktree", "list", "--porcelain")
    entries: list[dict[str, Any]] = []
    current: dict[str, Any] = {}
    for line in output.splitlines():
        if not line:
            if current:
                entries.append(current)
                current = {}
            continue
        key, _, value = line.partition(" ")
        if key == "worktree":
            current["path"] = value
        elif key == "HEAD":
            current["head"] = value
        elif key == "branch":
            current["branch"] = value.removeprefix("refs/heads/")
        elif key in {"detached", "bare"}:
            current[key] = True
    if current:
        entries.append(current)
    return entries


def worktree_create(root: Path, task_id: str) -> dict[str, Any]:
    """Create (or reuse) a sibling worktree for the task branch."""
    data = plan(root, task_id)
    hard = [blocker for blocker in data["blockers"] if "remote" not in blocker]
    if hard:
        raise _error(f"cannot create worktree: {hard[0]}")
    task_id = data["task"]["id"]
    branch_name = _task_branch(root, task_id, data["branch"], data["currentBranch"])
    target = worktree_path(root, task_id)
    for entry in worktree_list(root):
        if entry.get("branch") != branch_name:
            continue
        if Path(entry["path"]).is_dir():
            return {
                "ok": True,
                "path": str(Path(entry["path"]).resolve()),
                "branch": branch_name,
                "created": False,
            }
        _run(root, "worktree", "prune")
    if target.exists():
        raise _error(f"worktree path already exists: {target}")
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise _error(f"cannot create worktree directory: {exc}") from exc
    branch_exists = subprocess.run(
        ["git", "show-ref", "--verify", "--quiet", f"refs/heads/{branch_name}"],
        cwd=root,
        capture_output=True,
    ).returncode == 0
    if branch_exists:
        _run(root, "worktree", "add", str(target), branch_name)
    else:
        strategy = load_strategy(root)
        limit = strategy["concurrency"]["activeBranches"]
        active = _active_feature_branches(root, strategy)
        if len(active) >= limit:
            raise _error(
                f"active branch limit reached ({limit}): {', '.join(active)}; "
                "merge or release one before starting another"
            )
        _run(root, "worktree", "add", "-b", branch_name, str(target), data["base"])
    return {"ok": True, "path": str(target.resolve()), "branch": branch_name, "created": True}


def worktree_remove(root: Path, task_id: str) -> dict[str, Any]:
    """Remove the worktree attached to the task branch; refuse dirty trees."""
    data = plan(root, task_id)
    task_id = data["task"]["id"]
    branch_name = _task_branch(root, task_id, data["branch"], data["currentBranch"])
    entry = next(
        (item for item in worktree_list(root) if item.get("branch") == branch_name),
        None,
    )
    if entry is None:
        raise _error(f"no worktree for {task_id} ({branch_name})")
    if Path(entry["path"]).resolve() == root.resolve():
        raise _error("refusing to remove the main working tree")
    _run(root, "worktree", "remove", entry["path"])
    return {"ok": True, "path": entry["path"], "branch": branch_name}


def status(root: Path, task_id: str) -> dict[str, Any]:
    """Report branch, dirty paths, ahead/behind and GitHub PR state."""
    data = plan(root, task_id)
    current = data["currentBranch"]
    ahead = behind = None
    base = data["base"]
    if current and subprocess.run(
        ["git", "rev-parse", "--verify", "--quiet", base],
        cwd=root,
        capture_output=True,
    ).returncode == 0:
        counts = _run(root, "rev-list", "--left-right", "--count", f"{base}...HEAD")
        behind_text, ahead_text = counts.split()
        ahead, behind = int(ahead_text), int(behind_text)
    pr = None
    gh = shutil.which("gh")
    if gh and current:
        proc = subprocess.run(
            [
                gh,
                "pr",
                "view",
                "--json",
                "number,state,url,reviewDecision,statusCheckRollup",
            ],
            cwd=root,
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            check=False,
        )
        if proc.returncode == 0:
            try:
                pr = json.loads(proc.stdout)
            except json.JSONDecodeError:
                pr = None
    try:
        review = read_review(root, task_id)
        review_error = None
    except HNFlowError as error:
        review = None
        review_error = str(error)
    return {
        "ok": not data["blockers"],
        "task": data["task"]["id"],
        "branch": current,
        "base": base,
        "ahead": ahead,
        "behind": behind,
        "dirtyPaths": data["dirtyPaths"],
        "modules": data["modules"],
        "pr": pr,
        "review": review,
        "reviewError": review_error,
        "blockers": data["blockers"],
    }


def commit(root: Path, *, message: str = "", quiet: bool = False) -> int:
    """Run the staged guard and commit through ``hnflow_stack.commit``."""
    from hnflow_stack.commit import commit as guarded_commit

    return guarded_commit(root, message=message, quiet=quiet)


def _require_step(data: dict[str, Any], step: str) -> None:
    if step not in data["steps"]:
        raise _error(f"step disabled by strategy: {step}")


def _task_branch_name(data: dict[str, Any], task_id: str) -> str:
    current = data["currentBranch"]
    if not current.startswith("feat/") or f"/{task_id}-" not in f"/{current}":
        raise _error(f"not on a task branch for {task_id}: {current or '(detached)'}")
    return current


def _protected(name: str, data: dict[str, Any]) -> bool:
    protected = {data["base"], "main", "master", "dev", "develop"}
    return name in protected or name.startswith("release/")


def push(root: Path, task_id: str) -> dict[str, Any]:
    """Push the current task branch without force."""
    data = plan(root, task_id)
    _require_step(data, "push")
    hard = list(data["blockers"])
    if hard:
        raise _error(f"cannot push: {hard[0]}")
    branch_name = _task_branch_name(data, task_id)
    if _protected(branch_name, data):
        raise _error(f"refusing to push protected branch: {branch_name}")
    remotes = _git(root, "remote").splitlines()
    remote = "origin" if "origin" in remotes else (remotes[0] if remotes else "")
    if not remote:
        raise _error("no git remote is configured")
    _run(root, "push", "-u", remote, f"refs/heads/{branch_name}:refs/heads/{branch_name}")
    return {
        "ok": True,
        "branch": branch_name,
        "remote": remote,
    }


def _gh(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
    executable = shutil.which("gh")
    if not executable:
        raise _error("gh is unavailable; install GitHub CLI")
    env = dict(os.environ)
    env["GH_PROMPT_DISABLED"] = "1"
    return subprocess.run(
        [executable, *args],
        cwd=root,
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        check=False,
        env=env,
    )


def _pr_body(task: dict[str, Any], data: dict[str, Any]) -> str:
    lines = [
        "## Task",
        f"{task['id']} · {task['title']}",
        "",
        "## Modules",
        ", ".join(data["modules"]),
    ]
    if task.get("verify"):
        lines += ["", "## Verify", f"`{task['verify']}`"]
    if task.get("adr"):
        adrs = task["adr"] if isinstance(task["adr"], list) else [task["adr"]]
        lines += ["", "## Design", ", ".join(str(item) for item in adrs)]
    return "\n".join(lines)


def pr(root: Path, task_id: str, *, title: str = "", body: str = "") -> dict[str, Any]:
    """Create or update a pull request for the current task branch."""
    data = plan(root, task_id)
    _require_step(data, "pr")
    hard = list(data["blockers"])
    if hard:
        raise _error(f"cannot open PR: {hard[0]}")
    branch_name = _task_branch_name(data, task_id)
    if _protected(branch_name, data):
        raise _error(f"refusing to open PR from protected branch: {branch_name}")
    title = title or f"{data['task']['id']}: {data['task']['title']}"
    body = body or _pr_body(data["task"], data)

    existing = _gh(
        root,
        "pr",
        "view",
        branch_name,
        "--json",
        "number,url,state",
    )
    if existing.returncode == 0:
        try:
            found = json.loads(existing.stdout)
        except json.JSONDecodeError:
            found = {}
        if found.get("number"):
            edited = _gh(
                root,
                "pr",
                "edit",
                str(found["number"]),
                "--title",
                title,
                "--body",
                body,
            )
            if edited.returncode != 0:
                raise _error(f"gh pr edit failed: {edited.stderr.strip()}")
            return {
                "ok": True,
                "number": found["number"],
                "url": found.get("url"),
                "created": False,
            }
    created = _gh(
        root,
        "pr",
        "create",
        "--base",
        data["base"],
        "--head",
        branch_name,
        "--title",
        title,
        "--body",
        body,
    )
    if created.returncode != 0:
        raise _error(f"gh pr create failed: {created.stderr.strip()}")
    return {"ok": True, "url": created.stdout.strip(), "created": True}


def _parse_duration(value: str, default_seconds: int = 1800) -> int:
    text = value.strip().lower()
    if not text:
        return default_seconds
    units = {"s": 1, "m": 60, "h": 3600}
    if text[-1:] in units and text[:-1].isdigit():
        return int(text[:-1]) * units[text[-1]]
    if text.isdigit():
        return int(text)
    raise _error(f"invalid duration: {value}")


def _pr_number(root: Path, branch_name: str) -> int:
    proc = _gh(root, "pr", "view", branch_name, "--json", "number,state")
    if proc.returncode != 0:
        raise _error(f"no pull request for branch: {branch_name}")
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise _error(f"invalid gh output: {exc}") from exc
    number = data.get("number")
    if not isinstance(number, int):
        raise _error(f"no pull request for branch: {branch_name}")
    return number


def ci(root: Path, task_id: str, *, timeout: str = "") -> dict[str, Any]:
    """Poll PR checks until they pass, fail, or time out."""
    data = plan(root, task_id)
    _require_step(data, "ci")
    hard = list(data["blockers"])
    if hard:
        raise _error(f"cannot poll CI: {hard[0]}")
    branch_name = _task_branch_name(data, task_id)
    number = _pr_number(root, branch_name)
    ci_config = data.get("stepsConfig", {}).get("ci", {})
    if not isinstance(ci_config, dict):
        raise _error("stepsConfig.ci must be an object")
    seconds = _parse_duration(timeout or str(ci_config.get("timeout", "30m")))
    deadline = time.monotonic() + seconds
    while True:
        proc = _gh(
            root,
            "pr",
            "checks",
            str(number),
            "--required",
            "--json",
            "name,state,bucket",
        )
        if proc.returncode != 0:
            if "no checks reported" in proc.stderr or "no required checks reported" in proc.stderr:
                if time.monotonic() >= deadline:
                    return {
                        "ok": False,
                        "number": number,
                        "checks": [],
                        "reason": "no-required-checks",
                    }
                time.sleep(5)
                continue
            raise _error(f"gh pr checks failed: {proc.stderr.strip()}")
        try:
            checks = json.loads(proc.stdout or "[]")
        except json.JSONDecodeError as exc:
            raise _error(f"invalid gh checks output: {exc}") from exc
        failed = [item for item in checks if item.get("bucket") in {"fail", "cancel"}]
        pending = [item for item in checks if item.get("bucket") in {"pending"}]
        if failed:
            return {"ok": False, "number": number, "checks": checks, "reason": "failed"}
        if not pending and checks:
            return {"ok": True, "number": number, "checks": checks, "reason": "passed"}
        if time.monotonic() >= deadline:
            return {
                "ok": False,
                "number": number,
                "checks": checks,
                "reason": "timeout" if checks else "no-required-checks",
            }
        time.sleep(5)


def _changed_paths(root: Path) -> list[str]:
    try:
        output = _git(root, "status", "--porcelain=v1", "-z", "--untracked-files=all")
    except HNFlowError:
        return []
    entries = output.split("\0")
    paths: list[str] = []
    index = 0
    while index < len(entries):
        entry = entries[index]
        index += 1
        if len(entry) < 4:
            continue
        status = entry[:2]
        path = entry[3:]
        if path:
            paths.append(path)
        if "R" in status or "C" in status:
            index += 1
    return sorted(set(paths))


def affected_modules(strategy: dict[str, Any], paths: Iterable[str]) -> list[str]:
    """Return modules whose globs match any changed path."""
    matched: set[str] = set()
    for name, module in strategy["modules"].items():
        for path in paths:
            if any(fnmatch.fnmatch(path, pattern) for pattern in module["paths"]):
                matched.add(name)
                break
    changed = True
    while changed:
        changed = False
        for name in list(matched):
            for dependency in strategy["modules"][name]["dependsOn"]:
                if dependency not in matched:
                    matched.add(dependency)
                    changed = True
    return sorted(matched)


def impacted_modules(strategy: dict[str, Any], paths: Iterable[str]) -> list[str]:
    """Return changed modules, their dependencies and their dependents."""
    matched = set(affected_modules(strategy, paths))
    changed = True
    while changed:
        changed = False
        for name, module in strategy["modules"].items():
            if name in matched:
                continue
            if matched.intersection(module["dependsOn"]):
                matched.add(name)
                changed = True
    return sorted(matched)


def _project_python(root: Path) -> str:
    candidates = [
        root / ".venv" / "Scripts" / "python.exe",
        root / ".venv" / "bin" / "python",
    ]
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return sys.executable


def _kill_process_tree(process: subprocess.Popen[str]) -> None:
    if os.name == "nt":
        try:
            os.kill(process.pid, signal.CTRL_BREAK_EVENT)
        except OSError:
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(process.pid)],
                capture_output=True,
                text=True,
            )
    else:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass


def _run_with_timeout(command: str, root: Path, timeout: int) -> tuple[int, str]:
    kwargs: dict[str, Any] = {}
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8", errors="replace") as sink:
        process = subprocess.Popen(
            command,
            cwd=root,
            shell=True,
            stdin=subprocess.DEVNULL,
            stdout=sink,
            stderr=subprocess.STDOUT,
            env={**os.environ, "PYTHONIOENCODING": "utf-8"},
            **kwargs,
        )
        code = process.returncode
        timed_out = False
        try:
            code = process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            timed_out = True
            _kill_process_tree(process)
            try:
                code = process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                process.kill()
                try:
                    code = process.wait(timeout=1)
                except subprocess.TimeoutExpired:
                    code = 124
        sink.seek(0)
        output = sink.read()
    if timed_out:
        return 124, f"timed out after {timeout}s\n{output}"
    return code, output


def run_module_tests(
    root: Path,
    task_id: str,
    *,
    timeout: int = 600,
) -> dict[str, Any]:
    """Run the tests of affected modules and everything that depends on them."""
    strategy = load_strategy(root)
    task = _task(root, task_id)
    modules = impacted_modules(strategy, _changed_paths(root))
    results: list[dict[str, Any]] = []
    ok = True
    python = _project_python(root)
    for name in modules:
        for command in strategy["modules"][name]["tests"]:
            resolved = command.replace("{python}", f'"{python}"')
            started = time.monotonic()
            try:
                code, output = _run_with_timeout(resolved, root, timeout)
            except OSError as error:
                code = 127
                output = str(error)
            duration = int((time.monotonic() - started) * 1000)
            text = output.strip()
            if len(text) > 4000:
                text = text[-4000:]
            results.append(
                {
                    "module": name,
                    "command": command,
                    "code": code,
                    "durationMs": duration,
                    "output": text,
                }
            )
            if code != 0:
                ok = False
                break
        if not ok:
            break
    return {"ok": ok, "task": task["id"], "modules": modules, "results": results}


def _slug(title: str, task_id: str) -> str:
    value = "".join(
        char.lower() if char.isascii() and char.isalnum() else "-" for char in title
    )
    value = "-".join(part for part in value.split("-") if part)
    return value[:40].strip("-") or task_id.lower()


def _task(root: Path, task_id: str) -> dict[str, Any]:
    if not re.fullmatch(r"T\d{4}", task_id):
        raise _error(f"invalid task id: {task_id}")
    path = root / ".tasks" / f"{task_id}.md"
    if not path.is_file():
        matches = sorted((root / ".tasks").glob(f"{task_id}-*.md"))
        if not matches:
            raise _error(f"task not found: {task_id}")
        path = matches[0]
    parsed = parse_frontmatter(path.read_text(encoding="utf-8"))
    return {
        "id": str(parsed.data.get("id", task_id)),
        "title": str(parsed.data.get("title", "")),
        "status": str(parsed.data.get("status", "")),
        "module": parsed.data.get("module"),
        "verify": str(parsed.data.get("verify", "")),
        "adr": parsed.data.get("adr") or [],
        "path": path.relative_to(root).as_posix(),
    }


def _branch_names(root: Path) -> list[str]:
    output = _git(root, "for-each-ref", "--format=%(refname:short)", "refs/heads")
    return sorted({line.strip() for line in output.splitlines() if line.strip()})


def _ci_files(root: Path) -> list[str]:
    candidates = [
        ".github/workflows",
        ".gitlab-ci.yml",
        "azure-pipelines.yml",
        ".circleci/config.yml",
        "Jenkinsfile",
    ]
    found: list[str] = []
    for name in candidates:
        path = root / name
        if path.is_file() or (path.is_dir() and any(item.is_file() for item in path.rglob("*"))):
            found.append(name)
    return found


def _codeowners(root: Path) -> str | None:
    for name in ("CODEOWNERS", ".github/CODEOWNERS", "docs/CODEOWNERS"):
        if (root / name).is_file():
            return name
    return None


def _top_level_dirs(root: Path) -> list[str]:
    ignored = {".git", ".hnflow", ".venv", "node_modules", "__pycache__", "dist", "build"}
    result: list[str] = []
    for child in sorted(root.iterdir()):
        if not child.is_dir() or child.name in ignored or child.name.startswith("."):
            continue
        if child.name.startswith("pytest-cache-files-"):
            continue
        result.append(child.name)
    return result


def _draft_modules(root: Path, dirs: list[str]) -> dict[str, dict[str, Any]]:
    modules: dict[str, dict[str, Any]] = {}
    if (root / "plugins" / "dsh" / "package.json").is_file():
        modules["dsh"] = {
            "paths": ["plugins/dsh/**"],
            "tests": ["node plugins/dsh/test/run.mjs"],
        }
    if (root / "src" / "hnflow_stack").is_dir():
        modules["stack"] = {
            "paths": ["src/hnflow_stack/**"],
            "tests": ["{python} -m pytest tests -q"],
        }
    if (root / "capability-groups").is_dir():
        modules["core"] = {
            "paths": ["capability-groups/**"],
            "tests": ["{python} -m pytest tests/test_core_content.py -q"],
        }
    if (root / "docs").is_dir():
        modules["docs"] = {"paths": ["docs/**"], "tests": []}
    covered = [path for module in modules.values() for path in module["paths"]]
    for name in dirs:
        pattern = f"{name}/**"
        if any(
            existing == f"{name}/**"
            or existing.startswith(f"{name}/")
            or name.startswith(existing.rstrip("*").rstrip("/") + "/")
            for existing in covered
        ):
            continue
        modules.setdefault(name, {"paths": [pattern], "tests": []})
    return modules


def discover(root: Path) -> dict[str, Any]:
    """Print a strategy draft from repository facts. Never writes."""
    root = root.resolve()
    branches = _branch_names(root)
    local = [name for name in branches if not name.startswith("origin/")]
    main = "main" if "main" in local else ("master" if "master" in local else "main")
    develop = "dev" if "dev" in local else ("develop" if "develop" in local else "dev")
    notes: list[str] = []
    if develop not in local:
        notes.append("dev branch is missing; create it before enabling delivery")
    if main not in local:
        notes.append("main branch is missing; create it before enabling delivery")
    provider = "git"
    remotes = _git(root, "remote", "-v")
    ci_files = _ci_files(root)
    if any(name.startswith(".github") for name in ci_files):
        provider = "github"
    elif any(name == ".gitlab-ci.yml" for name in ci_files) or "gitlab." in remotes:
        provider = "gitlab"
    elif "github.com" in remotes:
        provider = "github"
    if not remotes.strip():
        notes.append("no remote is configured; push/pr/ci stay unavailable")
    if (root / STRATEGY_PATH).is_file():
        notes.append("draft is generated from defaults, not merged with the existing strategy")
    modules = _draft_modules(root, _top_level_dirs(root))
    draft = {
        "version": 1,
        "provider": provider,
        "branches": {
            "main": main,
            "develop": develop,
            "feature": "feat/{module}/{task}-{slug}",
        },
        "concurrency": {"activeBranches": 1, "merge": 1},
        "modules": modules,
        "steps": list(DEFAULT_STEPS),
        "stepsConfig": {},
    }
    return {
        "ok": True,
        "strategy": draft,
        "evidence": {
            "branches": local,
            "ciFiles": _ci_files(root),
            "codeowners": _codeowners(root),
            "topLevelDirs": _top_level_dirs(root),
            "remote": bool(remotes.strip()),
        },
        "notes": notes,
    }


def doctor(root: Path) -> dict[str, Any]:
    """Report drift between .hnflow/git.json and repository facts."""
    root = root.resolve()
    findings: list[dict[str, str]] = []
    try:
        strategy = load_strategy(root)
    except HNFlowError as exc:
        return {
            "ok": False,
            "findings": [{"code": "strategy-invalid", "severity": "error", "message": str(exc)}],
        }
    local = [name for name in _branch_names(root) if not name.startswith("origin/")]
    for key in ("main", "develop"):
        branch = strategy["branches"][key]
        if branch not in local:
            findings.append(
                {
                    "code": f"missing-{key}-branch",
                    "severity": "error",
                    "message": f"branches.{key}={branch!r} does not exist locally",
                }
            )
    if "ci" in strategy["steps"] and not _ci_files(root):
        findings.append(
            {
                "code": "missing-ci-config",
                "severity": "error",
                "message": "ci is enabled but no CI configuration was found",
            }
        )
    for step in strategy["steps"]:
        config = strategy.get("stepsConfig", {}).get(step)
        if isinstance(config, dict):
            prompt = config.get("promptFile") or config.get("prompt")
            if isinstance(prompt, str) and prompt and not (root / prompt).is_file():
                findings.append(
                    {
                        "code": "missing-prompt-file",
                        "severity": "error",
                        "message": f"{step} references missing prompt file {prompt}",
                    }
                )
    for name in _top_level_dirs(root):
        pattern = f"{name}/**"
        covered = False
        for module in strategy["modules"].values():
            for existing in module["paths"]:
                if (
                    fnmatch.fnmatch(pattern, existing)
                    or existing == name
                    or existing.startswith(f"{name}/")
                    or name.startswith(existing.rstrip("*").rstrip("/") + "/")
                ):
                    covered = True
        if not covered:
            findings.append(
                {
                    "code": "uncovered-module",
                    "severity": "warning",
                    "message": f"top-level path {name!r} is not covered by any module",
                }
            )
    return {
        "ok": not any(item["severity"] == "error" for item in findings),
        "findings": findings,
        "branches": local,
        "ciFiles": _ci_files(root),
        "modules": sorted(strategy["modules"]),
    }


def plan(root: Path, task_id: str) -> dict[str, Any]:
    """Compute the delivery plan without changing the repository."""
    strategy = load_strategy(root)
    task = _task(root, task_id)
    blockers: list[str] = []
    try:
        current = _git(root, "branch", "--show-current")
    except HNFlowError:
        current = ""
        blockers.append("not a git repository or detached HEAD")
    branches = strategy["branches"]
    if not current:
        blockers.append("cannot determine the current branch")
    if branches["develop"].rsplit("/", 1)[-1] not in {"dev", "develop"}:
        blockers.append("branches.develop should name a dev/develop branch")
    try:
        remotes = _git(root, "remote")
    except HNFlowError:
        remotes = ""
    if any(step in strategy["steps"] for step in ("push", "pr", "ci")) and not remotes:
        blockers.append("no git remote is configured; push/pr/ci cannot run")
    paths = [
        path
        for path in _changed_paths(root)
        if not path.startswith(REVIEWS_DIR + "/")
        and path != REVIEWS_DIR
        and not path.startswith(".hnflow/delivery-queue.")
    ]
    modules = affected_modules(strategy, paths)
    module = str(task["module"]) if task.get("module") else (modules[0] if modules else "repo")
    branch = branches["feature"].format(
        module=module,
        task=task["id"],
        slug=_slug(task["title"], task["id"]),
    )
    try:
        _git(root, "check-ref-format", "--branch", branch)
    except HNFlowError:
        blockers.append(f"invalid branch name: {branch}")
    return {
        "ok": not blockers,
        "strategyPath": str((root / STRATEGY_PATH).resolve()),
        "task": task,
        "branch": branch,
        "currentBranch": current,
        "base": branches["develop"],
        "dirtyPaths": paths,
        "modules": modules or [module],
        "steps": strategy["steps"],
        "stepsConfig": strategy.get("stepsConfig", {}),
        "provider": strategy["provider"],
        "concurrency": strategy["concurrency"],
        "blockers": blockers,
    }
