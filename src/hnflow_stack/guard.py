"""Workflow guard: task contracts, change scope and commit shape.

The guard is intentionally dependency-free: it should run from a git hook in
any project that uses HNFlow, without importing the DSH plugin.
"""

from __future__ import annotations

import json
import re
import subprocess
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

from hnflow_stack.frontmatter import parse_frontmatter

TASK_STATUSES = {"todo", "doing", "review", "blocked", "done"}
TASK_KINDS = {"feature", "fix", "docs", "refactor", "bookkeeping", "archive"}
CHANGE_KINDS = {"feature", "fix", "docs", "refactor"}
DESIGN_STATUSES = {"draft", "proposed", "decided", "implemented", "superseded"}
DESIGN_FIELDS = {"topic", "title", "status", "updated", "related"}
DESIGN_SECTIONS = (
    "目标与非目标",
    "约束与已定决策",
    "方案与取舍",
    "当前设计",
    "未决问题",
    "下一步与恢复入口",
)
TASK_REQUIRED = {"id", "title", "status", "verify", "done_means", "updated"}
TASK_OPTIONAL = {
    "adr",
    "depends_on",
    "code_review",
    "user_surface",
    "change_kind",
    "kind",
    "scope",
    "also",
    "auto_done",
    "acceptance",
    "module",
    "blocked_on",
}
TRUTH_PREFIXES = (
    "AGENTS.md",
    "ARCHITECTURE.md",
    "docs/",
    "capability-groups/core/agents/",
    "capability-groups/core/references/",
    "capability-groups/core/rules/",
)
ID_RE = re.compile(r"^T\d{4}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
PLAN_REVISION_RE = re.compile(r"^-\s*revision[：:]\s*(\d+)\s*$", re.MULTILINE)
PLAN_UPDATED_RE = re.compile(r"^-\s*更新[：:]\s*(\d{4}-\d{2}-\d{2})\s*$", re.MULTILINE)
MESSAGE_ID_RE = re.compile(r"^(T\d{4})\s*[:,：]")
SMALL_RE = re.compile(r"^small\s*[:,：]", re.IGNORECASE)
DOCS_PREFIX_RE = re.compile(r"^docs\s*[:：]\s*")
DOCS_TOPIC_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
DESIGN_COMMIT_PREFIXES = ("docs/designs/", "docs/decisions/", "docs/specs/")
DESIGN_COMMIT_FILES = {"docs/plans/plan.md", "ARCHITECTURE.md"}
BLOCKED_ON_VALUES = {"design"}
BLOCKED_REQUEST_SECTION = "## 设计变更请求"
BLOCKED_REQUEST_MESSAGE_RE = re.compile(r"^T\d{4}\s*[:：]\s*设计变更请求$")


@dataclass
class Issue:
    """One guard finding."""

    path: str
    message: str

    def render(self) -> str:
        return f"{self.path}: {self.message}" if self.path else self.message


@dataclass
class Task:
    """Parsed task contract."""

    path: Path
    rel: str
    data: dict[str, object]
    body: str
    issues: list[Issue] = field(default_factory=list)

    @property
    def id(self) -> str:
        return str(self.data.get("id", ""))

    @property
    def status(self) -> str:
        return str(self.data.get("status", ""))

    @property
    def kind(self) -> str:
        return str(self.data.get("kind") or self.data.get("change_kind") or "")


@dataclass
class GuardResult:
    """Aggregate result for text or JSON output."""

    issues: list[Issue] = field(default_factory=list)
    checked: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.issues


def _run_git(root: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or f"git {' '.join(args)} failed")
    return result.stdout


def _head_file(root: Path, rel: str) -> str | None:
    result = subprocess.run(
        ["git", "-C", str(root), "show", f"HEAD:{rel}"],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    return result.stdout if result.returncode == 0 else None


def _index_text(root: Path, rel: str) -> str:
    """Read the staged version, so a later working-tree edit cannot bypass checks."""
    try:
        return _run_git(root, "show", f":{rel}")
    except RuntimeError:
        return ""


def _norm(path: str) -> str:
    text = path.replace("\\", "/")
    while text.startswith("./"):
        text = text[2:]
    return text


def _as_list(value: object) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    text = str(value).strip()
    if not text:
        return []
    if text.startswith("[") and text.endswith("]"):
        return [item.strip() for item in text[1:-1].split(",") if item.strip()]
    return [text]


def _scope_regex(pattern: str) -> re.Pattern[str]:
    pattern = _norm(pattern).rstrip("/")
    parts: list[str] = []
    index = 0
    while index < len(pattern):
        char = pattern[index]
        if char == "*":
            if index + 1 < len(pattern) and pattern[index + 1] == "*":
                index += 2
                if index < len(pattern) and pattern[index] == "/":
                    index += 1
                    parts.append("(?:.*/)?")
                else:
                    parts.append(".*")
                continue
            parts.append("[^/]*")
        elif char == "?":
            parts.append("[^/]")
        else:
            parts.append(re.escape(char))
        index += 1
    return re.compile("^" + "".join(parts) + "(?:/.*)?$")


def path_matches(pattern: str, path: str) -> bool:
    """Match one scope glob against a repository-relative POSIX path."""
    if not pattern:
        return False
    if _scope_regex(pattern).match(path):
        return True
    # A bare directory name is a prefix; keep ``residen`` from matching ``resident``.
    return path == _norm(pattern).rstrip("/")


def _task_rel(path: Path, root: Path) -> str:
    return path.relative_to(root).as_posix()


def load_tasks(root: Path) -> list[Task]:
    """Load every task contract under ``.tasks``."""
    tasks: list[Task] = []
    for path in sorted((root / ".tasks").glob("T*.md")):
        text = path.read_text(encoding="utf-8-sig")
        parsed = parse_frontmatter(text)
        tasks.append(Task(path=path, rel=_task_rel(path, root), data=parsed.data, body=parsed.body))
    return tasks


def _validate_task(task: Task, *, strict_scope: bool) -> list[Issue]:
    issues: list[Issue] = []
    data = task.data
    rel = task.rel
    if not data:
        return [Issue(rel, "missing frontmatter")]

    missing = TASK_REQUIRED - set(data)
    if missing:
        issues.append(Issue(rel, f"missing fields: {', '.join(sorted(missing))}"))
    unknown = set(data) - TASK_REQUIRED - TASK_OPTIONAL
    if unknown:
        issues.append(Issue(rel, f"unknown fields: {', '.join(sorted(unknown))}"))

    task_id = str(data.get("id", ""))
    if not ID_RE.fullmatch(task_id):
        issues.append(Issue(rel, "id must look like T0000"))
    if path_id := re.match(r"^(T\d{4})", task.path.name):
        if path_id.group(1) != task_id:
            issues.append(Issue(rel, f"id {task_id} does not match filename"))
    if str(data.get("status", "")) not in TASK_STATUSES:
        issues.append(Issue(rel, "status must be todo/doing/review/blocked/done"))
    updated = str(data.get("updated", ""))
    if not DATE_RE.fullmatch(updated):
        issues.append(Issue(rel, "updated must be YYYY-MM-DD"))
    for key in ("title", "verify", "done_means"):
        if not str(data.get(key, "")).strip():
            issues.append(Issue(rel, f"{key} must not be empty"))

    kind = str(data.get("kind", ""))
    if kind and kind not in TASK_KINDS:
        issues.append(Issue(rel, f"kind must be one of {sorted(TASK_KINDS)}"))
    change_kind = str(data.get("change_kind", ""))
    if change_kind and change_kind not in CHANGE_KINDS:
        issues.append(Issue(rel, f"change_kind must be one of {sorted(CHANGE_KINDS)}"))
    if kind and change_kind and kind != change_kind:
        issues.append(Issue(rel, "kind and change_kind disagree"))
    blocked_on = str(data.get("blocked_on", ""))
    if blocked_on and blocked_on not in BLOCKED_ON_VALUES:
        issues.append(Issue(rel, "blocked_on only accepts design"))
    if str(data.get("auto_done", "")) not in {"", "refactor"}:
        issues.append(Issue(rel, "auto_done only accepts refactor"))
    if str(data.get("code_review", "")) not in {"", "skip", "diff"}:
        issues.append(Issue(rel, "code_review must be skip or diff"))
    if str(data.get("user_surface", "")) not in {"", "true", "false"}:
        issues.append(Issue(rel, "user_surface must be true or false"))
    for key in ("scope", "also"):
        if key in data and not isinstance(data[key], list):
            issues.append(Issue(rel, f"{key} must be a list"))
    for key in ("adr", "depends_on"):
        if key in data and not isinstance(data[key], list):
            issues.append(Issue(rel, f"{key} must be a list"))

    active = task.status in {"doing", "review", "blocked"}
    if strict_scope and active:
        if not kind:
            issues.append(Issue(rel, "active M/L task requires kind"))
        if not _as_list(data.get("scope")):
            issues.append(Issue(rel, "active M/L task requires non-empty scope"))
    return issues


def _validate_design(path: Path, root: Path, plan: str, *, text: str | None = None) -> list[Issue]:
    rel = path.relative_to(root).as_posix()
    raw = text if text is not None else path.read_text(encoding="utf-8-sig")
    parsed = parse_frontmatter(raw)
    data = parsed.data
    if not data:
        return [Issue(rel, "missing frontmatter")]
    issues: list[Issue] = []
    missing = DESIGN_FIELDS - set(data)
    unknown = set(data) - DESIGN_FIELDS
    if missing:
        issues.append(Issue(rel, f"missing fields: {', '.join(sorted(missing))}"))
    if unknown:
        issues.append(Issue(rel, f"unknown fields: {', '.join(sorted(unknown))}"))
    status = str(data.get("status", ""))
    if status not in DESIGN_STATUSES:
        issues.append(Issue(rel, "status must be draft/proposed/decided/implemented/superseded"))
    if not DATE_RE.fullmatch(str(data.get("updated", ""))):
        issues.append(Issue(rel, "updated must be YYYY-MM-DD"))
    if not str(data.get("topic", "")).strip():
        issues.append(Issue(rel, "topic must not be empty"))
    if not str(data.get("title", "")).strip():
        issues.append(Issue(rel, "title must not be empty"))
    related = data.get("related")
    if not isinstance(related, list):
        issues.append(Issue(rel, "related must be a list"))
    positions = [parsed.body.find(section) for section in DESIGN_SECTIONS]
    if any(position < 0 for position in positions):
        issues.append(Issue(rel, "missing one of the six design sections"))
    elif positions != sorted(positions):
        issues.append(Issue(rel, "design sections are out of order"))
    if status in {"draft", "proposed", "decided"} and rel not in plan:
        issues.append(Issue(rel, "active design is not linked from docs/plans/plan.md"))
    return issues


def _validate_plan(path: Path, *, text: str | None = None) -> tuple[list[Issue], int | None]:
    rel = "docs/plans/plan.md"
    raw = text if text is not None else path.read_text(encoding="utf-8-sig")
    issues: list[Issue] = []
    revision = PLAN_REVISION_RE.search(raw)
    updated = PLAN_UPDATED_RE.search(raw)
    if revision is None:
        issues.append(Issue(rel, "missing '- revision：N'"))
    if updated is None:
        issues.append(Issue(rel, "missing '- 更新：YYYY-MM-DD'"))
    elif not DATE_RE.fullmatch(updated.group(1)):
        issues.append(Issue(rel, "bad updated date"))
    return issues, int(revision.group(1)) if revision else None


def _validate_history(path: Path, *, staged: bool, root: Path, text: str | None = None) -> list[Issue]:
    rel = "docs/plans/history.md"
    raw = text if text is not None else path.read_text(encoding="utf-8-sig")
    issues: list[Issue] = []
    if "| id | 主题 | 结果 | 提交 | 验收 |" not in raw:
        issues.append(Issue(rel, "missing history table header"))
    if not staged:
        return issues
    diff = _run_git(root, "diff", "--cached", "--unified=0", "--no-color", "--", rel)
    for line in diff.splitlines():
        if line.startswith(("+++", "---")):
            continue
        if line.startswith("@@"):
            match = re.search(r"^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@", line)
            if match and match.group(1) not in (None, "0"):
                issues.append(Issue(rel, "history may only append rows, not modify/delete"))
            continue
        if line.startswith("-"):
            issues.append(Issue(rel, "history may only append rows"))
        elif line.startswith("+") and not line[1:].startswith("| T"):
            issues.append(Issue(rel, "history additions must be table rows"))
    return issues


def _kind_only_addition(root: Path, rel: str) -> bool:
    """Allow the one-time migration: add ``kind`` to a done contract only."""
    diff = _run_git(root, "diff", "--cached", "--unified=0", "--no-color", "--", rel)
    added = [line[1:] for line in diff.splitlines() if line.startswith("+") and not line.startswith("+++")]
    removed = [line[1:] for line in diff.splitlines() if line.startswith("-") and not line.startswith("---")]
    if removed:
        return False
    return bool(added) and all(re.fullmatch(r"kind:\s*(feature|fix|docs|refactor)", line.strip()) for line in added)


def _staged_paths(root: Path) -> list[str]:
    output = _run_git(root, "diff", "--cached", "--name-only", "-z")
    return [_norm(item) for item in output.split("\0") if item]


def _message_id(message: str) -> str:
    text = message.strip().splitlines()[0] if message.strip() else ""
    match = MESSAGE_ID_RE.match(text)
    return match.group(1) if match else ""


def _docs_topic(message: str) -> str:
    text = message.strip().splitlines()[0] if message.strip() else ""
    match = DOCS_PREFIX_RE.match(text)
    if not match:
        return ""
    rest = text[match.end() :].strip()
    topic = rest.split(None, 1)[0] if rest else ""
    return topic if DOCS_TOPIC_RE.fullmatch(topic) else ""


def _is_design_commit_path(path: str) -> bool:
    if path in DESIGN_COMMIT_FILES:
        return True
    return any(path.startswith(prefix) for prefix in DESIGN_COMMIT_PREFIXES)


def _design_commit_files(staged: list[str]) -> list[str]:
    return [
        path
        for path in staged
        if path.startswith("docs/designs/") and path.endswith(".md") and path.rsplit("/", 1)[-1] != "README.md"
    ]


def _design_commit_shape(staged: list[str]) -> bool:
    """A pre-commit has no message yet; defer a docs-only shape to commit-msg."""
    return (
        bool(staged)
        and bool(_design_commit_files(staged))
        and all(_is_design_commit_path(path) for path in staged)
    )


def _design_topic(path: str | Path, root: Path, text: str | None = None) -> str:
    rel = Path(path).as_posix()
    raw = text
    if raw is None:
        target = root / rel
        if not target.is_file():
            return ""
        raw = target.read_text(encoding="utf-8-sig")
    if not raw:
        return ""
    parsed = parse_frontmatter(raw)
    return str(parsed.data.get("topic", "")).strip()


def _validate_design_commit(root: Path, staged: list[str], topic: str, plan_text: str) -> list[Issue]:
    issues: list[Issue] = []
    designs = _design_commit_files(staged)
    present = [(path, _index_text(root, path)) for path in designs]
    present = [(path, text) for path, text in present if text]
    if not designs:
        issues.append(Issue("", "docs: commit requires at least one docs/designs/*.md"))
    elif not present:
        issues.append(Issue("", "docs: commit requires at least one existing design file"))
    for path in staged:
        if not _is_design_commit_path(path):
            issues.append(Issue(path, "docs: commit may only touch design truth documents"))
    if not topic:
        issues.append(Issue("", "docs: commit message must start with 'docs: <topic>'"))
    elif present and not any(
        _design_topic(path, root, text) == topic and Path(path).stem == topic for path, text in present
    ):
        issues.append(Issue("", f"docs: topic {topic!r} does not match a staged design"))
    for path, text in present:
        issues.extend(_validate_design(root / path, root, plan_text, text=text))
    return issues


def _is_truth_path(path: str) -> bool:
    return any(path == prefix or path.startswith(prefix) for prefix in TRUTH_PREFIXES)


def _tasks_for_path(tasks: list[Task], path: str) -> list[Task]:
    matches: list[Task] = []
    for task in tasks:
        if task.status not in {"doing", "review"}:
            continue
        scope = _as_list(task.data.get("scope")) + _as_list(task.data.get("also"))
        if task.rel == path:
            matches.append(task)
            continue
        if any(path_matches(pattern, path) for pattern in scope):
            matches.append(task)
    return matches


def _archive_commit(message_id: str, staged: list[str]) -> bool:
    """An archive commit deletes one done contract and updates plan/history."""
    if not message_id:
        return False
    contract = f".tasks/{message_id}-"
    return (
        "docs/plans/plan.md" in staged
        and "docs/plans/history.md" in staged
        and any(path.startswith(contract) and path.endswith(".md") for path in staged)
    )


def _archive_shape(staged: list[str]) -> bool:
    """Pre-commit has no message yet; defer the archive shape to commit-msg."""
    contracts = [path for path in staged if re.fullmatch(r"\.tasks/T\d{4}-.+\.md", path)]
    return len(contracts) == 1 and set(staged) == {
        contracts[0],
        "docs/plans/plan.md",
        "docs/plans/history.md",
    }


def _blocked_request_shape(root: Path, staged: list[str]) -> bool:
    """Pre-commit: a blocked design request may stage only its own contract."""
    if len(staged) != 1:
        return False
    path = staged[0]
    match = re.fullmatch(r"\.tasks/(T\d{4})-.+\.md", path)
    if not match:
        return False
    task = next((item for item in load_tasks(root) if item.id == match.group(1)), None)
    return bool(
        task is not None
        and task.rel == path
        and task.status == "blocked"
        and str(task.data.get("blocked_on", "")) == "design"
        and BLOCKED_REQUEST_SECTION in task.body
    )


def check_staged(root: Path, *, message: str = "") -> GuardResult:
    """Check the staged changes and the commit message."""
    result = GuardResult()
    tasks = load_tasks(root)
    for task in tasks:
        result.issues.extend(_validate_task(task, strict_scope=True))
    staged = _staged_paths(root)
    result.checked = staged
    if not staged:
        return result

    plan_path = root / "docs/plans/plan.md"
    plan_staged = "docs/plans/plan.md" in staged
    plan_text = _index_text(root, "docs/plans/plan.md") if plan_staged else (
        plan_path.read_text(encoding="utf-8-sig") if plan_path.is_file() else ""
    )
    for design in sorted((root / "docs/designs").rglob("*.md")):
        rel = design.relative_to(root).as_posix()
        if rel.endswith("/README.md") or rel == "docs/designs/README.md":
            continue
        design_text = _index_text(root, rel) if rel in staged else design.read_text(encoding="utf-8-sig")
        if design_text:
            result.issues.extend(_validate_design(design, root, plan_text, text=design_text))

    text = message.strip()
    docs_prefix = bool(text) and bool(DOCS_PREFIX_RE.match(text))
    docs_topic = _docs_topic(message) if docs_prefix else ""
    if not text and _archive_shape(staged):
        return result
    if not text and _design_commit_shape(staged):
        return result
    if not text and _blocked_request_shape(root, staged):
        return result

    message_id = _message_id(message)
    small = bool(SMALL_RE.match(text)) if text else False
    message_task = next((task for task in tasks if task.id == message_id), None) if message_id else None
    blocked_design = (
        message_task is not None
        and message_task.status == "blocked"
        and str(message_task.data.get("blocked_on", "")) == "design"
    )
    if blocked_design and text and not BLOCKED_REQUEST_MESSAGE_RE.match(text):
        result.issues.append(
            Issue("", "blocked design request must use the message 'T####: 设计变更请求'")
        )
    archive_commit = _archive_commit(message_id, staged) or (
        message_task is not None and message_task.status == "done"
    )

    if plan_path.is_file():
        plan_issues, revision = _validate_plan(plan_path, text=plan_text)
        result.issues.extend(plan_issues)
        if plan_staged:
            active = [task for task in tasks if task.status in {"doing", "review"}]
            if not docs_prefix and not active and not archive_commit:
                result.issues.append(Issue("docs/plans/plan.md", "plan can only change under an active task or archive"))
            head = _head_file(root, "docs/plans/plan.md")
            if head:
                old = PLAN_REVISION_RE.search(head)
                if old and revision is not None and revision <= int(old.group(1)):
                    result.issues.append(Issue("docs/plans/plan.md", "revision must increase"))
    history_path = root / "docs/plans/history.md"
    if history_path.is_file():
        history_staged = "docs/plans/history.md" in staged
        if history_staged:
            active = [task for task in tasks if task.status in {"doing", "review"}]
            if not any(task.kind == "archive" for task in active) and not archive_commit:
                result.issues.append(Issue("docs/plans/history.md", "history can only change under archive task"))
        history_text = _index_text(root, "docs/plans/history.md") if history_staged else None
        result.issues.extend(_validate_history(history_path, staged=history_staged, root=root, text=history_text))

    if text and not message_id and not small and not docs_prefix:
        result.issues.append(Issue("", "commit message must start with T####:, small: or docs:"))

    if docs_prefix:
        result.issues.extend(_validate_design_commit(root, staged, docs_topic, plan_text))
        return result

    if small:
        if len(staged) > 3:
            result.issues.append(Issue("", "small: commits allow at most 3 files"))
        for path in staged:
            if _is_truth_path(path):
                result.issues.append(Issue(path, "small: commits cannot touch truth documents"))
        return result

    active = [task for task in tasks if task.status in {"doing", "review"}]

    for path in staged:
        if path.startswith(".tasks/"):
            task = next((item for item in tasks if item.rel == path), None)
            if task is not None and task.status == "done":
                if _kind_only_addition(root, path):
                    continue
                result.issues.append(Issue(path, "done contract is immutable; open a new task"))
                continue
            if _archive_commit(message_id, staged) and path.startswith(f".tasks/{message_id}-"):
                continue

        if path in {"docs/plans/plan.md", "docs/plans/history.md"}:
            continue

        if archive_commit:
            result.issues.append(Issue(path, "archive commit may only touch plan, history and the done contract"))
            continue

        if message_task is not None:
            if message_task.status == "done":
                # Archive commit: history + plan + deleting the done contract.
                if not (history_path.is_file() and "docs/plans/history.md" in staged):
                    result.issues.append(Issue(path, "done task has no active scope; archive it"))
                continue
            if message_task.status not in {"doing", "review"}:
                if message_task.status == "blocked":
                    if str(message_task.data.get("blocked_on", "")) != "design":
                        result.issues.append(Issue(path, "blocked task is not a design request"))
                    elif BLOCKED_REQUEST_SECTION not in message_task.body:
                        result.issues.append(Issue(path, "design request section is missing"))
                    elif path != message_task.rel:
                        result.issues.append(
                            Issue(path, "blocked design request may only commit its contract")
                        )
                    continue
                result.issues.append(Issue(path, "commit task is not active"))
                continue
            scope = _as_list(message_task.data.get("scope")) + _as_list(message_task.data.get("also"))
            if message_task.rel == path or any(path_matches(pattern, path) for pattern in scope):
                continue
            result.issues.append(Issue(path, f"outside {message_task.id} scope"))
            continue

        matches = _tasks_for_path(tasks, path)
        if not matches:
            if not active:
                result.issues.append(Issue(path, "no active task covers this path"))
            else:
                result.issues.append(Issue(path, "outside every active task scope"))
    return result


def check_all(root: Path) -> GuardResult:
    """Validate the whole tracked workflow tree."""
    result = GuardResult()
    tasks = load_tasks(root)
    for task in tasks:
        result.issues.extend(_validate_task(task, strict_scope=True))
    plan_path = root / "docs/plans/plan.md"
    plan_text = plan_path.read_text(encoding="utf-8-sig") if plan_path.is_file() else ""
    if not plan_path.is_file():
        result.issues.append(Issue("docs/plans/plan.md", "missing plan"))
    else:
        plan_issues, _ = _validate_plan(plan_path)
        result.issues.extend(plan_issues)
    for design in sorted((root / "docs/designs").rglob("*.md")):
        if design.name == "README.md":
            continue
        result.issues.extend(_validate_design(design, root, plan_text))
    history_path = root / "docs/plans/history.md"
    if history_path.is_file():
        result.issues.extend(_validate_history(history_path, staged=False, root=root))
    else:
        result.issues.append(Issue("docs/plans/history.md", "missing history"))
    result.checked = [task.rel for task in tasks]
    return result


def render(result: GuardResult) -> str:
    lines = [issue.render() for issue in result.issues]
    return "\n".join(lines) if lines else "ok"


def as_json(result: GuardResult) -> str:
    return json.dumps(
        {
            "ok": result.ok,
            "checked": result.checked,
            "issues": [{"path": issue.path, "message": issue.message} for issue in result.issues],
        },
        ensure_ascii=False,
        indent=2,
    )
