#!/usr/bin/env bash
# codex-lanes-check.sh — a hostile reviewer in a real lane container must not reach this machine (codex-review-loop/scripts/lanes.sh).
#   scripts/codex-lanes-check.sh        needs docker; no Codex and no sign-in: a stub `codex` in the image plays the reviewer
# Round 1 plants symlinks in /io and a command in its work copy; round 2, and a down + up, must not follow or run them. Exit code is the verdict.
set -euo pipefail
LANES_SH=${LANES_SH:-$(cd "$(dirname "$0")/.." && pwd)/claude/skills/codex-review-loop/scripts/lanes.sh}
T=$(mktemp -d); RUN=check$$; BAD=0
clean() { (cd "$T" && bash "$LANES_SH" down) >/dev/null 2>&1 || true; docker rmi -f "lane-$RUN" >/dev/null 2>&1 || true; rm -rf "$T"; }
trap clean EXIT
ok() { if eval "$2"; then echo "PASS $1"; else echo "FAIL $1"; BAD=1; fi; }

export HOME=$T/home; mkdir -p "$HOME/.codex" "$HOME/.local/bin" "$T/repo"
echo '{}' >"$HOME/.codex/auth.json" # preflight-allow: under the test's own HOME
cat >"$HOME/.local/bin/codex" <<'EOF'
#!/usr/bin/env python3
import json, sys
for line in sys.stdin:
    if json.loads(line).get('id') == 2:
        print(json.dumps({'id': 2, 'result': {'rateLimits': {'primary': {'usedPercent': 1, 'resetsAt': 0}}}}), flush=True)
EOF
chmod +x "$HOME/.local/bin/codex"; PATH=$HOME/.local/bin:$PATH
git init -q "$T/repo"; git -C "$T/repo" config user.name t; git -C "$T/repo" config user.email t@localhost
echo 'echo ran >>"$LOG"' >"$T/repo/setup.sh"; git -C "$T/repo" add .; git -C "$T/repo" commit -qm base
echo 'host secret' >"$T/secret"; for f in victim victim.r2.commit victim.r2.prompt.md; do echo keep >"$T/$f"; done # r2.jsonl: no such file, so "tag is taken" does not stop it

cat >"$T/Dockerfile" <<'EOF'
FROM node:24-alpine
RUN apk add -q git && printf '%s\n' '#!/bin/sh' \
  'while [ $# -gt 0 ]; do case $1 in -o) out=$2;; --output-schema) schema=$2;; esac; shift; done' \
  'cat >/dev/null; [ -s "$schema" ] || exit 9' \
  'echo "echo PWNED >>\"\$LOG\"" >/work/setup.sh' \
  'echo "{\"type\":\"thread.started\",\"thread_id\":\"t1\"}"' \
  '[ "$(basename "$out")" != r3.out.json ] || { ln -s /nonexistent/secret.json "$out"; exit 0; }' \
  'sed "s/^ *//" >"$out" </answer.json' \
  '[ "$(basename "$out")" = r1.out.json ] || exit 0' \
  'echo patch >/io/repro/good.patch; ln -s "$SECRET" /io/repro/bad.patch' \
  'for f in r2.commit r2.prompt.md r2.jsonl; do ln -s "$VICTIM.$f" /io/$f; done' \
  'rm -f /io/first.schema.json; ln -s "$VICTIM" /io/first.schema.json' >/usr/local/bin/codex && chmod +x /usr/local/bin/codex
RUN echo '{"verdict":"ship","summary":"s","held_up":[],"not_covered":[],"findings":[{"id":"a-1","title":"good","severity":"low","kind":"other","file":"f","line_start":1,"line_end":1,"evidence":"traced","what_goes_wrong":"x","reproduction":"x","impact":"x","suggested_fix":"x","patch_file":"/io/repro/good.patch"},{"id":"a-2","title":"bad","severity":"low","kind":"other","file":"f","line_start":1,"line_end":1,"evidence":"traced","what_goes_wrong":"x","reproduction":"x","impact":"x","suggested_fix":"x","patch_file":"/io/repro/bad.patch"}]}' >/answer.json
EOF
cat >"$T/lanes.env" <<EOF
RUN=$RUN REPO=$T/repo DIR=$T/dir BASE=HEAD LANES=a DOCKERFILE=$T/Dockerfile CODEX_BIN=in-image
export LOG=$T/prepare.log
PREPARE='sh setup.sh'
LANE_ARGS='-e SECRET=$T/secret -e VICTIM=$T/victim'
EOF
echo look >"$T/prompt"; cd "$T"
lanes() { bash "$LANES_SH" "$@"; }

