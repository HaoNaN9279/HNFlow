"""Core ships the group and flow authoring content and is always loaded."""

from __future__ import annotations

from pathlib import Path

from hnflow_stack.loader import load_group
from hnflow_stack.model import GroupRef
from hnflow_stack.project import init_stack
from hnflow_stack.resolve import MODE_CAPABILITIES, resolve_project

REPO = Path(__file__).resolve().parents[1]

AUTHORING_SKILLS = {
    "capability-authoring",
    "design-review",
    "flow-authoring",
    "git-master",
    "git-policy",
    "git-workflow",
    "grep-app",
    "group-authoring",
    "markitdown",
    "mermaid-diagrams",
    "task-loop",
    "to-html",
}


def test_core_ships_the_authoring_content() -> None:
    group = load_group(REPO, "core")
    assert group.version == ""
    assert group.root.name == "core"
    skills = {path.name for path in (group.root / "skills").iterdir()}
    assert skills == AUTHORING_SKILLS
    assert (group.root / "skills/group-authoring/references/group.md").is_file()
    assert (group.root / "skills/group-authoring/references/rule.md").is_file()
    assert (group.root / "skills/flow-authoring/references/author.md").is_file()
    assert (group.root / "skills/flow-authoring/references/schema.md").is_file()
    assert (group.root / "agents/hephaestus.md").is_file()
    assert (group.root / "agents/metis.md").is_file()
    assert not (group.root / "agents/daedalus.md").exists()
    assert (group.root / "agents/athena.md").is_file()
    assert (group.root / "agents/argus.md").is_file()
    assert not (group.root / "agents/hermes.md").exists()
    assert (group.root / "rules/project-protocol.md").is_file()
    assert (group.root / "references/project-truth.md").is_file()
    assert (group.root / "skills/design-review/SKILL.md").is_file()
    assert (group.root / "skills/task-loop/SKILL.md").is_file()
    assert (group.root / "skills/grep-app/SKILL.md").is_file()
    assert (group.root / "skills/capability-authoring/SKILL.md").is_file()
    assert not (group.root / "rules/group-authoring.md").exists()
    assert not (group.root / "rules/hnflow-forge.md").exists()
    assert (group.root / "commands/group-new.md").is_file()
    assert (group.root / "commands/flow-new.md").is_file()
    assert not (group.root / "commands/flow-check.md").exists()
    assert not (group.root / "commands/group-validate.md").exists()
    assert not (REPO / "capability-groups/domain/group-forge").exists()
    assert not (REPO / "capability-groups/domain/hnflow-forge").exists()


def test_core_loads_the_authoring_content_without_a_group(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    init_stack(project, GroupRef("core"))

    plan = resolve_project(REPO, project, mode=MODE_CAPABILITIES)
    assert plan.active is True
    assert plan.core is not None and plan.core.name == "core"
    assert plan.groups == []
    assert set(plan.agents) == {"Athena", "Metis", "Hephaestus", "Argus"}
    assert set(plan.commands) == {"group-new", "flow-new"}
    assert {skill.name for skill in plan.skills} == AUTHORING_SKILLS
    rules = {rule.name: rule for rule in plan.rules}
    assert set(rules) == {"global", "project-protocol"}
    assert all(rule.on_demand is False for rule in rules.values())


def test_athena_and_metis_share_the_intent_gate() -> None:
    agents = REPO / "capability-groups" / "core" / "agents"
    athena = (agents / "athena.md").read_text(encoding="utf-8")
    metis = (agents / "metis.md").read_text(encoding="utf-8")

    assert "每轮先判断意图" in athena
    assert "每轮先判断意图" in metis
    assert "第 1–3 类不改" in athena
    assert "第 4 类下直接动手" in athena
    assert "第 1–3 类不进入本节" in athena
    assert "交 Hephaestus" in athena


def test_foreground_agents_declare_their_interaction() -> None:
    agents = REPO / "capability-groups" / "core" / "agents"
    for name in ("athena", "metis", "hephaestus"):
        text = (agents / f"{name}.md").read_text(encoding="utf-8")
        assert "interaction: foreground" in text


def test_argus_is_a_review_subagent() -> None:
    root = REPO / "capability-groups" / "core"
    argus = (root / "agents" / "argus.md").read_text(encoding="utf-8")
    assert "mode: subagent" in argus
    assert ".tasks/T####.review.json" in argus
    for verdict in ("PASS", "FAIL(code)", "FAIL(design)", "CONCERN(design)"):
        assert verdict in argus

    hephaestus = (root / "agents" / "hephaestus.md").read_text(encoding="utf-8")
    assert "agents/argus.md" in hephaestus
    assert ".tasks/T####.review.json" in hephaestus
    skill = (root / "skills" / "task-loop" / "SKILL.md").read_text(encoding="utf-8")
    assert "agents/argus.md" in skill
    assert ".tasks/T####.review.json" in skill


def test_task_loop_keeps_the_default_path_short() -> None:
    skill = REPO / "capability-groups" / "core" / "skills" / "task-loop" / "SKILL.md"
    advanced = (
        REPO / "capability-groups" / "core" / "references" / "task-loop-advanced.md"
    )
    protocol = REPO / "capability-groups" / "core" / "rules" / "project-protocol.md"

    assert len(skill.read_text(encoding="utf-8").splitlines()) <= 45
    advanced_text = advanced.read_text(encoding="utf-8")
    assert "auto_done" in advanced_text
    assert "blocked_on: design" in advanced_text
    assert "冻结点" in advanced_text
    assert "hnflow-stack brief" in protocol.read_text(encoding="utf-8")
