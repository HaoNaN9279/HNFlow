import pathlib

cmd = pathlib.Path('capability-groups/core/commands')
pairs = {
    'flow-new.md': [
        ('（技能 `flow-intake`）', '（`flow-authoring`，references/intake.md）'),
        ('（技能 `flow-boundary`）', '（`flow-authoring`，references/boundary.md）'),
        ('（技能 `flow-author`）', '（`flow-authoring`，references/author.md）'),
        ('（技能 `flow-capability`）', '（`flow-authoring`，references/capability.md）'),
        ('（技能 `flow-review`）', '（`flow-authoring`，references/review.md）'),
    ],
    'group-new.md': [('加载 `custom-group` 技能', '加载 `group-authoring` 技能')],
}
for name, subs in pairs.items():
    p = cmd / name
    text = p.read_text(encoding='utf-8-sig')
    for old, new in subs:
        if old not in text:
            print('MISS', name, old)
        text = text.replace(old, new)
    p.write_text(text, encoding='utf-8')
    print('patched', name)