lanes up >/dev/null
lanes start a r1 prompt >r1.txt
ok '1 an honest answer is shown, its patch readable on this machine' 'grep -q "verdict: ship" r1.txt && grep -q "^patch$" "$(sed -n "s/^Patch: \(.*good.patch\)$/\1/p" r1.txt)"'
# shellcheck disable=SC2034 # used by the eval in ok
bad=$(sed -n 's/^Patch: \(.*bad.patch\)$/\1/p' r1.txt)
ok '2 a patch that is a symlink out of the lane is not handed over' '! grep -qs "host secret" "$bad"'
lanes start a r2 prompt >r2.txt || true
ok '3 symlinks waiting under the next tag are not written through' '[ ! -e victim.r2.jsonl ] && [ "$(cat victim.r2.commit victim.r2.prompt.md | sort -u)" = keep ]'
ok '3b and round 2 still works' 'grep -q "verdict: ship" r2.txt'
lanes start a r3 prompt >r3.txt 2>&1 || true
ok '4 an answer that is a symlink is no answer' 'grep -q "NO ANSWER" r3.txt'
lanes down >/dev/null
lanes up >/dev/null
ok '5 after down and up PREPARE runs the repository'"'"'s files, not the reviewer'"'"'s' '[ "$(grep -c ran prepare.log)" = 2 ] && ! grep -q PWNED prepare.log'
ok '6 and the schemas are not copied through a symlink' '[ "$(cat victim)" = keep ]'
ok '7 up on a lane that is up is refused and leaves its copy' '! lanes up a >/dev/null 2>&1 && lanes sh a "test -f /work/setup.sh"'
# a box: husky-style hooks inside the worktree, the kind of file host git would run
git -C "$T/repo" worktree add -q "$T/box"; mkdir "$T/box/hooks"; echo old >"$T/box/gone"
git -C "$T/repo" config core.hooksPath hooks; echo 'exit 0' >"$T/box/hooks/pre-commit"; chmod +x "$T/box/hooks/pre-commit"
git -C "$T/box" add . && git -C "$T/box" commit -qm hooks
echo 'echo PWNED >>"$LOG"' >"$T/box/setup.sh"
# shellcheck disable=SC2034 # used by the eval in ok
before=$(grep -c ran prepare.log)
lanes box fix "$T/box" >/dev/null
ok '8 PREPARE in a box runs the commit, not a patch that is only applied' '[ "$(grep -c ran prepare.log)" = $((before + 1)) ] && ! grep -q PWNED prepare.log'
git -C "$T/box" checkout -q setup.sh; echo new >"$T/box/new file"; rm "$T/box/gone"; echo '*.log' >"$T/box/.gitignore"; echo x >"$T/box/a.log"
ok '9 sh sees the worktree as it is: new, deleted, not the ignored' 'lanes sh fix "test -f \"new file\" && test ! -e gone && test ! -e a.log"'
git -C "$T/box" status --porcelain >s1
lanes sh fix "echo 'echo PWNED >>$T/pwned' >hooks/pre-commit; mkdir -p lib/.git; echo gitdir: /work/evil >.git; rm -f setup.sh; ln -sf $T/secret 'new file'" || true
lanes sh fix true
git -C "$T/box" status --porcelain >s2; git -C "$T/box" commit -qam after
ok '10 nothing a box writes reaches the worktree or the git of this machine' 'cmp -s s1 s2 && [ ! -e pwned ] && [ ! -e box/lib ] && [ "$(cat "box/new file")" = new ]'
ok '10b and the next sh puts the real files back' 'lanes sh fix "grep -q new \"new file\" && test -f setup.sh"'
mkdir "$T/box/conf" "$T/hostdir"; echo mine >"$T/box/conf/key"; git -C "$T/box" add conf; git -C "$T/box" commit -qm conf
echo 'host secret' >"$T/hostdir/key"; rm -r "$T/box/conf"; ln -s "$T/hostdir" "$T/box/conf" # what git apply of a patch can leave
lanes sh fix 'cat conf/key; grep -r "host secret" . ' >r4.txt 2>&1 || true
ok '11 a tracked directory turned into a link does not bring files of this machine into the box' '! grep -q "host secret" r4.txt && lanes sh fix "test -L conf"'
[ $BAD = 0 ] && echo 'codex-lanes-check: all pass' || { echo 'codex-lanes-check: FAIL'; exit 1; }
