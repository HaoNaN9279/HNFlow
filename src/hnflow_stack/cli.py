"""Command line interface for HNFlow."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from hnflow_stack import __version__
from hnflow_stack.archive import archive as archive_task
from hnflow_stack.brief import build as build_brief, render as render_brief
from hnflow_stack.commit import commit as commit_changes
from hnflow_stack.delivery import (
    branch as delivery_branch,
    check_review as delivery_check_review,
    ci as delivery_ci,
    commit as delivery_commit,
    discover as delivery_discover,
    doctor as delivery_doctor,
    find_project_root,
    load_strategy,
    plan as delivery_plan,
    run_module_tests as delivery_run_tests,
    pr as delivery_pr,
    push as delivery_push,
    queue_acquire as delivery_queue_acquire,
    queue_check as delivery_queue_check,
    queue_release as delivery_queue_release,
    queue_status as delivery_queue_status,
    record_review as delivery_record_review,
    status as delivery_status,
    worktree_create as delivery_worktree_create,
    worktree_list as delivery_worktree_list,
    worktree_remove as delivery_worktree_remove,
)
from hnflow_stack.bindings import (
    DEFAULT_AGENT,
    bind_layer,
    catalog_document,
    migrate_legacy,
    models_summary,
    set_default_layer,
    unbind_layer,
)
from hnflow_stack.errors import HNFlowError
from hnflow_stack.guard import as_json as guard_json, check_all, check_staged, render as render_guard
from hnflow_stack.groups import groups_document
from hnflow_stack.hooks import doctor as hooks_doctor, install as hooks_install, status as hooks_status
from hnflow_stack.loader import discover_groups, discover_tools, load_group
from hnflow_stack.model import (
    GroupMeta,
    GroupRef,
    ProjectStack,
    ResolvedGroup,
    ResolvedPlan,
    ResolvedRule,
)
from hnflow_stack.plugin import discover_plugins, status as plugin_status
from hnflow_stack.project import (
    activate,
    deactivate,
    init_stack,
    lock_path,
    missing_tools,
    parse_ref,
    read_stack,
    stack_path,
    tools_for_groups,
    write_lock,
    write_stack,
)
from hnflow_stack.projects import (
    projects_document,
    record_project,
    registry_path,
    render_projects,
)
from hnflow_stack.preview import (
    DEFAULT_RULES_BYTES,
    DEFAULT_TEXT_BYTES,
    SessionView,
    build_session,
    dumps,
)
from hnflow_stack.repo import (
    default_core,
    find_repo,
    global_config_path,
    read_global_config,
    write_global_config,
)
from hnflow_stack.resolve import (
    MODE_PROJECT,
    MODE_CAPABILITIES,
    build_plan,
    resolve_project,
)
from hnflow_stack.rules import relative_to, rule_applies
from hnflow_stack.tmpdir import clean as tmp_clean, human_clean as tmp_human_clean, human_scan as tmp_human_scan, scan as tmp_scan
from hnflow_stack.tools import exec_in_tool, run_tool
from hnflow_stack.task_new import create as create_task


def build_parser() -> argparse.ArgumentParser:
    """Build the CLI argument parser."""
    parser = argparse.ArgumentParser(
        prog="hnflow-stack",
        description="Capability groups and tools for AI agent tools",
    )
    parser.add_argument("--version", action="version", version=__version__)
    parser.add_argument("--repo", type=Path, help="HNFlow repository root")
    parser.add_argument(
        "--project",
        type=Path,
        default=Path.cwd(),
        help="project root containing .hnflow (default: cwd)",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    list_parser = sub.add_parser("list", help="list capability groups and tools")
    sub.add_parser("status", help="show project capability groups")
    sub.add_parser("sync", help="resolve the project stack and write lock.json")
    validate_parser = sub.add_parser(
        "validate", help="strictly validate the project stack and its content"
    )
    validate_parser.add_argument(
        "--json", action="store_true", help="write the result as JSON"
    )

    resolve_parser = sub.add_parser(
        "resolve", help="resolve the project stack into an injection plan"
    )
    resolve_parser.add_argument(
        "--json", action="store_true", help="write the plan as JSON"
    )
    resolve_parser.add_argument(
        "--project",
        dest="resolve_project",
        type=Path,
        default=None,
        help="project root containing .hnflow",
    )
    resolve_parser.add_argument(
        "--repo",
        dest="resolve_repo",
        type=Path,
        default=None,
        help="HNFlow repository root",
    )
    resolve_parser.add_argument(
        "--mode",
        choices=(MODE_PROJECT, MODE_CAPABILITIES),
        default=MODE_PROJECT,
        help=(
            "project: historical behavior (no stack means no Core); "
            "HNFlow: keep Core loaded in every workspace (DSH mode)"
        ),
    )

    rules_parser = sub.add_parser("rules", help="inspect resolved rules")
    rules_sub = rules_parser.add_subparsers(dest="rules_command", required=True)
    rules_list = rules_sub.add_parser("list", help="list rules in load order")
    rules_list.add_argument("--json", action="store_true", help="write JSON")
    rules_list.add_argument(
        "--mode", choices=(MODE_PROJECT, MODE_CAPABILITIES), default=MODE_PROJECT
    )
    rules_show = rules_sub.add_parser(
        "show", help="print the rules that apply to a project path"
    )
    rules_show.add_argument("--for", dest="for_path", default=".", help="project path")
    rules_show.add_argument("--json", action="store_true", help="write JSON")
    rules_show.add_argument(
        "--mode", choices=(MODE_PROJECT, MODE_CAPABILITIES), default=MODE_PROJECT
    )

    preview_parser = sub.add_parser(
        "preview", help="list the content a session would load at one path"
    )
    preview_parser.add_argument(
        "--agent", default="", help="agent persona name (default: first primary agent)"
    )
    preview_parser.add_argument(
        "--project",
        dest="resolve_project",
        type=Path,
        default=None,
        help="project root containing .hnflow (default: cwd)",
    )
    preview_parser.add_argument(
        "--repo",
        dest="resolve_repo",
        type=Path,
        default=None,
        help="HNFlow repository root",
    )
    preview_parser.add_argument(
        "--cwd", default="", help="project-relative working directory (default: root)"
    )
    preview_parser.add_argument(
        "--mode", choices=(MODE_PROJECT, MODE_CAPABILITIES), default=MODE_PROJECT
    )
    preview_parser.add_argument(
        "--max-rules-bytes",
        dest="max_rules_bytes",
        type=int,
        default=DEFAULT_RULES_BYTES,
        help="rendered rules budget",
    )
    preview_parser.add_argument("--json", action="store_true", help="write JSON")
    preview_parser.add_argument(
        "--with-text", action="store_true", help="embed the full text of each item"
    )
    preview_parser.add_argument(
        "--text-bytes",
        dest="text_bytes",
        type=int,
        default=DEFAULT_TEXT_BYTES,
        help="per-item text cap used by --with-text",
    )

    init = sub.add_parser("init", help="create .hnflow/stack.json")
    init.add_argument("--core", default="", help="core group name (default: core)")

    info = sub.add_parser("info", help="show capability group details")
    info.add_argument("group")
    info.add_argument("--group-version", default="", help="ignored; kept for older scripts")

    groups_parser = sub.add_parser(
        "groups", help="list every capability group with its activation state"
    )
    groups_parser.add_argument("--json", action="store_true", help="write JSON")
    groups_parser.add_argument(
        "--project",
        dest="resolve_project",
        type=Path,
        default=None,
        help="project root containing .hnflow (default: cwd)",
    )

    projects_parser = sub.add_parser(
        "projects", help="list projects that activated HNFlow"
    )
    projects_parser.add_argument("--json", action="store_true", help="write JSON")

    activate_parser = sub.add_parser("activate", help="activate capability groups")
    activate_parser.add_argument("groups", nargs="+", metavar="group")

    deactivate_parser = sub.add_parser("deactivate", help="deactivate capability groups")
    deactivate_parser.add_argument("groups", nargs="+")

    tmp_parser = sub.add_parser("tmp", help="workspace scratch directory (.hnflow/tmp)")
    tmp_sub = tmp_parser.add_subparsers(dest="tmp_command", required=True)
    tmp_status = tmp_sub.add_parser("status", help="list scratch entries")
    tmp_status.add_argument("--json", action="store_true", help="write JSON")
    tmp_clean = tmp_sub.add_parser("clean", help="delete every scratch entry")
    tmp_clean.add_argument("--json", action="store_true", help="write JSON")
    tmp_clean.add_argument(
        "--yes",
        action="store_true",
        help="actually delete; without it the command only lists what would go",
    )

    tool = sub.add_parser("tool", help="tool packages")
    tool_sub = tool.add_subparsers(dest="tool_command", required=True)
    tool_sub.add_parser("list", help="list tool packages")
    run = tool_sub.add_parser("run", help="run a tool CLI")
    run.add_argument("tool")
    run.add_argument("args", nargs=argparse.REMAINDER)
    serve = tool_sub.add_parser("serve", help="start a tool MCP server")
    serve.add_argument("tool")
    serve.add_argument("args", nargs=argparse.REMAINDER)
    execute = tool_sub.add_parser("exec", help="run a command in a tool environment")
    execute.add_argument("tool")
    execute.add_argument("args", nargs=argparse.REMAINDER)

    plugin = sub.add_parser("plugin", help="agent plugin adapters")
    plugin_sub = plugin.add_subparsers(dest="plugin_command", required=True)
    plugin_sub.add_parser("list", help="list adapters")
    plugin_status_parser = plugin_sub.add_parser("status", help="adapter status")
    plugin_status_parser.add_argument("agent")

    models = sub.add_parser("models", help="platform model layers and local bindings")
    models_sub = models.add_subparsers(dest="models_command", required=True)
    catalog = models_sub.add_parser("catalog", help="print the platform layer catalog")
    catalog.add_argument("--json", action="store_true", help="write JSON")
    show = models_sub.add_parser("show", help="print layers with local bindings")
    show.add_argument("--agent", default=DEFAULT_AGENT, help="adapter name (default: dsh)")
    show.add_argument("--json", action="store_true", help="write JSON")
    bind = models_sub.add_parser("bind", help="bind one layer to a host route")
    bind.add_argument("layer")
    bind.add_argument("--agent", default=DEFAULT_AGENT, help="adapter name (default: dsh)")
    bind.add_argument("--provider", required=True)
    bind.add_argument("--model", required=True)
    bind.add_argument("--effort", default="", help="optional reasoning effort")
    unbind = models_sub.add_parser("unbind", help="remove one layer binding")
    unbind.add_argument("layer")
    unbind.add_argument("--agent", default=DEFAULT_AGENT, help="adapter name (default: dsh)")
    default = models_sub.add_parser("default", help="set or clear the default layer")
    default.add_argument("layer", help="layer id or 'none'")
    default.add_argument("--agent", default=DEFAULT_AGENT, help="adapter name (default: dsh)")
    migrate = models_sub.add_parser("migrate", help="convert legacy models.layers")
    migrate.add_argument("--agent", default=DEFAULT_AGENT, help="adapter name (default: dsh)")

    guard_parser = sub.add_parser("guard", help="check task contracts and staged changes")
    guard_parser.add_argument("--root", type=Path, default=None, help="project root")
    guard_mode = guard_parser.add_mutually_exclusive_group()
    guard_mode.add_argument("--staged", action="store_true", help="check the git index")
    guard_mode.add_argument("--all", action="store_true", help="check every workflow file")
    guard_parser.add_argument(
        "--message", default="", help="commit message text or a file containing it"
    )
    guard_parser.add_argument("--json", action="store_true", help="write JSON")

    hooks_parser = sub.add_parser("hooks", help="install or inspect project git hooks")
    hooks_sub = hooks_parser.add_subparsers(dest="hooks_command", required=True)
    hooks_install_parser = hooks_sub.add_parser("install", help="install .githooks shims")
    hooks_install_parser.add_argument(
        "--force", action="store_true", help="replace an existing core.hooksPath"
    )
    hooks_install_parser.add_argument("--json", action="store_true")
    hooks_status_parser = hooks_sub.add_parser("status", help="show hook installation")
    hooks_status_parser.add_argument("--json", action="store_true")

    doctor_parser = sub.add_parser("doctor", help="check hooks and the workflow tree")
    doctor_parser.add_argument("--root", type=Path, default=None, help="project root")
    doctor_parser.add_argument("--json", action="store_true")

    commit_parser = sub.add_parser(
        "commit", help="run the staged guard, then commit without the shell hook"
    )
    commit_parser.add_argument("-m", "--message", default="", help="commit message")
    commit_parser.add_argument("--amend", action="store_true", help="amend HEAD")
    commit_parser.add_argument(
        "--no-edit", action="store_true", help="reuse HEAD message (only with --amend)"
    )

    archive_parser = sub.add_parser("archive", help="archive a done task")
    archive_parser.add_argument("task_id")
    archive_parser.add_argument("--accepted-by", default="", help="acceptance label")
    archive_parser.add_argument("--commit", default="", help="commit hash to record")
    archive_parser.add_argument("--json", action="store_true")

    task_parser = sub.add_parser("task", help="task contract helpers")
    task_sub = task_parser.add_subparsers(dest="task_command", required=True)
    task_new_parser = task_sub.add_parser("new", help="create a task contract skeleton")
    task_new_parser.add_argument("--id", default="", help="task id (default: next T####)")
    task_new_parser.add_argument("--title", required=True)
    task_new_parser.add_argument(
        "--kind",
        required=True,
        choices=("feature", "fix", "docs", "refactor", "bookkeeping", "archive"),
    )
    task_new_parser.add_argument("--scope", action="append", default=[], help="allowed path/glob")
    task_new_parser.add_argument("--also", action="append", default=[], help="explicit exception")
    task_new_parser.add_argument("--adr", action="append", default=[])
    task_new_parser.add_argument("--depends-on", action="append", default=[])
    task_new_parser.add_argument(
        "--status", default="doing", choices=("todo", "doing", "review", "blocked")
    )
    task_new_parser.add_argument("--slug", default="")

    brief_parser = sub.add_parser("brief", help="print the read-only startup brief")
    brief_parser.add_argument("--json", action="store_true", help="machine-readable output")

    delivery_parser = sub.add_parser("delivery", help="project-level Git delivery policy")
    delivery_sub = delivery_parser.add_subparsers(dest="delivery_command", required=True)
    delivery_validate = delivery_sub.add_parser("validate", help="validate .hnflow/git.json")
    delivery_validate.add_argument("--root", type=Path, default=None)
    delivery_validate.add_argument("--json", action="store_true")
    delivery_plan = delivery_sub.add_parser("plan", help="print the delivery plan, no writes")
    delivery_plan.add_argument("--task", required=True, help="task id, e.g. T0053")
    delivery_plan.add_argument("--root", type=Path, default=None)
    delivery_plan.add_argument("--json", action="store_true")
    delivery_plan.add_argument("--check", action="store_true", help="dry-run and fail on blockers")
    delivery_discover = delivery_sub.add_parser("discover", help="print a strategy draft, no writes")
    delivery_discover.add_argument("--root", type=Path, default=None)
    delivery_discover.add_argument("--json", action="store_true")
    delivery_doctor = delivery_sub.add_parser("doctor", help="report strategy drift")
    delivery_doctor.add_argument("--root", type=Path, default=None)
    delivery_doctor.add_argument("--json", action="store_true")
    delivery_test = delivery_sub.add_parser("test", help="run tests for affected modules and dependents")
    delivery_test.add_argument("--task", required=True)
    delivery_test.add_argument("--timeout", type=int, default=600)
    delivery_test.add_argument("--root", type=Path, default=None)
    delivery_test.add_argument("--json", action="store_true")
    delivery_branch_parser = delivery_sub.add_parser("branch", help="create or switch to the task branch")
    delivery_branch_parser.add_argument("--task", required=True)
    delivery_branch_parser.add_argument("--root", type=Path, default=None)
    delivery_branch_parser.add_argument("--json", action="store_true")
    delivery_status = delivery_sub.add_parser("status", help="branch, dirty, ahead/behind and PR state")
    delivery_status.add_argument("--task", required=True)
    delivery_status.add_argument("--root", type=Path, default=None)
    delivery_status.add_argument("--json", action="store_true")
    delivery_commit = delivery_sub.add_parser("commit", help="guard and commit staged files")
    delivery_commit.add_argument("-m", "--message", required=True)
    delivery_commit.add_argument("--root", type=Path, default=None)
    delivery_commit.add_argument("--json", action="store_true")
    delivery_push = delivery_sub.add_parser("push", help="push the task branch without force")
    delivery_push.add_argument("--task", required=True)
    delivery_push.add_argument("--root", type=Path, default=None)
    delivery_push.add_argument("--json", action="store_true")
    delivery_pr = delivery_sub.add_parser("pr", help="create or update a pull request")
    delivery_pr.add_argument("--task", required=True)
    delivery_pr.add_argument("--root", type=Path, default=None)
    delivery_pr.add_argument("--title", default="")
    delivery_pr.add_argument("--body", default="")
    delivery_pr.add_argument("--json", action="store_true")
    delivery_ci = delivery_sub.add_parser("ci", help="poll required PR checks")
    delivery_ci.add_argument("--task", required=True)
    delivery_ci.add_argument("--root", type=Path, default=None)
    delivery_ci.add_argument("--timeout", default="")
    delivery_ci.add_argument("--json", action="store_true")
    delivery_review = delivery_sub.add_parser(
        "review", help="record an AI review or check the review gate"
    )
    review_sub = delivery_review.add_subparsers(dest="review_command", required=True)
    review_record = review_sub.add_parser("record", help="record an AI review verdict")
    review_record.add_argument("--task", required=True)
    review_record.add_argument("--file", type=Path, required=True)
    review_record.add_argument("--root", type=Path, default=None)
    review_record.add_argument("--json", action="store_true")
    review_check = review_sub.add_parser("check", help="check AI and human review gates")
    review_check.add_argument("--task", required=True)
    review_check.add_argument("--require-human", action="store_true")
    review_check.add_argument("--root", type=Path, default=None)
    review_check.add_argument("--json", action="store_true")
    delivery_queue = delivery_sub.add_parser(
        "queue", help="serialize merge windows with a local lease"
    )
    queue_sub = delivery_queue.add_subparsers(dest="queue_command", required=True)
    queue_acquire = queue_sub.add_parser("acquire", help="acquire the merge lease")
    queue_acquire.add_argument("--task", required=True)
    queue_acquire.add_argument("--minutes", type=int, default=30)
    queue_acquire.add_argument("--root", type=Path, default=None)
    queue_acquire.add_argument("--json", action="store_true")
    queue_release = queue_sub.add_parser("release", help="release the merge lease")
    queue_release.add_argument("--task", required=True)
    queue_release.add_argument("--root", type=Path, default=None)
    queue_release.add_argument("--json", action="store_true")
    queue_status = queue_sub.add_parser("status", help="show the merge lease")
    queue_status.add_argument("--root", type=Path, default=None)
    queue_status.add_argument("--json", action="store_true")
    queue_check = queue_sub.add_parser("check", help="check whether the task may merge")
    queue_check.add_argument("--task", required=True)
    queue_check.add_argument("--require-human", action="store_true")
    queue_check.add_argument("--root", type=Path, default=None)
    queue_check.add_argument("--json", action="store_true")
    delivery_worktree = delivery_sub.add_parser(
        "worktree", help="create, list or remove task worktrees"
    )
    worktree_sub = delivery_worktree.add_subparsers(dest="worktree_command", required=True)
    worktree_create = worktree_sub.add_parser("create", help="create the task worktree")
    worktree_create.add_argument("--task", required=True)
    worktree_create.add_argument("--root", type=Path, default=None)
    worktree_create.add_argument("--json", action="store_true")
    worktree_list = worktree_sub.add_parser("list", help="list git worktrees")
    worktree_list.add_argument("--root", type=Path, default=None)
    worktree_list.add_argument("--json", action="store_true")
    worktree_remove = worktree_sub.add_parser("remove", help="remove the task worktree")
    worktree_remove.add_argument("--task", required=True)
    worktree_remove.add_argument("--root", type=Path, default=None)
    worktree_remove.add_argument("--json", action="store_true")

    return parser


def _force_utf8_stdio() -> None:
    """Write UTF-8 even when stdout is a pipe.

    The plugin reads `--json` output as UTF-8; on Windows a piped stream would
    otherwise use the ANSI code page and turn CJK descriptions into invalid JSON.
    """
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if not callable(reconfigure):
            continue
        try:
            reconfigure(encoding="utf-8", errors="replace")
        except (OSError, ValueError):
            pass


def main(argv: list[str] | None = None) -> int:
    """CLI entry point."""
    _force_utf8_stdio()
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        if args.command == "models":
            return _models(args)
        if args.command == "brief":
            return _brief(args)
        if args.command == "delivery":
            return _delivery(args)
        if args.command in {"guard", "hooks", "doctor", "commit", "archive", "task"}:
            return _workflow(args)
        repo = find_repo(getattr(args, "resolve_repo", None) or args.repo)
        if getattr(args, "resolve_project", None) is not None:
            args.project = args.resolve_project
        return _dispatch(args, repo)
    except HNFlowError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


def _delivery(args: argparse.Namespace) -> int:
    root = find_project_root(args.root)
    if args.delivery_command == "validate":
        strategy = load_strategy(root)
        if args.json:
            print(json.dumps({"ok": True, "strategy": strategy}, ensure_ascii=False, indent=2))
        else:
            print(f"ok: {root / '.hnflow' / 'git.json'}")
        return 0
    if args.delivery_command == "commit":
        code = delivery_commit(root, message=args.message, quiet=args.json)
        if code == 0 and args.json:
            print(json.dumps({"ok": True, "message": args.message}, ensure_ascii=False))
        return code
    if args.delivery_command == "push":
        result = delivery_push(root, args.task)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print(f"pushed: {result['branch']} -> {result['remote']}")
        return 0
    if args.delivery_command == "pr":
        result = delivery_pr(root, args.task, title=args.title, body=args.body)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print(f"pr: {result.get('url')}")
        return 0
    if args.delivery_command == "ci":
        result = delivery_ci(root, args.task, timeout=args.timeout)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print(f"ci: {result['reason']}")
        return 0 if result["ok"] else 1
    if args.delivery_command == "review":
        if args.review_command == "record":
            try:
                payload = json.loads(args.file.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError) as exc:
                raise HNFlowError(f"cannot read review file: {exc}") from exc
            result = delivery_record_review(root, args.task, payload)
            if args.json:
                print(json.dumps(result, ensure_ascii=False, indent=2))
            else:
                print(f"review: {result['review']['verdict']} @ {result['review']['head'][:12]}")
            return 0
        result = delivery_check_review(root, args.task, require_human=args.require_human)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            verdict = result["review"]["verdict"] if result["review"] else "missing"
            print(f"review: {verdict}; blockers: {', '.join(result['blockers']) or '-'}")
        return 0 if result["ok"] else 1
    if args.delivery_command == "queue":
        if args.queue_command == "acquire":
            result = delivery_queue_acquire(root, args.task, lease_minutes=args.minutes)
        elif args.queue_command == "release":
            result = delivery_queue_release(root, args.task)
        elif args.queue_command == "status":
            result = delivery_queue_status(root)
        else:
            result = delivery_queue_check(root, args.task, require_human=args.require_human)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        elif args.queue_command == "status":
            lease = result.get("lease")
            if not result["held"] or not lease:
                print("queue: empty" if not result["held"] else "queue: invalid lease")
            else:
                state = "expired" if result["expired"] else "held"
                expiry = lease.get("expiresAt")
                until = f" until {expiry}" if expiry else ""
                print(f"queue: {state} by {lease.get('task')}{until}")
        elif args.queue_command == "acquire":
            print(f"queue: acquired by {result['lease']['task']} until {result['lease']['expiresAt']}")
        elif args.queue_command == "release":
            print(f"queue: released by {result['released']}")
        else:
            print(f"queue: {'ok' if result['ok'] else 'blocked'}; blockers: {', '.join(result['blockers']) or '-'}")
        return 0 if result.get("ok", True) else 1
    if args.delivery_command == "worktree":
        if args.worktree_command == "list":
            entries = delivery_worktree_list(root)
            if args.json:
                print(json.dumps({"ok": True, "worktrees": entries}, ensure_ascii=False, indent=2))
            else:
                for entry in entries:
                    label = entry.get("branch")
                    if label is None:
                        label = "(bare)" if entry.get("bare") else "(detached)"
                    print(f"{entry.get('path')}  {label}")
            return 0
        if args.worktree_command == "create":
            result = delivery_worktree_create(root, args.task)
        else:
            result = delivery_worktree_remove(root, args.task)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            verb = "created" if result.get("created") else "reused"
            print(f"worktree: {result['path']} ({verb if args.worktree_command == 'create' else 'removed'})")
        return 0
    if args.delivery_command == "test":
        result = delivery_run_tests(root, args.task, timeout=args.timeout)
        if not result["modules"]:
            result["reason"] = "no-changes"
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print(f"modules: {', '.join(result['modules']) or '-'}")
            if not result["modules"]:
                print("nothing to test (no changed paths)")
            for entry in result["results"]:
                print(f"{entry['module']}: {entry['command']} ({entry['code']})")
                if entry["code"] != 0 and entry["output"]:
                    print(entry["output"])
            print("ok" if result["ok"] else "failed")
        return 0 if result["ok"] else 1
    if args.delivery_command == "discover":
        result = delivery_discover(root)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            draft = result["strategy"]
            print(f"provider: {draft['provider']}")
            print(f"branches: {draft['branches']['main']} <- {draft['branches']['develop']}")
            print(f"modules: {', '.join(draft['modules'])}")
            for note in result["notes"]:
                print(f"note: {note}")
        return 0
    if args.delivery_command == "doctor":
        result = delivery_doctor(root)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            for finding in result["findings"]:
                print(f"{finding['severity']}: {finding['code']}: {finding['message']}")
            print("ok" if result["ok"] else "failed")
        return 0 if result["ok"] else 1
    plan = delivery_plan(root, args.task)
    if args.delivery_command == "plan" and args.check:
        if args.json:
            print(
                json.dumps(
                    {"ok": plan["ok"], "blockers": plan["blockers"]},
                    ensure_ascii=False,
                    indent=2,
                )
            )
        else:
            print("ok" if plan["ok"] else f"blocked: {', '.join(plan['blockers'])}")
        return 0 if plan["ok"] else 1
    if args.delivery_command == "branch":
        result = delivery_branch(root, args.task)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print(f"branch: {result['branch']} ({'created' if result['created'] else 'existing'})")
        return 0
    if args.delivery_command == "status":
        result = delivery_status(root, args.task)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print(f"branch: {result['branch']}")
            print(f"ahead/behind: {result['ahead']}/{result['behind']}")
            print(f"dirty: {len(result['dirtyPaths'])}")
            print(f"pr: {result['pr']['state'] if result['pr'] else 'none'}")
            if result["review"]:
                print(f"review: {result['review']['verdict']} @ {result['review']['head'][:8]}")
            elif result.get("reviewError"):
                print(f"review: invalid ({result['reviewError']})")
            else:
                print("review: none")
        return 0 if result["ok"] else 1
    if args.json:
        print(json.dumps(plan, ensure_ascii=False, indent=2))
        return 0 if plan["ok"] else 1
    print(f"task: {plan['task']['id']}")
    print(f"branch: {plan['branch']}")
    print(f"base: {plan['base']}")
    print(f"modules: {', '.join(plan['modules'])}")
    print(f"steps: {', '.join(plan['steps'])}")
    if plan["blockers"]:
        for blocker in plan["blockers"]:
            print(f"blocked: {blocker}")
        return 1
    print("ok")
    return 0


def _brief(args: argparse.Namespace) -> int:
    root = find_repo(args.repo)
    cwd = Path.cwd().resolve()
    if args.repo is None and root not in (cwd, *cwd.parents):
        raise HNFlowError(f"not inside an HNFlow repository: {cwd}")
    data = build_brief(root)
    print(
        json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        if args.json
        else render_brief(data)
    )
    return 0


def _dispatch(args: argparse.Namespace, repo: Path) -> int:
    project = args.project.resolve()
    if args.command == "list":
        return _list(repo, project)
    if args.command == "status":
        return _status(project)
    if args.command == "init":
        return _init(repo, project, args.core)
    if args.command == "info":
        return _info(repo, project, args.group, args.group_version)
    if args.command == "groups":
        return _groups(repo, project, bool(getattr(args, "json", False)))
    if args.command == "projects":
        return _projects(repo, bool(getattr(args, "json", False)))
    if args.command == "activate":
        return _activate(repo, project, args.groups)
    if args.command == "deactivate":
        return _deactivate(project, args.groups)
    if args.command == "tmp":
        return _tmp(project, args)
    if args.command == "sync":
        return _sync(repo, project)
    if args.command == "validate":
        return _validate(repo, project, bool(getattr(args, "json", False)))
    if args.command == "rules":
        return _rules(repo, project, args)
    if args.command == "preview":
        return _preview(repo, project, args)
    if args.command == "resolve":
        return _resolve(
            repo,
            project,
            bool(getattr(args, "json", False)),
            str(getattr(args, "mode", MODE_PROJECT)),
        )
    if args.command == "tool":
        return _tool(repo, args)
    if args.command == "plugin":
        return _plugin(repo, args)
    raise HNFlowError(f"unknown command: {args.command}")


def _workflow(args: argparse.Namespace) -> int:
    root = (getattr(args, "root", None) or args.project).resolve()
    if args.command == "guard":
        message = str(getattr(args, "message", "") or "")
        if message and Path(message).is_file():
            message = Path(message).read_text(encoding="utf-8", errors="replace")
        staged = bool(getattr(args, "staged", False))
        result = check_staged(root, message=message) if staged else check_all(root)
        if getattr(args, "json", False):
            print(guard_json(result))
        else:
            print(render_guard(result))
        return 0 if result.ok else 1
    if args.command == "hooks":
        if args.hooks_command == "install":
            state = hooks_install(root, force=bool(getattr(args, "force", False)))
            if getattr(args, "json", False):
                _write_json(state)
            else:
                print(f"hooks: {state['hooks_path']} (version {state['version']})")
            return 0
        state = hooks_status(root)
        if getattr(args, "json", False):
            _write_json(state)
        else:
            print(f"hooks_path: {state['hooks_path'] or '(unset)'}")
            print(f"version: {state['version'] if state['version'] is not None else '(none)'}")
            print(f"installed: {state['installed']}")
            for problem in state["problems"]:
                print(f"  - {problem}")
        return 0 if state["installed"] else 1
    if args.command == "doctor":
        state = hooks_doctor(root)
        if getattr(args, "json", False):
            _write_json(state)
        else:
            print(f"root: {state['root']}")
            print(f"hooks: {'ok' if state['hooks']['installed'] else 'missing'}")
            print(f"guard: {'ok' if state['guard_ok'] else 'failed'}")
            for problem in state["hooks"]["problems"]:
                print(f"  - {problem}")
            for issue in state["issues"]:
                print(f"  - {issue['path']}: {issue['message']}")
        return 0 if state["ok"] else 1
    if args.command == "commit":
        return commit_changes(
            root,
            message=str(getattr(args, "message", "") or ""),
            amend=bool(getattr(args, "amend", False)),
            no_edit=bool(getattr(args, "no_edit", False)),
        )
    if args.command == "archive":
        data = archive_task(
            root,
            args.task_id,
            accepted_by=args.accepted_by,
            commit=args.commit,
        )
        if getattr(args, "json", False):
            _write_json(data)
        else:
            print(f"archived {data['task']} -> {data['history']} (plan revision {data['plan_revision']})")
        return 0
    if args.command == "task" and args.task_command == "new":
        path = create_task(
            root,
            task_id=args.id,
            title=args.title,
            kind=args.kind,
            scope=args.scope,
            also=args.also,
            adr=args.adr,
            depends_on=args.depends_on,
            status=args.status,
            slug=args.slug,
        )
        print(path.relative_to(root).as_posix())
        return 0
    raise HNFlowError(f"unknown workflow command: {args.command}")


def _list(repo: Path, project: Path) -> int:
    groups = discover_groups(repo, project=project)
    print("Capability groups:")
    for group in groups:
        label = f"{group.name}@{group.version}" if group.version else group.name
        print(f"  {label}  {group.description}")
    tools = discover_tools(repo)
    print("\nTools:")
    for tool in tools:
        print(f"  {tool.short_id}  [{tool.provider}]  {tool.description}")
    return 0


def _groups(repo: Path, project: Path, as_json: bool) -> int:
    document = groups_document(repo, project)
    if as_json:
        _write_json(document)
        return 0
    print(f"repo: {document['repo']}")
    print(f"project: {document['project']}")
    for group in document["groups"]:
        explicit = bool(group.get("explicit")) or bool(group.get("fixed"))
        mark = "*" if explicit else ("~" if group["active"] else " ")
        label = f"{group['name']}@{group['version']}" if group["version"] else group["name"]
        indent = "  " * int(group.get("depth") or 0)
        counts = ", ".join(
            f"{kind} {len(items)}" for kind, items in group["contents"].items() if items
        )
        print(f" {mark} {indent}{label}  {group['description']}")
        if counts:
            print(f"     {'  ' * int(group.get('depth') or 0)}{counts}")
    return 0


def _projects(repo: Path, as_json: bool) -> int:
    document = projects_document(repo)
    if as_json:
        _write_json(document)
    else:
        print(render_projects(document))
    return 0


def _status(project: Path) -> int:
    stack = read_stack(project)
    if stack is None:
        print(f"no {stack_path(project)}")
        return 0
    print(f"schema_version: {stack.schema_version}")
    if stack.core:
        print(f"core: {stack.core.name}@{stack.core.version}")
    if stack.agents_md != "off":
        print(f"agents_md: {stack.agents_md}")
    if not stack.groups:
        print("groups: (none)")
    else:
        print("groups:")
        for ref in stack.groups:
            label = f"{ref.name}@{ref.version}" if ref.version else ref.name
            extra = ""
            if ref.disable:
                extra += f" disable={len(ref.disable)}"
            print(f"  {label}{extra}")
    if lock_path(project).is_file():
        print(f"lock: {lock_path(project)}")
    return 0


def _init(repo: Path, project: Path, core_value: str) -> int:
    core = parse_ref(core_value) if core_value else default_core()
    stack = init_stack(project, core)
    _remember_repository(repo, core)
    _record_registry(repo, project)
    path = stack_path(project)
    print(f"created {path}")
    if stack.groups:
        print(f"existing groups: {len(stack.groups)}")
    return 0


def _record_registry(repo: Path, project: Path) -> None:
    """Upsert the project registry; a write failure must not abort activation."""
    try:
        record_project(repo, project)
    except (HNFlowError, OSError) as exc:
        print(f"warning: cannot update {registry_path(repo)}: {exc}", file=sys.stderr)


def _remember_repository(repo: Path, core: GroupRef | None = None) -> None:
    """Record the repository (and default core) in the global config.

    A read-only or missing home config directory must not abort activation:
    the project stack is already written and remains usable, so this only
    degrades to a warning that the next run has to pass ``--repo`` again.
    """
    try:
        config = read_global_config()
        config["schema_version"] = 1
        config["repository"] = str(repo.resolve())
        if core is not None:
            config["core"] = {"name": core.name}
        write_global_config(config)
    except OSError as exc:
        print(
            f"warning: cannot update {global_config_path()}: {exc}",
            file=sys.stderr,
        )


def _info(repo: Path, project: Path, name: str, version: str) -> int:
    group = load_group(repo, name, version or None, project=project)
    stack = read_stack(project)
    if stack is not None:
        for ref in stack.groups:
            if ref.name != group.name:
                continue
            group.disabled_rules = list(ref.disable)
            break
    label = f"{group.name}@{group.version}" if group.version else group.name
    print(label)
    print(f"guid: {group.guid}")
    print(f"description: {group.description}")
    if group.parent is not None:
        print(f"parent: {group.parent}")
        print(f"level: {group.depth + 1}")
    print(f"extends: {', '.join(group.extends) or '(none)'}")
    print(f"tools: {', '.join(group.tools) or '(none)'}")
    print(f"rules: {len(group.rules)}")
    print(f"agents: {len(group.agents)}")
    print(f"commands: {len(group.commands)}")
    print(f"skills: {_count_skills(group.root / 'skills')}")
    print(f"path: {group.root}")
    return 0


def _count_skills(root: Path) -> int:
    if not root.is_dir():
        return 0
    return sum(1 for _ in root.rglob("SKILL.md"))


def _activate(repo: Path, project: Path, values: list[str]) -> int:
    _remember_repository(repo)
    for value in values:
        ref = parse_ref(value)
        stack = activate(project, ref, repo)
        group = load_group(repo, ref.name, ref.version or None, project=project)
        missing = missing_tools(repo, [group])
        label = f"{group.name}@{group.version}" if group.version else group.name
        print(f"activated {label}")
        for item in missing:
            print(f"  warning: missing tool {item}", file=sys.stderr)
        print(f"  stack: {stack_path(project)} ({len(stack.groups)} groups)")
    _record_registry(repo, project)
    return 0


def _deactivate(project: Path, values: list[str]) -> int:
    for name in values:
        stack = deactivate(project, name)
        print(f"deactivated {name} ({len(stack.groups)} groups)")
    return 0


def _tmp(project: Path, args: argparse.Namespace) -> int:
    """Report or sweep the workspace scratch directory (ADR-0008)."""
    as_json = bool(getattr(args, "json", False))
    if args.tmp_command == "status":
        document = tmp_scan(project)
        print(json.dumps(document, ensure_ascii=False, indent=2) if as_json else tmp_human_scan(document))
        return 0
    document = tmp_clean(project, apply=bool(getattr(args, "yes", False)))
    print(json.dumps(document, ensure_ascii=False, indent=2) if as_json else tmp_human_clean(document))
    return 0


def _sync(repo: Path, project: Path) -> int:
    stack = read_stack(project)
    if stack is None:
        raise HNFlowError(f"no {stack_path(project)}; run `hnflow-stack init`")
    plan = build_plan(repo, project, stack, strict=True)
    groups = plan.group_metas
    missing = missing_tools(repo, groups)
    path = write_lock(
        repo,
        project,
        stack,
        groups=groups,
        fingerprint=plan.fingerprint,
        warnings=plan.warnings,
    )
    print(f"resolved {len(groups)} groups")
    print(f"lock: {path}")
    print(f"tools: {len(tools_for_groups(repo, groups))}")
    for warning in plan.warnings:
        print(f"warning: {warning}", file=sys.stderr)
    for item in missing:
        print(f"warning: missing tool {item}", file=sys.stderr)
    return 0


def _resolve(repo: Path, project: Path, as_json: bool, mode: str) -> int:
    plan = resolve_project(repo, project, mode=mode)
    if as_json:
        output = json.dumps(
            plan.to_dict(), ensure_ascii=False, separators=(",", ":")
        )
        sys.stdout.buffer.write((output + "\n").encode("utf-8"))
        sys.stdout.buffer.flush()
        return 0

    print(f"active: {'true' if plan.active else 'false'}")
    print(f"mode: {plan.mode}")
    if plan.core is not None:
        print(f"core: {plan.core.name}@{plan.core.version}")
    print(f"groups: {len(plan.groups)}")
    print(f"rules: {len(plan.rules)}")
    print(f"skills: {len(plan.skills)}")
    print(f"agents: {len(plan.agents)}")
    print(f"commands: {len(plan.commands)}")
    print(f"mcp: {len(plan.mcp)}")
    for warning in plan.warnings:
        print(f"warning: {warning}", file=sys.stderr)
    return 0


def _validate(repo: Path, project: Path, as_json: bool) -> int:
    """Strictly resolve the stack and report every diagnostic."""
    stack = read_stack(project)
    if stack is None:
        raise HNFlowError(f"no {stack_path(project)}; run `hnflow-stack init`")
    try:
        plan = build_plan(repo, project, stack, strict=True)
    except HNFlowError as exc:
        if as_json:
            payload = json.dumps(
                {"ok": False, "error": str(exc)}, ensure_ascii=False
            )
            sys.stdout.buffer.write((payload + "\n").encode("utf-8"))
            sys.stdout.buffer.flush()
        else:
            print(f"error: {exc}", file=sys.stderr)
        return 1
    if as_json:
        payload = json.dumps(
            {
                "ok": True,
                "groups": len(plan.group_metas),
                "rules": len(plan.rules),
                "warnings": list(plan.warnings),
                "fingerprint": plan.fingerprint,
            },
            ensure_ascii=False,
        )
        sys.stdout.buffer.write((payload + "\n").encode("utf-8"))
        sys.stdout.buffer.flush()
        return 0
    print("ok")
    print(f"groups: {len(plan.group_metas)}")
    print(f"rules: {len(plan.rules)}")
    for warning in plan.warnings:
        print(f"warning: {warning}", file=sys.stderr)
    return 0


def _rules(repo: Path, project: Path, args: argparse.Namespace) -> int:
    plan = resolve_project(repo, project, mode=str(args.mode))
    if args.rules_command == "list":
        if args.json:
            payload = {
                "mode": plan.mode,
                "rules": [rule.to_dict() for rule in plan.rules],
            }
            _write_json(payload)
            return 0
        for rule in plan.rules:
            mark = " (on demand)" if rule.on_demand else ""
            print(f"{rule.id}  ({rule.scope}{mark} · priority {rule.priority})")
        return 0
    if args.rules_command == "show":
        relative = relative_to(project, Path(args.for_path))
        matched = [rule for rule in plan.rules if rule_applies(rule, relative)]
        if args.json:
            payload = {
                "mode": plan.mode,
                "for": relative,
                "rules": [rule.to_dict() for rule in matched],
            }
            _write_json(payload)
            return 0
        if not matched:
            print(f"no rules apply to {relative}")
            return 0
        for rule in matched:
            print(f"--- {rule.id} ({rule.scope}) ---")
            try:
                text = Path(rule.path).read_text(encoding="utf-8-sig")
            except (OSError, UnicodeError) as exc:
                print(f"cannot read {rule.path}: {exc}", file=sys.stderr)
                continue
            print(text.rstrip())
        return 0
    raise HNFlowError(f"unknown rules command: {args.rules_command}")


STATUS_MARKS = {
    "injected": "+",
    "indexed": "~",
    "omitted": "!",
    "skipped": "-",
    "active": "*",
}


def _preview(repo: Path, project: Path, args: argparse.Namespace) -> int:
    view = build_session(
        repo,
        project,
        agent_name=str(getattr(args, "agent", "") or "") or None,
        cwd=str(getattr(args, "cwd", "") or "") or None,
        mode=str(getattr(args, "mode", MODE_PROJECT)),
        max_rules_bytes=int(getattr(args, "max_rules_bytes", DEFAULT_RULES_BYTES)),
        with_text=bool(getattr(args, "with_text", False)),
        text_bytes=int(getattr(args, "text_bytes", DEFAULT_TEXT_BYTES)),
    )
    if bool(getattr(args, "json", False)):
        _write_json(view.to_dict())
        return 0
    _print_session(view)
    return 0


def _print_session(view: SessionView) -> None:
    agent = view.agent
    label = str(agent.get("label") or agent.get("group") or "")
    layer = agent.get("model") or "-"
    print(f"Project   {view.project}  (mode: {view.mode})")
    print(f"Cwd       {view.cwd or '.'}")
    print(f"Agent     {agent.get('name')}  [{label}]  model: {layer} (default: {view.model.get('default')})")
    budget = view.budget
    print(
        f"Rules     {budget.get('used')}/{budget.get('limit')} bytes"
        f" · {budget.get('omitted')} omitted"
    )
    for section in view.sections:
        if not section.items:
            continue
        print(f"\n{section.title} ({len(section.items)})")
        for item in section.items:
            mark = STATUS_MARKS.get(item.status, "·")
            detail = item.group or ""
            extra = f"  [{detail}]" if detail else ""
            size = f"  {item.bytes}B" if item.bytes else ""
            print(f"  {mark} {item.id}{extra}{size}  {item.summary}")
    if view.warnings:
        print("\nWarnings")
        for warning in view.warnings:
            print(f"  ! {warning}")


def _write_json(payload: dict[str, object]) -> None:
    output = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    sys.stdout.buffer.write((output + "\n").encode("utf-8"))
    sys.stdout.buffer.flush()


def _models(args: argparse.Namespace) -> int:
    """Dispatch ``hnflow-stack models`` commands without requiring a repository."""
    command = args.models_command
    if command == "catalog":
        return _emit_models(catalog_document(), bool(args.json))
    if command == "show":
        return _emit_models(models_summary(args.agent), bool(args.json))
    if command == "bind":
        state = bind_layer(
            args.layer,
            agent=args.agent,
            provider=args.provider,
            model=args.model,
            reasoning_effort=args.effort or None,
        )
        print(f"bound {args.layer} for {args.agent}")
        _print_binding_warnings(state.warnings)
        return 0
    if command == "unbind":
        state = unbind_layer(args.layer, agent=args.agent)
        print(f"unbound {args.layer} for {args.agent}")
        _print_binding_warnings(state.warnings)
        return 0
    if command == "default":
        layer = None if args.layer == "none" else args.layer
        state = set_default_layer(layer, agent=args.agent)
        print(f"default: {state.default or '(none)'}")
        _print_binding_warnings(state.warnings)
        return 0
    if command == "migrate":
        state = migrate_legacy(agent=args.agent)
        print(
            f"migrated {len(state.bindings)} layer(s) for {args.agent}"
            + (f"; default: {state.default}" if state.default else "")
        )
        _print_binding_warnings(state.warnings)
        return 0
    raise HNFlowError(f"unknown models command: {command}")


def _emit_models(document: dict[str, object], as_json: bool) -> int:
    """Render a catalog or binding summary."""
    if as_json:
        output = json.dumps(document, ensure_ascii=False, separators=(",", ":"))
        sys.stdout.buffer.write((output + "\n").encode("utf-8"))
        sys.stdout.buffer.flush()
        return 0
    if isinstance(document.get("config"), str):
        print(f"config: {document['config']}")
    print(f"default: {document.get('default', '')}")
    if "agent" in document:
        print(f"agent: {document['agent']}")
    layers = document.get("layers")
    for layer in layers if isinstance(layers, list) else []:
        if not isinstance(layer, dict):
            continue
        binding = layer.get("binding")
        if isinstance(binding, dict):
            route = f"{binding.get('provider')}/{binding.get('model')}"
            effort = binding.get("reasoningEffort")
            if effort:
                route = f"{route} · {effort}"
        else:
            route = "未绑定"
        print(f"  {str(layer.get('id', '')):<10} {layer.get('label', '')}  {route}")
    _print_binding_warnings(document.get("warnings", []))
    return 0


def _print_binding_warnings(warnings: object) -> None:
    if not isinstance(warnings, list):
        return
    for warning in warnings:
        print(f"warning: {warning}", file=sys.stderr)


def _tool(repo: Path, args: argparse.Namespace) -> int:
    if args.tool_command == "list":
        for tool in discover_tools(repo):
            print(f"{tool.id}  {tool.short_id}  [{tool.provider}]  {tool.description}")
        return 0
    extra = list(args.args)
    if extra and extra[0] == "--":
        extra = extra[1:]
    if args.tool_command == "exec":
        return exec_in_tool(repo, args.tool, extra)
    return run_tool(repo, args.tool, extra, serve=args.tool_command == "serve")


def _plugin(repo: Path, args: argparse.Namespace) -> int:
    if args.plugin_command == "list":
        for manifest in discover_plugins(repo):
            print(f"{manifest.get('agent')}@{manifest.get('version')}  {manifest.get('root')}")
        return 0
    if args.plugin_command == "status":
        data = plugin_status(repo, args.agent)
        print(f"agent: {data['agent']}")
        print(f"version: {data['version']}")
        print(f"source: {data['source']}")
        if data["target"]:
            print(f"target: {data['target']}")
            print(f"installed: {data['installed']}")
            print(f"skills: {data['skills_target']} ({data['skills_installed']})")
        else:
            print("install: external (dsh plugin add)")
        return 0
    raise HNFlowError(f"unknown plugin command: {args.plugin_command}")


if __name__ == "__main__":
    sys.exit(main())
