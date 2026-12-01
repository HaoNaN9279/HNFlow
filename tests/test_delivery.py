"""Tests for the project-level Git delivery policy."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from hnflow_stack.cli import main
from hnflow_stack import delivery as delivery_module
from hnflow_stack.delivery import (
    affected_modules,
    branch,
    commit,
    discover,
    doctor,
    find_project_root,
    load_strategy,
    plan,
    status,
    validate_strategy,
)
from hnflow_stack.errors import HNFlowError


def _git(root: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, text=True)


def _repo(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    root.mkdir()
    _git(root, "init", "-b", "dev")
    _git(root, "config", "user.email", "test@example.com")
    _git(root, "config", "user.name", "Test")
    _git(root, "remote", "add", "origin", "https://example.invalid/repo.git")
    (root / ".hnflow").mkdir()
    (root / ".hnflow" / "reviews").mkdir()
    (root / ".gitignore").write_text(
        ".hnflow/reviews/\n.hnflow/delivery-queue.json\n", encoding="utf-8"
    )
    (root / ".tasks").mkdir()
    (root / "src").mkdir()
    (root / "src" / "api.py").write_text("x = 1\n", encoding="utf-8")
    (root / ".tasks" / "T0001-demo.md").write_text(
        "---\nid: T0001\ntitle: Add API route\nstatus: doing\nmodule: api\n---\n\nbody\n",
        encoding="utf-8",
    )
    strategy = {
        "version": 1,
        "provider": "git",
        "branches": {"main": "main", "develop": "dev"},
        "modules": {
            "api": {"paths": ["src/api*"], "tests": ["pytest tests/api"]},
        },
    }
    (root / ".hnflow" / "git.json").write_text(
        json.dumps(strategy, indent=2), encoding="utf-8"
    )
    return root


def _commit(root: Path, message: str = "baseline") -> None:
    _git(root, "add", "-A")
    _git(root, "commit", "-m", message)


def _snapshot(root: Path) -> tuple[str, str, bytes]:
    def capture(*args: str) -> str:
        result = subprocess.run(
            ["git", *args], cwd=root, check=True, capture_output=True, text=True
        )
        return result.stdout

    index = root / ".git" / "index"
    return (
        capture("rev-parse", "--verify", "HEAD"),
        capture("for-each-ref"),
        index.read_bytes() if index.is_file() else b"",
    )


def test_validate_rejects_unknown_fields_and_steps(tmp_path: Path) -> None:
    with pytest.raises(HNFlowError, match="unknown fields"):
        validate_strategy({"branches": {"main": "main", "develop": "dev"}, "extra": 1})
    with pytest.raises(HNFlowError, match="unknown delivery steps"):
        validate_strategy(
            {
                "branches": {"main": "main", "develop": "dev"},
                "steps": ["preflight", "deploy"],
            }
        )


def test_validate_rejects_config_for_disabled_step() -> None:
    with pytest.raises(HNFlowError, match="not enabled"):
        validate_strategy(
            {
                "branches": {"main": "main", "develop": "dev"},
                "steps": ["preflight", "commit"],
                "stepsConfig": {"push": {"provider": "github"}},
            }
        )


def test_validate_rejects_template_with_extra_placeholder() -> None:
    with pytest.raises(HNFlowError, match="unknown placeholders"):
        validate_strategy(
            {
                "branches": {
                    "main": "main",
                    "develop": "dev",
                    "feature": "feat/{module}/{task}-{slug}-{extra}",
                }
            }
        )


def test_validate_rejects_boolean_integer_fields() -> None:
    with pytest.raises(HNFlowError, match="activeBranches"):
        validate_strategy(
            {
                "branches": {"main": "main", "develop": "dev"},
                "concurrency": {"activeBranches": True},
            }
        )


def test_plan_names_branch_and_modules_without_writes(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    (root / "src" / "api.py").write_text("x = 2\n", encoding="utf-8")
    before = _snapshot(root)
    result = plan(root, "T0001")
    assert result["ok"] is True
    assert result["branch"] == "feat/api/T0001-add-api-route"
    assert result["strategyPath"] == str((root / ".hnflow" / "git.json").resolve())
    assert result["base"] == "dev"
    assert result["modules"] == ["api"]
    assert result["dirtyPaths"] == ["src/api.py"]
    assert result["steps"][:3] == ["preflight", "branch", "commit"]
    assert _snapshot(root) == before


def test_validate_rejects_format_spec() -> None:
    with pytest.raises(HNFlowError, match="only allows bare"):
        validate_strategy(
            {
                "branches": {
                    "main": "main",
                    "develop": "dev",
                    "feature": "feat/{module:>10}/{task}-{slug}",
                }
            }
        )


def test_plan_reports_invalid_branch_name(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    (root / ".hnflow" / "git.json").write_text(
        json.dumps(
            {
                "version": 1,
                "provider": "git",
                "branches": {
                    "main": "main",
                    "develop": "dev",
                    "feature": "feat/{module}/{task}-{slug} bad",
                },
            }
        ),
        encoding="utf-8",
    )
    result = plan(root, "T0001")
    assert result["ok"] is False
    assert any("invalid branch name" in blocker for blocker in result["blockers"])


def test_find_project_root_does_not_require_capability_groups(tmp_path: Path) -> None:
    root = tmp_path / "project"
    root.mkdir()
    (root / ".hnflow").mkdir()
    (root / ".hnflow" / "git.json").write_text("{}", encoding="utf-8")
    assert find_project_root(root) == root
    assert find_project_root(root / ".hnflow") == root


def test_plan_reports_tracked_and_untracked_changes(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    (root / "src" / "other.py").write_text("y = 1\n", encoding="utf-8")
    _commit(root)
    (root / "src" / "api.py").write_text("x = 3\n", encoding="utf-8")
    (root / "src" / "other.py").write_text("y = 2\n", encoding="utf-8")
    (root / "src" / "new.py").write_text("z = 1\n", encoding="utf-8")
    result = plan(root, "T0001")
    assert result["dirtyPaths"] == ["src/api.py", "src/new.py", "src/other.py"]
    assert "api" in result["modules"]


def test_plan_reports_rename_new_path(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _git(root, "mv", "src/api.py", "src/api2.py")
    result = plan(root, "T0001")
    assert result["dirtyPaths"] == ["src/api2.py"]


def test_find_project_root_rejects_missing_explicit_root(tmp_path: Path) -> None:
    with pytest.raises(HNFlowError, match="project root not found"):
        find_project_root(tmp_path / "does-not-exist")


def test_cli_rejects_missing_explicit_root(tmp_path: Path) -> None:
    code = "import sys; from hnflow_stack.cli import main; raise SystemExit(main(sys.argv[1:]))"
    missing = tmp_path / "does-not-exist"
    result = subprocess.run(
        [sys.executable, "-c", code, "delivery", "validate", "--root", str(missing)],
        cwd=tmp_path,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 1
    assert "project root not found" in result.stderr


def test_plan_reads_non_ascii_paths(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    target = root / "src" / "中文 文件.py"
    target.write_text("x = 3\n", encoding="utf-8")
    result = plan(root, "T0001")
    assert "src/中文 文件.py" in result["dirtyPaths"]
    assert "api" in result["modules"]


def test_plan_sees_staged_files_without_head(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _git(root, "add", "src/api.py")
    result = plan(root, "T0001")
    assert "src/api.py" in result["dirtyPaths"]
    assert "api" in result["modules"]


def test_missing_strategy_is_a_readable_error(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    root.mkdir()
    with pytest.raises(HNFlowError, match="missing git strategy"):
        load_strategy(root)


def test_affected_modules_follow_depends_on() -> None:
    strategy = validate_strategy(
        {
            "branches": {"main": "main", "develop": "dev"},
            "modules": {
                "api": {"paths": ["services/api/**"]},
                "web": {"paths": ["apps/web/**"], "dependsOn": ["api"]},
            },
        }
    )
    assert affected_modules(strategy, ["apps/web/page.ts"]) == ["api", "web"]


def test_affected_modules_follow_transitive_depends_on() -> None:
    strategy = validate_strategy(
        {
            "branches": {"main": "main", "develop": "dev"},
            "modules": {
                "db": {"paths": ["db/**"]},
                "api": {"paths": ["services/api/**"], "dependsOn": ["db"]},
                "web": {"paths": ["apps/web/**"], "dependsOn": ["api"]},
            },
        }
    )
    assert affected_modules(strategy, ["apps/web/page.ts"]) == ["api", "db", "web"]


def test_unknown_dependency_is_rejected() -> None:
    with pytest.raises(HNFlowError, match="unknown modules"):
        validate_strategy(
            {
                "branches": {"main": "main", "develop": "dev"},
                "modules": {"api": {"paths": ["api/**"], "dependsOn": ["db"]}},
            }
        )


def test_branch_creates_and_switches_idempotently(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    created = branch(root, "T0001")
    assert created == {
        "ok": True,
        "branch": "feat/api/T0001-add-api-route",
        "created": True,
        "switched": True,
    }
    again = branch(root, "T0001")
    assert again["created"] is False
    assert again["switched"] is False


def test_status_reports_branch_and_ahead_behind(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _git(root, "switch", "-c", "feat/api/T0001-add-api-route")
    (root / "src" / "api.py").write_text("x = 9\n", encoding="utf-8")
    _commit(root, "change")
    result = status(root, "T0001")
    assert result["branch"] == "feat/api/T0001-add-api-route"
    assert result["ahead"] == 1
    assert result["behind"] == 0
    assert result["dirtyPaths"] == []
    assert result["pr"] is None


def test_branch_recovers_existing_task_branch(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    first = branch(root, "T0001")
    _git(root, "switch", "dev")
    task = next((root / ".tasks").glob("T0001-*.md"))
    task.write_text(
        "---\nid: T0001\ntitle: Add API route\nstatus: doing\n---\n\nbody\n",
        encoding="utf-8",
    )
    (root / "docs").mkdir(exist_ok=True)
    (root / "docs" / "note.md").write_text("x\n", encoding="utf-8")
    recovered = branch(root, "T0001")
    assert recovered["branch"] == first["branch"]
    assert recovered["created"] is False
    assert recovered["switched"] is True


def test_plan_json_is_parseable(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = _repo(tmp_path)
    _commit(root)
    code = main(["delivery", "plan", "--task", "T0001", "--root", str(root), "--json"])
    assert code == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["task"]["id"] == "T0001"
    assert payload["branch"].startswith("feat/api/T0001-")


def test_branch_and_status_json_are_parseable(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch_code = main(
        ["delivery", "branch", "--task", "T0001", "--root", str(root), "--json"]
    )
    branch_payload = json.loads(capsys.readouterr().out)
    assert branch_code == 0
    assert branch_payload["branch"].startswith("feat/api/T0001-")
    status_code = main(
        ["delivery", "status", "--task", "T0001", "--root", str(root), "--json"]
    )
    status_payload = json.loads(capsys.readouterr().out)
    assert status_code == 0
    assert status_payload["branch"] == branch_payload["branch"]


def test_commit_requires_staged_changes(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    with pytest.raises(HNFlowError, match="nothing staged"):
        commit(root, message="T0001: noop")


def _is_sandbox_git_failure(exc: Exception) -> bool:
    text = str(exc)
    return "couldn't create signal pipe" in text and "Win32 error 5" in text


def test_push_reaches_local_bare_remote(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    remote = tmp_path / "remote.git"
    try:
        subprocess.run(["git", "init", "--bare", str(remote)], check=True, capture_output=True)
    except subprocess.CalledProcessError as exc:
        message = exc.stderr.decode("utf-8", errors="replace") if exc.stderr else str(exc)
        if "Permission denied" in message:
            pytest.skip(f"bare init unavailable in this environment: {message}")
        raise
    _git(root, "remote", "set-url", "origin", str(remote))
    try:
        made = branch(root, "T0001")
        delivery_module.push(root, "T0001")
    except HNFlowError as exc:
        if _is_sandbox_git_failure(exc):
            pytest.skip(f"local push unavailable in this environment: {exc}")
        raise
    remote_tip = subprocess.run(
        ["git", "--git-dir", str(remote), "rev-parse", "--verify", f"refs/heads/{made['branch']}"],
        text=True,
        encoding="utf-8",
        capture_output=True,
    )
    local_tip = subprocess.run(
        ["git", "rev-parse", "HEAD"],
        cwd=root,
        text=True,
        encoding="utf-8",
        capture_output=True,
    )
    assert remote_tip.returncode == 0
    assert remote_tip.stdout.strip() == local_tip.stdout.strip()


def test_push_uses_current_task_branch(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    made = branch(root, "T0001")
    calls: list[tuple[str, ...]] = []

    def fake_run(root: Path, *args: str) -> str:
        calls.append(args)
        return ""

    monkeypatch.setattr(delivery_module, "_run", fake_run)
    pushed = delivery_module.push(root, "T0001")
    assert pushed["branch"] == made["branch"]
    assert calls == [
        (
            "push",
            "-u",
            "origin",
            f"refs/heads/{made['branch']}:refs/heads/{made['branch']}",
        )
    ]


def test_pr_creates_or_updates(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    made = branch(root, "T0001")

    def fake_gh(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
        if args[:2] == ("pr", "view"):
            return subprocess.CompletedProcess(args, 1, "", "no pull requests found")
        if args[:2] == ("pr", "create"):
            assert "--base" in args and "dev" in args
            assert made["branch"] in args
            return subprocess.CompletedProcess(args, 0, "https://example.invalid/pr/1\n", "")
        raise AssertionError(args)

    monkeypatch.setattr(delivery_module, "_gh", fake_gh)
    result = delivery_module.pr(root, "T0001")
    assert result == {"ok": True, "url": "https://example.invalid/pr/1", "created": True}


def test_ci_reports_passed_checks(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")

    def fake_gh(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
        if args[:2] == ("pr", "view"):
            return subprocess.CompletedProcess(args, 0, '{"number": 7}', "")
        if args[:2] == ("pr", "checks"):
            assert "--required" in args
            return subprocess.CompletedProcess(
                args,
                0,
                '[{"name": "test", "state": "SUCCESS", "bucket": "pass"}]',
                "",
            )
        raise AssertionError(args)

    monkeypatch.setattr(delivery_module, "_gh", fake_gh)
    result = delivery_module.ci(root, "T0001")
    assert result["ok"] is True
    assert result["reason"] == "passed"
    assert result["number"] == 7


def test_ci_no_required_checks(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")

    def fake_gh(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
        if args[:2] == ("pr", "view"):
            return subprocess.CompletedProcess(args, 0, '{"number": 7}', "")
        if args[:2] == ("pr", "checks"):
            return subprocess.CompletedProcess(args, 1, "", "no checks reported on the branch")
        raise AssertionError(args)

    monkeypatch.setattr(delivery_module, "_gh", fake_gh)
    result = delivery_module.ci(root, "T0001", timeout="0s")
    assert result["ok"] is False
    assert result["reason"] == "no-required-checks"


def test_ci_reports_failed_checks(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")

    def fake_gh(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
        if args[:2] == ("pr", "view"):
            return subprocess.CompletedProcess(args, 0, '{"number": 7}', "")
        if args[:2] == ("pr", "checks"):
            return subprocess.CompletedProcess(
                args,
                0,
                '[{"name": "test", "state": "FAILURE", "bucket": "fail"}]',
                "",
            )
        raise AssertionError(args)

    monkeypatch.setattr(delivery_module, "_gh", fake_gh)
    result = delivery_module.ci(root, "T0001")
    assert result["ok"] is False
    assert result["reason"] == "failed"


def test_ci_json_is_parseable(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")

    def fake_gh(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
        if args[:2] == ("pr", "view"):
            return subprocess.CompletedProcess(args, 0, '{"number": 7}', "")
        if args[:2] == ("pr", "checks"):
            assert "--required" in args
            return subprocess.CompletedProcess(
                args,
                0,
                '[{"name": "test", "state": "SUCCESS", "bucket": "pass"}]',
                "",
            )
        raise AssertionError(args)

    monkeypatch.setattr(delivery_module, "_gh", fake_gh)
    code = main(["delivery", "ci", "--task", "T0001", "--root", str(root), "--json"])
    payload = json.loads(capsys.readouterr().out)
    assert code == 0
    assert payload["reason"] == "passed"

def test_review_record_and_gate(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    payload = {
        "verdict": "concern",
        "findings": [{"severity": "low", "path": "src/a.py", "line": 1, "message": "note"}],
        "evidence": ["tests passed"],
    }
    recorded = delivery_module.record_review(root, "T0001", payload)
    assert recorded["review"]["head"] == delivery_module._head(root)
    assert (root / ".hnflow" / "reviews" / f"T0001-{recorded['review']['head']}.json").is_file()

    monkeypatch.setattr(
        delivery_module,
        "_human_review",
        lambda root, branch: {"available": True, "approved": False, "decision": "REVIEW_REQUIRED"},
    )
    blocked = delivery_module.check_review(root, "T0001")
    assert blocked["blockers"] == ["concern-needs-human"]
    assert blocked["ok"] is False

    monkeypatch.setattr(
        delivery_module,
        "_human_review",
        lambda root, branch: {"available": True, "approved": True, "decision": "APPROVED"},
    )
    passed = delivery_module.check_review(root, "T0001", require_human=True)
    assert passed["ok"] is True
    assert passed["review"]["verdict"] == "concern"


def test_review_rejects_invalid_payload(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    with pytest.raises(HNFlowError, match="verdict"):
        delivery_module.record_review(root, "T0001", {"verdict": "ok"})
    with pytest.raises(HNFlowError, match="severity"):
        delivery_module.record_review(
            root,
            "T0001",
            {"verdict": "pass", "findings": [{"severity": "blocker", "message": "x"}]},
        )


def test_review_gate_blocks_fail_and_missing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    monkeypatch.setattr(
        delivery_module,
        "_human_review",
        lambda root, branch: {"available": False, "approved": False, "decision": None},
    )
    assert delivery_module.check_review(root, "T0001")["blockers"] == ["missing-review"]
    delivery_module.record_review(
        root,
        "T0001",
        {
            "verdict": "fail",
            "findings": [{"severity": "high", "message": "broken"}],
            "evidence": [],
        },
    )
    assert delivery_module.check_review(root, "T0001")["blockers"] == ["review-failed"]


def test_review_stale_after_head_change(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    monkeypatch.setattr(
        delivery_module,
        "_human_review",
        lambda root, branch: {"available": False, "approved": False, "decision": None},
    )
    delivery_module.record_review(root, "T0001", {"verdict": "pass", "evidence": ["ok"]})
    _git(root, "commit", "--allow-empty", "-m", "advance")
    assert delivery_module.check_review(root, "T0001")["blockers"] == ["stale-review"]


def test_review_rejects_dirty_worktree_and_duplicate(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    (root / "src" / "api.py").write_text("x = 2\n", encoding="utf-8")
    with pytest.raises(HNFlowError, match="dirty"):
        delivery_module.record_review(root, "T0001", {"verdict": "pass"})
    _commit(root)
    delivery_module.record_review(root, "T0001", {"verdict": "pass"})
    with pytest.raises(HNFlowError, match="already recorded"):
        delivery_module.record_review(root, "T0001", {"verdict": "pass"})


def test_review_invalid_record_is_not_missing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    monkeypatch.setattr(
        delivery_module,
        "_human_review",
        lambda root, branch: {"available": False, "approved": False, "decision": None},
    )
    head = delivery_module._head(root)
    target = root / ".hnflow" / "reviews" / f"T0001-{head}.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("{broken", encoding="utf-8")
    assert delivery_module.check_review(root, "T0001")["blockers"] == ["invalid-review"]


def test_review_blocks_on_non_task_branch(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    delivery_module.record_review(root, "T0001", {"verdict": "pass"})
    _git(root, "switch", "dev")
    monkeypatch.setattr(
        delivery_module,
        "_human_review",
        lambda root, branch: {"available": False, "approved": False, "decision": None},
    )
    assert "not-on-task-branch" in delivery_module.check_review(root, "T0001")["blockers"]


def test_review_requires_human_when_requested(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    delivery_module.record_review(root, "T0001", {"verdict": "pass"})
    monkeypatch.setattr(
        delivery_module,
        "_human_review",
        lambda root, branch: {"available": True, "approved": False, "decision": "REVIEW_REQUIRED"},
    )
    assert delivery_module.check_review(root, "T0001")["ok"] is True
    assert delivery_module.check_review(root, "T0001", require_human=True)["blockers"] == [
        "human-review-required"
    ]


def test_review_uses_actual_branch_for_human_gate(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    delivery_module.record_review(root, "T0001", {"verdict": "concern", "findings": [{"severity": "low", "message": "x"}]})
    seen: list[str] = []

    def fake_human(root: Path, branch_name: str) -> dict[str, object]:
        seen.append(branch_name)
        return {"available": True, "approved": True, "decision": "APPROVED"}

    monkeypatch.setattr(delivery_module, "_human_review", fake_human)
    assert delivery_module.check_review(root, "T0001")["ok"] is True
    assert seen == ["feat/api/T0001-add-api-route"]
def test_branch_caps_active_feature_branches(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    strategy = load_strategy(root)
    strategy["concurrency"]["activeBranches"] = 1
    (root / ".hnflow" / "git.json").write_text(json.dumps(strategy), encoding="utf-8")
    (root / ".tasks" / "T0002-second.md").write_text(
        "---\nid: T0002\ntitle: Second task\nstatus: doing\nmodule: api\n---\n\nbody\n",
        encoding="utf-8",
    )
    _commit(root)
    branch(root, "T0001")
    with pytest.raises(HNFlowError, match="active branch limit"):
        branch(root, "T0002")


def test_queue_acquire_release_and_busy(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    lease = delivery_module.queue_acquire(root, "T0001")
    assert lease["lease"]["task"] == "T0001"
    assert delivery_module.queue_status(root)["held"] is True
    with pytest.raises(HNFlowError, match="queue-busy"):
        delivery_module.queue_acquire(root, "T0001")
    delivery_module.queue_release(root, "T0001")
    assert delivery_module.queue_status(root)["held"] is False
    delivery_module.queue_acquire(root, "T0001")
    delivery_module.queue_release(root, "T0001")


def test_queue_stale_lease_is_reclaimed(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    stale = {
        "task": "T0000",
        "branch": "feat/api/T0000-old",
        "owner": "old:1",
        "acquiredAt": (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat(),
        "expiresAt": (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat(),
    }
    (root / ".hnflow" / "delivery-queue.json").write_text(
        json.dumps(stale), encoding="utf-8"
    )
    assert delivery_module.queue_status(root)["expired"] is True
    lease = delivery_module.queue_acquire(root, "T0001")
    assert lease["lease"]["task"] == "T0001"


def test_queue_check_requires_owner_and_review(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    delivery_module.queue_acquire(root, "T0001")
    blocked = delivery_module.queue_check(root, "T0001")
    assert "missing-review" in blocked["blockers"]
    delivery_module.record_review(root, "T0001", {"verdict": "pass", "findings": [], "evidence": ["ok"]})
    passed = delivery_module.queue_check(root, "T0001")
    assert passed["ok"] is True, passed["blockers"]
    with pytest.raises(HNFlowError, match="queue-not-owner"):
        delivery_module.queue_release(root, "T0002")
    delivery_module.queue_release(root, "T0001")


def test_queue_check_without_lease_is_empty(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    result = delivery_module.queue_check(root, "T0001")
    assert result["ok"] is False
    assert "queue-empty" in result["blockers"]


def test_queue_cli_acquire_and_status(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    code = main(["delivery", "queue", "acquire", "--task", "T0001", "--root", str(root), "--json"])
    assert code == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["lease"]["task"] == "T0001"
    code = main(["delivery", "queue", "status", "--root", str(root), "--json"])
    assert code == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["held"] is True
    assert payload["lease"]["task"] == "T0001"


def test_queue_check_rejects_expired_lease(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    delivery_module.queue_acquire(root, "T0001")
    lock = root / ".hnflow" / "delivery-queue.json"
    lease = json.loads(lock.read_text(encoding="utf-8"))
    lease["expiresAt"] = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    lock.write_text(json.dumps(lease), encoding="utf-8")
    result = delivery_module.queue_check(root, "T0001")
    assert result["ok"] is False
    assert "queue-expired" in result["blockers"]


def test_queue_status_handles_naive_and_missing_expiry(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    lock = root / ".hnflow" / "delivery-queue.json"
    lock.write_text(
        json.dumps({"task": "T0001", "expiresAt": "2020-01-01T00:00:00"}),
        encoding="utf-8",
    )
    status = delivery_module.queue_status(root)
    assert status["expired"] is True
    lock.write_text(json.dumps({"task": "T0001"}), encoding="utf-8")
    status = delivery_module.queue_status(root)
    assert status["expired"] is True


def test_queue_acquire_is_mutex_under_threads(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    barrier = threading.Barrier(2)
    outcomes: list[str] = []

    def worker() -> None:
        barrier.wait()
        try:
            delivery_module.queue_acquire(root, "T0001")
            outcomes.append("ok")
        except HNFlowError as exc:
            outcomes.append(str(exc))

    threads = [threading.Thread(target=worker) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert outcomes.count("ok") == 1
    assert any("queue-busy" in outcome for outcome in outcomes)
    delivery_module.queue_release(root, "T0001")


def test_queue_cli_check_and_release_exit_codes(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    code = main(["delivery", "queue", "check", "--task", "T0001", "--root", str(root)])
    assert code == 1
    assert main(["delivery", "queue", "acquire", "--task", "T0001", "--root", str(root)]) == 0
    assert main(["delivery", "queue", "release", "--task", "T0002", "--root", str(root)]) == 1
    assert main(["delivery", "queue", "release", "--task", "T0001", "--root", str(root)]) == 0


def test_queue_lock_file_does_not_block_acquire(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    lock = root / ".hnflow" / "delivery-queue.lock"
    lock.write_bytes(b"0")
    lease = delivery_module.queue_acquire(root, "T0001")
    assert lease["lease"]["task"] == "T0001"
    delivery_module.queue_release(root, "T0001")


def test_queue_check_reports_branch_behind_base(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    branch(root, "T0001")
    delivery_module.queue_acquire(root, "T0001")
    _git(root, "switch", "dev")
    (root / "src" / "dev.py").write_text("y = 2\n", encoding="utf-8")
    _git(root, "add", ".")
    _git(root, "commit", "-m", "dev moves")
    _git(root, "switch", "feat/api/T0001-add-api-route")
    result = delivery_module.queue_check(root, "T0001")
    assert result["ok"] is False
    assert any(item.startswith("branch-behind-dev:") for item in result["blockers"])


def test_queue_release_reports_invalid_lease(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    lock = root / ".hnflow" / "delivery-queue.json"
    lock.write_text("{not-json", encoding="utf-8")
    with pytest.raises(HNFlowError, match="queue-invalid"):
        delivery_module.queue_release(root, "T0001")


def test_worktree_create_list_reuse_and_remove(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    created = delivery_module.worktree_create(root, "T0001")
    assert created["created"] is True
    assert Path(created["path"]).is_dir()
    assert created["branch"] == "feat/api/T0001-add-api-route"
    listed = delivery_module.worktree_list(root)
    assert any(
        Path(item["path"]).resolve() == Path(created["path"]).resolve()
        for item in listed
    )
    reused = delivery_module.worktree_create(root, "T0001")
    assert reused["created"] is False
    assert reused["path"] == created["path"]
    delivery_module.worktree_remove(root, "T0001")
    assert not Path(created["path"]).exists()


def test_worktree_remove_refuses_dirty_tree(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    created = delivery_module.worktree_create(root, "T0001")
    dirty = Path(created["path"]) / "dirty.txt"
    dirty.write_text("dirty\n", encoding="utf-8")
    with pytest.raises(HNFlowError):
        delivery_module.worktree_remove(root, "T0001")


def test_worktree_create_rebuilds_a_missing_directory(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    created = delivery_module.worktree_create(root, "T0001")
    shutil.rmtree(created["path"])
    again = delivery_module.worktree_create(root, "T0001")
    assert again["created"] is True
    assert Path(again["path"]).is_dir()
    delivery_module.worktree_remove(root, "T0001")


def test_worktree_create_respects_active_branch_limit(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    (root / ".tasks" / "T0002-other.md").write_text(
        "---\nid: T0002\ntitle: Other\nstatus: doing\nmodule: api\n---\n",
        encoding="utf-8",
    )
    delivery_module.worktree_create(root, "T0001")
    with pytest.raises(HNFlowError, match="active branch limit"):
        delivery_module.worktree_create(root, "T0002")


def test_worktree_create_ignores_missing_remote(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _git(root, "remote", "remove", "origin")
    created = delivery_module.worktree_create(root, "T0001")
    assert created["created"] is True


def _python(code: str) -> str:
    return f'"{sys.executable}" -c "{code}"'


def _write_strategy(root: Path, modules: dict[str, dict[str, object]]) -> None:
    strategy = json.loads((root / ".hnflow" / "git.json").read_text(encoding="utf-8"))
    strategy["modules"] = modules
    (root / ".hnflow" / "git.json").write_text(
        json.dumps(strategy, indent=2), encoding="utf-8"
    )


def test_impacted_modules_includes_dependents() -> None:
    strategy = {
        "modules": {
            "api": {"paths": ["src/api*"], "tests": [], "dependsOn": []},
            "web": {"paths": ["src/web*"], "tests": [], "dependsOn": ["api"]},
            "docs": {"paths": ["docs/*"], "tests": [], "dependsOn": []},
        }
    }
    assert delivery_module.impacted_modules(strategy, ["src/api.py"]) == ["api", "web"]


def test_run_module_tests_runs_dependents(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _write_strategy(
        root,
        {
            "api": {"paths": ["src/api*"], "tests": [_python("print('api')")], "dependsOn": []},
            "web": {"paths": ["src/web*"], "tests": [_python("print('web')")], "dependsOn": ["api"]},
        },
    )
    (root / "src" / "api.py").write_text("x = 2\n", encoding="utf-8")
    result = delivery_module.run_module_tests(root, "T0001")
    assert result["ok"] is True
    assert result["modules"] == ["api", "web"]
    assert [entry["module"] for entry in result["results"]] == ["api", "web"]


def test_run_module_tests_stops_on_failure(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _write_strategy(
        root,
        {
            "api": {
                "paths": ["src/api*"],
                "tests": [_python("import sys; sys.exit(3)")],
                "dependsOn": [],
            },
            "web": {"paths": ["src/web*"], "tests": [_python("print('web')")], "dependsOn": ["api"]},
        },
    )
    (root / "src" / "web.py").write_text("y = 1\n", encoding="utf-8")
    (root / "src" / "api.py").write_text("x = 2\n", encoding="utf-8")
    result = delivery_module.run_module_tests(root, "T0001")
    assert result["ok"] is False
    assert len(result["results"]) == 1
    assert result["results"][0]["code"] == 3


def test_run_module_tests_timeout(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _write_strategy(
        root,
        {
            "api": {
                "paths": ["src/api*"],
                "tests": [
                    _python(
                        "import time; time.sleep(5); open('marker.txt','w').write('done')"
                    )
                ],
                "dependsOn": [],
            }
        },
    )
    (root / "src" / "api.py").write_text("x = 2\n", encoding="utf-8")
    started = time.monotonic()
    result = delivery_module.run_module_tests(root, "T0001", timeout=1)
    elapsed = time.monotonic() - started
    assert result["ok"] is False
    assert result["results"][0]["code"] == 124
    assert "timed out" in result["results"][0]["output"]
    assert elapsed < 4
    assert not (root / "marker.txt").exists()


def test_run_module_tests_timeout_survives_detached_child(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _write_strategy(
        root,
        {
            "api": {
                "paths": ["src/api*"],
                "tests": [
                    _python(
                        "import subprocess,sys,time;"
                        "flags=0x00000200 if sys.platform=='win32' else 0;"
                        "kwargs={'creationflags':flags} if sys.platform=='win32' else {'start_new_session':True};"
                        "subprocess.Popen([sys.executable,'-c','import time; time.sleep(5)'],**kwargs);"
                        "time.sleep(30)"
                    )
                ],
                "dependsOn": [],
            }
        },
    )
    (root / "src" / "api.py").write_text("x = 2\n", encoding="utf-8")
    started = time.monotonic()
    result = delivery_module.run_module_tests(root, "T0001", timeout=1)
    elapsed = time.monotonic() - started
    assert result["ok"] is False
    assert result["results"][0]["code"] == 124
    assert elapsed < 5


def test_run_module_tests_without_modules(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _write_strategy(root, {})
    result = delivery_module.run_module_tests(root, "T0001")
    assert result == {"ok": True, "task": "T0001", "modules": [], "results": []}


def test_run_module_tests_substitutes_python_placeholder(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _write_strategy(
        root,
        {
            "api": {
                "paths": ["src/api*"],
                "tests": ["{python} -c \"print('ok')\""],
                "dependsOn": [],
            }
        },
    )
    (root / "src" / "api.py").write_text("x = 2\n", encoding="utf-8")
    result = delivery_module.run_module_tests(root, "T0001")
    assert result["ok"] is True
    assert result["results"][0]["code"] == 0


def test_impacted_modules_includes_transitive_dependents() -> None:
    strategy = {
        "modules": {
            "db": {"paths": ["db/*"], "tests": [], "dependsOn": []},
            "api": {"paths": ["src/api*"], "tests": [], "dependsOn": ["db"]},
            "web": {"paths": ["src/web*"], "tests": [], "dependsOn": ["api"]},
        }
    }
    assert delivery_module.impacted_modules(strategy, ["db/schema.sql"]) == [
        "api",
        "db",
        "web",
    ]


def test_project_python_prefers_venv(tmp_path: Path) -> None:
    root = tmp_path
    fake = root / ".venv" / "Scripts" / "python.exe"
    fake.parent.mkdir(parents=True)
    fake.write_text("", encoding="utf-8")
    assert delivery_module._project_python(root) == str(fake)


def test_run_module_tests_stops_after_first_command(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _write_strategy(
        root,
        {
            "api": {
                "paths": ["src/api*"],
                "tests": [
                    _python("import sys; sys.exit(4)"),
                    _python("print('should not run')"),
                ],
                "dependsOn": [],
            }
        },
    )
    (root / "src" / "api.py").write_text("x = 2\n", encoding="utf-8")
    result = delivery_module.run_module_tests(root, "T0001")
    assert result["ok"] is False
    assert len(result["results"]) == 1
    assert result["results"][0]["code"] == 4


def test_cli_delivery_test_reports_failure(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _write_strategy(
        root,
        {
            "api": {
                "paths": ["src/api*"],
                "tests": [_python("import sys; sys.exit(2)")],
                "dependsOn": [],
            }
        },
    )
    (root / "src" / "api.py").write_text("x = 2\n", encoding="utf-8")
    code = main(["delivery", "test", "--task", "T0001", "--root", str(root), "--json"])
    assert code == 1
    payload = json.loads(capsys.readouterr().out)
    assert payload["ok"] is False
    assert payload["results"][0]["code"] == 2


def test_discover_reads_repository_facts_without_writing(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    (root / ".github" / "workflows").mkdir(parents=True)
    (root / ".github" / "workflows" / "ci.yml").write_text("on: push\n", encoding="utf-8")
    _commit(root)
    before = (root / ".hnflow" / "git.json").read_text(encoding="utf-8")
    result = discover(root)
    after = (root / ".hnflow" / "git.json").read_text(encoding="utf-8")
    assert before == after
    assert result["strategy"]["provider"] == "github"
    assert result["strategy"]["branches"]["develop"] == "dev"
    assert "dev branch is missing" not in " ".join(result["notes"])
    assert "src" in result["strategy"]["modules"]


def test_doctor_reports_missing_branch_and_ci(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    result = doctor(root)
    codes = {item["code"] for item in result["findings"]}
    assert result["ok"] is False
    assert "missing-main-branch" in codes
    assert "missing-ci-config" in codes


def test_doctor_accepts_configured_branch_and_ci(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _git(root, "branch", "main")
    (root / ".github" / "workflows").mkdir(parents=True)
    (root / ".github" / "workflows" / "ci.yml").write_text("on: push\n", encoding="utf-8")
    _commit(root)
    result = doctor(root)
    assert result["ok"] is True
    assert result["findings"] == []


def test_plan_check_is_a_dry_run(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _repo(tmp_path)
    _git(root, "remote", "remove", "origin")
    _commit(root)
    code = main(
        ["delivery", "plan", "--task", "T0001", "--root", str(root), "--check", "--json"]
    )
    payload = json.loads(capsys.readouterr().out)
    assert code == 1
    assert payload["ok"] is False
    assert payload["blockers"]
    assert set(payload) == {"ok", "blockers"}


def test_discover_maps_remote_host_to_provider(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _git(root, "remote", "set-url", "origin", "https://github.com/example/repo.git")
    _commit(root)
    result = discover(root)
    assert result["strategy"]["provider"] == "github"
    assert any("not merged with the existing strategy" in note for note in result["notes"])


def test_doctor_treats_empty_ci_directory_as_missing(tmp_path: Path) -> None:
    root = _repo(tmp_path)
    _commit(root)
    _git(root, "branch", "main")
    (root / ".github" / "workflows").mkdir(parents=True)
    result = doctor(root)
    assert "missing-ci-config" in {item["code"] for item in result["findings"]}








