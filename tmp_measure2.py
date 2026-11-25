import json
import subprocess
import sys

out = subprocess.run(
    [str('.venv/Scripts/python.exe'), '-m', 'hnflow_stack.cli', '--repo', '.', '--project', '.', 'resolve', '--json', '--mode', 'capabilities'],
    capture_output=True,
)
if out.returncode != 0:
    # fall back to the console script
    out = subprocess.run(
        ['hnflow-stack', '--repo', '.', '--project', '.', 'resolve', '--json', '--mode', 'capabilities'],
        capture_output=True,
    )
data = json.loads(out.stdout.decode('utf-8'))
total = 0
for skill in data['skills']:
    total += len(skill.get('description', ''))
    print(skill['name'], len(skill.get('description', '')))
print('skills', len(data['skills']), 'index chars', total)
rules = data['rules']
resident = 0
for rule in rules:
    print('rule', rule['name'], 'on_demand', rule['on_demand'])
print('commands', sorted(data['commands']))
print('warnings', data['warnings'])
