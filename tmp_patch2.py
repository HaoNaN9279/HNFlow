import pathlib
import re

base = pathlib.Path('capability-groups/core/skills')

def patch(path, subs):
    p = pathlib.Path(path)
    text = p.read_text(encoding='utf-8-sig')
    for old, new in subs:
        if old not in text:
            print('MISS', path, old[:40])
        text = text.replace(old, new)
    p.write_text(text, encoding='utf-8')
    print('patched', path)

patch(base / 'group-authoring/references/group.md', [
    ('本技能负责组这一层；组内具体内容分别由 `group-authoring`（references/rule.md）、`group-authoring`（references/agent.md）、`group-authoring`（references/command.md）、`group-authoring`（references/skill.md）、`group-authoring`（references/tool.md）、`group-authoring`（references/mcp.md） 负责。',
     '本文负责组这一层；组内六类内容见同目录 `rule.md`、`agent.md`、`command.md`、`skill.md`、`tool.md`、`mcp.md`。'),
    ('见对应 custom-* 技能', '见对应 references 文件'),
])
patch(base / 'group-authoring/references/authoring-rules.md', [
    ('能力组制作内容（本规则与 `custom-*` 技能）住在 Core', '能力组制作内容（`group-authoring` 技能）住在 Core'),
])
patch(base / 'flow-authoring/references/capability.md', [
    ('加载 `capability-core-custom-*` 技能（同在 Core，随常驻加载）', '加载 `group-authoring` 技能（同在 Core，随常驻加载）'),
])
