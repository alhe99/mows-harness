"""replay.py <bugs.tsv> [--root DIR] [--only ID,...]: plants each known bug again and runs its tests.

Columns, tab separated, with a header: id, file, find, replace, command. `find` must occur exactly once in
the file; write \\n and \\t for a line break or a tab. Each command first has to pass on the clean code, so
that a stopped container does not look like a caught bug. One line per bug: caught, SURVIVED (the tests stayed
green) or MOVED (the code changed: plant it again by hand, do not count it as caught). Exits 1 unless all are
caught. Needs a clean checkout, and restores every file. With containers, run it on the host and let the
commands be `bash <path>/lanes.sh sh <box> ...`, which copies the planted bug in; `docker exec` would not."""
import argparse, csv, shlex, subprocess, sys
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument('bugs')
parser.add_argument('--root', default='.')
parser.add_argument('--only', default='')
parser.add_argument('--timeout', type=int, default=600)
args = parser.parse_args()
root, only = Path(args.root).resolve(), set(filter(None, args.only.split(',')))


def green(command):
    try:
        return not subprocess.run(shlex.split(command), cwd=root, capture_output=True, timeout=args.timeout).returncode
    except subprocess.TimeoutExpired:
        return False


def plain(text):
    return text.replace('\\n', '\n').replace('\\t', '\t')


git = subprocess.run(['git', 'status', '--porcelain', '-uno'], cwd=root, capture_output=True, text=True)
if git.returncode or git.stdout.strip():
    sys.exit('not a clean git checkout: ' + (git.stderr or git.stdout))
with open(args.bugs) as file:
    rows = [r for r in csv.DictReader(file, delimiter='\t', quoting=csv.QUOTE_NONE) if not only or r['id'] in only]
for command in dict.fromkeys(r['command'] for r in rows):
    if not green(command):
        sys.exit(f'red on the clean code: {command}')
missed = 0
for row in rows:
    path = root / row['file']
    source = path.read_text() if path.exists() else ''
    if source.count(plain(row['find'])) != 1:
        result = 'MOVED'
    else:
        try:
            path.write_text(source.replace(plain(row['find']), plain(row['replace'])))
            result = 'SURVIVED' if green(row['command']) else 'caught'
        finally:
            path.write_text(source)
    missed += result != 'caught'
    print(row['id'], result, flush=True)
sys.exit(bool(missed))
