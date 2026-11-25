import pathlib, re

base = pathlib.Path('capability-groups/core')
total = 0
for p in sorted(base.glob('skills/*/SKILL.md')):
    text = p.read_text(encoding='utf-8-sig')
    m = re.search(r'^description:\s*(.+)$', text, re.M)
    desc = m.group(1).strip() if m else ''
    total += len(desc)
    print(p.parent.name, len(desc))
print('skills', len(list(base.glob('skills/*/SKILL.md'))), 'index chars', total)

rules = [p for p in base.glob('rules/*.md')]
on = 0
for p in rules:
    text = p.read_text(encoding='utf-8-sig')
    on_demand = re.search(r'^on_demand:\s*(true|false)', text, re.M)
    size = len(text.encode('utf-8'))
    if not on_demand or on_demand.group(1) == 'false':
        on += size
    print('rule', p.name, size, 'on_demand', on_demand.group(1) if on_demand else 'false')
print('resident bytes', on, 'rules', len(rules))
print('commands', [p.name for p in base.glob('commands/*.md')])
