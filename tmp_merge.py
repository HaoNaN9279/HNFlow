"""Restructure core skills: 12 authoring skills -> group-authoring / flow-authoring with references."""
import pathlib
import re

base = pathlib.Path('capability-groups/core')
skills = base / 'skills'

group_map = {
    'custom-group': ('group', '能力组骨架'),
    'custom-agent': ('agent', 'Agent 定义'),
    'custom-command': ('command', '命令定义'),
    'custom-rule': ('rule', '规则定义'),
    'custom-skill': ('skill', '技能定义'),
    'custom-tool': ('tool', '工具包定义'),
    'custom-mcp': ('mcp', 'MCP 工具包定义'),
}
flow_map = {
    'flow-intake': ('intake', '需求采集'),
    'flow-boundary': ('boundary', '边界拆分'),
    'flow-author': ('author', '流程定义'),
    'flow-capability': ('capability', '配套能力组'),
    'flow-review': ('review', '流程自查'),
}


def body(path):
    text = path.read_text(encoding='utf-8-sig')
    if text.startswith('---'):
        end = text.find('\n---', 3)
        text = text[end + 4 :]
    return text.lstrip('\n')


def rewrite(text, target_dir, name_map):
    for old, (slug, _title) in name_map.items():
        text = text.replace('`%s`' % old, '`%s`（references/%s.md）' % (target_dir, slug))
        text = re.sub(r'(?<![`\w-])%s(?![`\w-])' % re.escape(old), '`%s`' % target_dir, text)
    return text


def emit(dest, title, text, target_dir, name_map):
    dest.parent.mkdir(parents=True, exist_ok=True)
    header = '# %s\n\n> 由 `%s` 技能按需加载的细节参考。\n\n' % (title, target_dir)
    dest.write_text(header + rewrite(text, target_dir, name_map).rstrip() + '\n', encoding='utf-8')
    print('wrote', dest)


for old, (slug, title) in group_map.items():
    src = skills / old / 'SKILL.md'
    emit(skills / 'group-authoring' / 'references' / (slug + '.md'), title, body(src), 'group-authoring', group_map)

for old, (slug, title) in flow_map.items():
    src = skills / old / 'SKILL.md'
    emit(skills / 'flow-authoring' / 'references' / (slug + '.md'), title, body(src), 'flow-authoring', flow_map)

emit(skills / 'flow-authoring' / 'references' / 'schema.md', '流程定义 schema', body(base / 'references' / 'hnflow-v2.md'), 'flow-authoring', flow_map)
emit(skills / 'group-authoring' / 'references' / 'authoring-rules.md', '能力组制作规则', body(base / 'rules' / 'group-authoring.md'), 'group-authoring', group_map)
emit(skills / 'flow-authoring' / 'references' / 'forge-rules.md', '流程制作规则', body(base / 'rules' / 'hnflow-forge.md'), 'flow-authoring', flow_map)
