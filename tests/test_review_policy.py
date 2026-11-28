"""审核策略提示词的机械检查（ADR-0018 / T0023）。"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def test_agents_project_policy() -> None:
    text = read("AGENTS.md")
    for phrase in (
        "code_review: skip",
        "auto_done_refactor: false",
        "hnflow-stack brief",
        "capability-groups/core/rules/project-protocol.md",
        "capability-groups/core/skills/task-loop/SKILL.md",
    ):
        assert phrase in text, phrase


def test_protocol_route_and_downstream() -> None:
    text = read("capability-groups/core/rules/project-protocol.md")
    for phrase in (
        "code_review",
        "下游依赖",
        "task=T0023",
        'grep -rl "depends_on:.*$task" .tasks/',
        "user_surface",
        "批量",
        "验收只归档",
        "docs/designs/review-policy.md` §4",
    ):
        assert phrase in text, phrase
    assert "验收后提交" not in text


def test_six_conditions_in_prompts() -> None:
    text = read("capability-groups/core/agents/hephaestus.md")
    for phrase in (
        "不改行为、公开 API、CLI/UI、配置、依赖或迁移",
        "user_surface: false",
        "测试覆盖",
        "独立复核",
        "项目开关或用户授权",
        "accepted_by: policy:refactor",
    ):
        assert phrase in text, phrase

    advanced = read("capability-groups/core/references/task-loop-advanced.md")
    for phrase in (
        "不改行为",
        "公开 API",
        "测试覆盖且未削弱",
        "独立复核",
        "项目开关或用户授权",
        "accepted_by: policy:refactor",
    ):
        assert phrase in advanced, phrase


def test_batch_and_diff_route_are_written() -> None:
    design = read("docs/designs/review-policy.md")
    for phrase in (
        "code_review: skip",
        "user_surface",
        "change_kind",
        "diff",
        "里程碑",
        "验收只归档",
        "不替代人验",
        "auto_done",
    ):
        assert phrase in design, phrase

    task_loop = read("capability-groups/core/skills/task-loop/SKILL.md")
    for phrase in ("里程碑批量", "验收只归档", "diff", "批量复核", "逐 task", "L 任务", "40k token", "600 行", "复核批次", "独立复核", "不立刻开 subagent", "写清为什么不修"):
        assert phrase in task_loop, phrase
    assert "每个 task 新开" not in task_loop

    hephaestus = read("capability-groups/core/agents/hephaestus.md")
    for phrase in ("批量复核", "40k token", "逐 task", "L 单审"):
        assert phrase in hephaestus, phrase
    assert "每个 task 新开" not in hephaestus


def test_design_change_flow_is_written() -> None:
    task_loop = read("capability-groups/core/skills/task-loop/SKILL.md")
    advanced = read("capability-groups/core/references/task-loop-advanced.md")
    hephaestus = read("capability-groups/core/agents/hephaestus.md")
    metis = read("capability-groups/core/agents/metis.md")
    policy = read("docs/designs/review-policy.md")

    for text in (task_loop, advanced, hephaestus):
        assert "FAIL(design)" in text
    assert "blocked_on: design" in advanced
    assert "## 设计变更请求" in task_loop
    assert "设计变更请求" in metis
    assert "FAIL(design)" in policy
    assert "设计变更请求" in policy


def test_no_absolute_done_or_card_claim() -> None:
    assert "done 永远是人的决定" not in read("capability-groups/core/references/project-truth.md")
    assert "不把 diff 甩给人" not in read("capability-groups/core/references/project-truth.md")

    readme = read("plugins/dsh/README.md")
    assert "验收只看一张评审卡" not in readme
    assert "done 由人决定后由 Agent 记录" not in readme

    task_loop = read("capability-groups/core/skills/task-loop/SKILL.md")
    assert "按五条挑问题" not in task_loop
