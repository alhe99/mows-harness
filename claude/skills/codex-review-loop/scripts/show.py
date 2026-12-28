"""show.py <io dir> <tag>: a reviewer's answer as Markdown, or the reason there is none.
show.py <dir> status <lane>...: every lane's last verdict, and whether all agree on the synced commit."""
import json, sys
from pathlib import Path

ROOT = Path(sys.argv[1])


def answer(io, tag):
    try:
        return json.loads((io / f'{tag}.out.json').read_text()), None
    except (OSError, ValueError):
        last = (io / f'{tag}.jsonl').read_text().splitlines()[-40:]
        why = [line for line in last if '"error"' in line or 'turn.failed' in line]
        text = why[-1] if why else 'no error recorded: still running, or read the end of the .jsonl'
        kind = 'REFUSED' if 'flagged for' in text else 'LIMIT' if 'limit' in text.lower() else 'NO ANSWER'
        return None, f'{kind}: {text[:500]}'


def show(io, tag):
    said, why = answer(io, tag)
    if not said: raise SystemExit(why)
    print(f"commit: {(io / f'{tag}.commit').read_text().strip()[:12]}\nverdict: {said['verdict']}\n\n{said['summary']}")
    for a in said.get('answers', []):
        print(f"\n- {a['id']}: {a['status']} ({a['evidence']}). {a['note']}")
    for f in said.get('findings', []) + said.get('new_findings', []):
        patch = str(io) + f['patch_file'].removeprefix('/io') if f['patch_file'] else 'none'
        print(f"\n## {f['id']} [{f['severity']}, {f['kind']}, {f['evidence']}] {f['title']}\n"
              f"{f['file']}:{f['line_start']}-{f['line_end']}\n\nWhat goes wrong: {f['what_goes_wrong']}\n\n"
              f"Reproduction: {f['reproduction']}\n\nImpact: {f['impact']}\n\n"
              f"Suggested fix: {f['suggested_fix']}\n\nPatch: {patch}")
    for title, key in (('Held up', 'held_up'), ('Not covered', 'not_covered')):
        if said.get(key): print(f'\n{title}:\n' + '\n'.join(f'- {x}' for x in said[key]))


def status(lanes):
    commits, missing = set(), []
    for lane in lanes:
        io = ROOT / lane / 'io'
        runs = sorted(io.glob('*.commit'), key=lambda p: p.stat().st_mtime)
        if not runs:
            print(f'{lane}: not started'); missing.append(lane); continue
        tag, commit = runs[-1].stem, runs[-1].read_text().strip()
        said, why = answer(io, tag)
        verdict = said['verdict'] if said else why[:80]
        print(f'{lane}: {verdict} at {commit[:12]} ({tag})'); commits.add(commit)
        if verdict not in ('agree', 'ship'): missing.append(lane)
    synced = (ROOT / 'commit').read_text().strip()
    if missing: print('NOT YET: ' + ', '.join(missing))
    if commits - {synced}: print(f'NOT YET: some verdicts are not about the synced commit {synced[:12]}')
    if not missing and commits == {synced}: print(f'ALL AGREE at {synced}')


show(ROOT, sys.argv[2]) if sys.argv[2] != 'status' else status(sys.argv[3:])
