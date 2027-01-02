#!/usr/bin/env bash
# Sealed containers in which Codex reviews throwaway copies of a repository.
#
#   bash lanes.sh <command>          settings come from ./lanes.env, or the file named by LANES_ENV
#
#   limits                 Codex usage: percent and reset time of the 5-hour and the weekly window
#   up [lane...]           build the image, start the proxy and a container per lane (default: all in LANES);
#                          again with a new name to add a lane, or after down to go on where it stopped
#   check                  prove the lanes are sealed and that GATE is green on the unchanged code
#   start <lane> <tag> <prompt-file>
#                          first run of a lane, or its next round; resets its copy, blocks until done
#   show <lane> <tag>      the answer as Markdown (or why there is none)
#   status                 last verdict and commit of every lane, and whether all agree on the synced commit
#   sync <ref>             put every lane on a new commit of the repository
#   box <name> <dir>       a container without Codex for a worktree of yours: run reviewers' patches there. It works on a
#                          copy, which every sh brings up to date; nothing it writes comes back
#   sh <name> <command>    run a command in a lane or box
#   down                   remove containers, network and the copies of the Codex sign-in; keep reports
set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PATH=$PATH:$HOME/.local/bin
ENV_FILE=${LANES_ENV:-lanes.env}
die() { echo "lanes: $*" >&2; exit 1; }

[ "${1:-help}" = help ] && { awk 'NR > 3 { if (!/^#/) exit; print substr($0, 3) }' "${BASH_SOURCE[0]}"; exit 0; }

# shellcheck source=/dev/null
if [ -f "$ENV_FILE" ]; then . "$ENV_FILE"; elif [ "$1" != limits ]; then die "no $ENV_FILE (copy lanes.env.example)"; fi
RUN=${RUN:-review} MODEL=${MODEL:-gpt-6.3-astra} EFFORT=${EFFORT:-medium}
MEMORY=${MEMORY:-4g} CPUS=${CPUS:-2} STOP_AT=${STOP_AT:-75} LANES=${LANES:-} LANE_ARGS=${LANE_ARGS:-}
PRE=lane-$RUN NET=lane-$RUN
if [ "$1" != limits ]; then : "${REPO:?}" "${DIR:?}" "${BASE:?}" "${LANES:?}" "${DOCKERFILE:?}"; fi

# Portable realpath: resolves symlinks when the path exists, normalizes otherwise (BSD realpath lacks -m).
abs_path() { python3 -I -c 'import os, sys; print(os.path.realpath(sys.argv[1]))' "$1"; }

# The Linux binary behind the `codex` command, so that a Linux image needs no Codex of its own.
codex_binary() {
  local want cmd found
  want=$(codex --version 2>/dev/null) || return 1
  cmd=$(command -v codex 2>/dev/null) || return 1
  while read -r found; do
    [ "$(head -c4 "$found" 2>/dev/null | tail -c3)" = ELF ] || continue
    [ "$("$found" --version 2>/dev/null)" = "$want" ] || continue
    abs_path "$found"; return 0
  done < <(find -L "$(dirname "$(dirname "$(abs_path "$cmd")")")" ~/.codex/packages \
    -type f -path '*/bin/codex' -perm -u+x 2>/dev/null)
  return 1
}

image_has_codex() {
  docker run --rm --user "$(id -u):$(id -g)" "$PRE" sh -c 'command -v codex >/dev/null 2>&1'
}

lane() { case " $LANES " in *" $1 "*) ;; *) die "no lane '$1' in LANES ($LANES)" ;; esac; }

# A lane writes to its work, home and io, and a link planted there would lead this machine astray. So nothing is written or read
# there by name: what this machine keeps (prompts, answers, patches) is in log, which no container sees.
# A reviewer can change .git/config and hooks in its copy, so once it has run, git runs only in its container.
in_lane() { docker start "$PRE-$1" >/dev/null; docker exec "$PRE-$1" sh -ec "$2"; }

limits() {
  python3 -I - <<'PY'
import datetime, json, select, subprocess, time
p = subprocess.Popen(['codex', 'app-server'], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                     stderr=subprocess.DEVNULL, text=True)
def say(o): p.stdin.write(json.dumps(o) + '\n'); p.stdin.flush()
say({'id': 1, 'method': 'initialize', 'params': {'clientInfo': {'name': 'lanes', 'version': '1'}}})
say({'method': 'initialized'}); say({'id': 2, 'method': 'account/rateLimits/read'})
end, answer = time.time() + 20, None
while time.time() < end and answer is None:
    if select.select([p.stdout], [], [], 1)[0]:
        line = p.stdout.readline()
        if not line: break
        m = json.loads(line)
        if m.get('id') == 2: answer = m
p.kill()
if not answer or 'result' not in answer: raise SystemExit('unknown: Codex did not answer')
limits = answer['result']['rateLimits']
for name in ('primary', 'secondary'):
    w = limits.get(name)
    if not w: continue
    hours = (w.get('windowDurationMins') or 0) / 60
    reset = datetime.datetime.fromtimestamp(w['resetsAt']).astimezone().strftime('%a %d %b %H:%M %Z')
    print(f"{name} {w['usedPercent']}% of the {hours:g}-hour window, resets {reset}")
PY
}

# The commits under review and nothing else of the repository; lanes see it read-only.
mirror() {
  [ -d "$DIR/mirror" ] || git init -q --bare "$DIR/mirror"
  local ref; ref=$(git -C "$REPO" rev-parse --verify "$1^{commit}")
  git -C "$DIR/mirror" fetch -q --force "$REPO" "$ref:refs/heads/review"
  git -C "$DIR/mirror" symbolic-ref HEAD refs/heads/review
  echo "$ref" >"$DIR/commit"
}

ensure_image() {
  [ -f "$DOCKERFILE" ] || die "no Dockerfile at $DOCKERFILE (copy scripts/Dockerfile.example)"
  mkdir -p "$DIR"; [ -s "$DIR/commit" ] || mirror "$BASE"
  # From stdin, so that no directory is sent along: DIR holds copies of the sign-in.
  docker build -q -t "$PRE" - <"$DOCKERFILE" >/dev/null
}

base() {
  # --internal: no way out except through the proxy, which only knows the hosts in ALLOW.
  docker network create --internal --label "lanes=$RUN" "$NET" >/dev/null
  docker run -d --name "$PRE-proxy" --label "lanes=$RUN" --user 1000 --memory 128m --cap-drop ALL \
    -v "$HERE/proxy.mjs:/proxy.mjs:ro" -e "ALLOW=${ALLOW:-openai.com chatgpt.com}" \
    node:24-alpine node /proxy.mjs >/dev/null
  docker network connect --alias proxy "$NET" "$PRE-proxy"
}

# contain <name> <dir> [docker run options]
contain() {
  local name=$1 dir=$2; shift 2
  # PREPARE runs here, on this machine: dependencies a sealed container cannot download, a database.
  if [ -n "${PREPARE:-}" ]; then (cd "$dir" && LANE=$name NET=$NET RUN=$RUN REPO=$REPO bash -ec "$PREPARE"); fi
  local no_proxy="localhost,127.0.0.1${NO_PROXY_HOSTS:+,$NO_PROXY_HOSTS}"
  # shellcheck disable=SC2086
  docker run -d --name "$PRE-$name" --label "lanes=$RUN" --network "$NET" --init \
    --user "$(id -u):$(id -g)" --memory "$MEMORY" --cpus "$CPUS" --pids-limit 1500 \
    --cap-drop ALL --security-opt no-new-privileges -e HOME=/tmp -v "$dir:/work" -w /work "$@" \
    -e "NO_PROXY=${no_proxy//\{lane\}/$name}" ${LANE_ARGS//\{lane\}/$name} "$PRE" sleep infinity >/dev/null
}

up() {
  case "$(abs_path "$DIR")/" in "$(abs_path "$REPO")"/*) die "DIR must be outside REPO" ;; esac
  [ -f ~/.codex/auth.json ] || die "Codex is not signed in on this machine"
  local has_proxy=0 bin root l d
  local codex_args=()
  if [ -n "${CODEX_BIN:-}" ] && [ "$CODEX_BIN" != in-image ]; then
    bin=$(abs_path "$CODEX_BIN")
    [ -x "$bin" ] || die "CODEX_BIN='$CODEX_BIN' is not an executable file"
    root=$(dirname "$(dirname "$bin")")
    codex_args=(-v "$root:/codex:ro" -e "CODEX=/codex/${bin#"$root"/}")
  fi
  if docker container inspect "$PRE-proxy" >/dev/null 2>&1; then
    has_proxy=1
  else
    ensure_image
  fi
  if [ "${#codex_args[@]}" -eq 0 ]; then
    if [ "${CODEX_BIN:-}" = in-image ]; then
      image_has_codex || die "CODEX_BIN=in-image, but 'codex' is not on PATH in image '$PRE'; uncomment 'RUN npm install -g @openai/codex' in your Dockerfile (see scripts/Dockerfile.example) and run up again"
      codex_args=(-e CODEX=codex)
    elif [ "$(uname -s)" = Linux ] && bin=$(codex_binary); then
      root=$(dirname "$(dirname "$bin")")
      codex_args=(-v "$root:/codex:ro" -e "CODEX=/codex/${bin#"$root"/}")
    elif image_has_codex; then
      codex_args=(-e CODEX=codex)
    elif [ "$(uname -s)" != Linux ]; then
      die "on $(uname -s), host Codex binaries cannot run in Linux containers and 'codex' is not installed in image '$PRE'; uncomment 'RUN npm install -g @openai/codex' in your Dockerfile (see scripts/Dockerfile.example) and set CODEX_BIN=in-image"
    else
      die "no Linux ELF codex binary found on host and 'codex' is not installed in image '$PRE'; set CODEX_BIN=/path/to/codex, or uncomment 'RUN npm install -g @openai/codex' in your Dockerfile and set CODEX_BIN=in-image"
    fi
  fi
  [ "$has_proxy" -eq 1 ] || base
  # shellcheck disable=SC2048
  for l in ${*:-$LANES}; do
    lane "$l"; d=$DIR/$l
    ! docker container inspect "$PRE-$l" >/dev/null 2>&1 || die "'$l' is already up"
    # After a down, a lane goes on with its thread and its reports, but on a new copy: PREPARE runs in it on this machine,
    # and must not run what a reviewer left there.
    rm -rf "$d/work"
    mkdir -p "$d/home" "$d/log/repro"; chmod 700 "$d/home"
    [ -d "$d/io" ] || mkdir -p "$d/io/repro"
    git clone -q --no-hardlinks "$DIR/mirror" "$d/work"
    git -C "$d/work" remote remove origin
    git -C "$d/work" checkout -q --detach
    git -C "$d/work" config user.name reviewer; git -C "$d/work" config user.email reviewer@localhost
    install -m 600 ~/.codex/auth.json "$d/home/auth.json" # preflight-allow: under DIR, not a home path
    contain "$l" "$d/work" -v "$d/home:/codex-home" -v "$d/io:/io" -v "$DIR/mirror:/mirror:ro" \
      -v "$HERE/first.schema.json:/schema/first.json:ro" -v "$HERE/next.schema.json:/schema/next.json:ro" \
      "${codex_args[@]}" -e CODEX_HOME=/codex-home \
      -e HTTPS_PROXY=http://proxy:3128 -e HTTP_PROXY=http://proxy:3128
    echo "$l up at $(cut -c1-12 "$DIR/commit")"
  done
}

box() {
  [ -d "${2:-}" ] || die "usage: box <name> <dir>"
  case " $LANES proxy " in *" $1 "*) die "'$1' is taken" ;; esac
  docker container inspect "$PRE-proxy" >/dev/null 2>&1 || die "run up first"
  local dir b=$DIR/.boxes/$1; dir=$(abs_path "$2")
  git -C "$dir" rev-parse -q --verify HEAD >/dev/null || die "$dir is not a git worktree"
  ! docker container inspect "$PRE-$1" >/dev/null 2>&1 || die "'$1' is already up"
  # Reviewers' patches run in a box, so it never sees $dir: git there obeys hooks and settings that code in the box could write.
  # It gets a copy, made from the commit so that PREPARE does not meet a patch that is only applied; sh brings the rest over.
  rm -rf "$b"; mkdir -p "$b/work"; echo "$dir" >"$b/dir"
  git -C "$dir" archive HEAD | tar -xf - -C "$b/work"
  contain "$1" "$b/work"
  git -C "$dir" ls-tree -rz --name-only HEAD | docker exec -i "$PRE-$1" sh -c 'cat >/tmp/.synced'
  echo "$PRE-$1: edit and use git in $2 on this machine, run code with: sh $1 '<command>' (what it writes stays in the box)"
}

# The files of a box's directory as they are now, ignored ones left out. Unpacked inside, where a planted link leads nowhere.
fill_box() {
  local dir; dir=$(cat "$DIR/.boxes/$1/dir"); docker start "$PRE-$1" >/dev/null
  git -C "$dir" ls-files -coz --exclude-standard | docker exec -i "$PRE-$1" sh -ec \
    'cat >/tmp/.new; [ ! -s /tmp/.synced ] || xargs -0 rm -f -- </tmp/.synced; mv /tmp/.new /tmp/.synced'
  git -C "$dir" ls-files -coz --exclude-standard | python3 -I -c '
import os, sys, tarfile
os.chdir(sys.argv[1]); root = os.path.realpath(b".")
with tarfile.open(fileobj=sys.stdout.buffer, mode="w|") as tar:
    for name in sorted(set(filter(None, sys.stdin.buffer.read().split(b"\0")))):
        parent = os.path.dirname(name) # a patch may have made it a link to somewhere else on this machine
        if os.path.lexists(name) and os.path.realpath(parent or b".") == os.path.join(root, parent).rstrip(b"/"):
            tar.add(os.fsdecode(name), recursive=False)
' "$dir" | docker exec -i "$PRE-$1" tar -xof - -C /work
}

check() {
  local l=${LANES%% *} u
  # shellcheck disable=SC2016
  in_lane "$l" '"$CODEX" --version; command -v curl git >/dev/null' || die "the image needs codex, curl and git"
  in_lane "$l" 'curl -sS -m 10 -o /dev/null https://chatgpt.com/' || die "the model cannot be reached"
  for u in https://github.com https://example.com "--noproxy * http://1.1.1.1"; do # preflight-allow: public address, must not answer
    ! in_lane "$l" "set -f; curl -sS -m 5 -o /dev/null $u" 2>/dev/null || die "NOT sealed: $u answers"
  done
  echo "sealed: only the model can be reached"
  [ -z "${GATE:-}" ] || { in_lane "$l" "$GATE" || die "GATE is red on the unchanged code"; echo "GATE is green"; }
}

start() {
  lane "$1"; [ -f "${3:-}" ] || die "usage: start <lane> <tag> <prompt-file>"
  local io=$DIR/$1/io log=$DIR/$1/log thread=$DIR/$1/thread used args=() kind=first
  case $2 in '' | *[!A-Za-z0-9._-]*) die "a tag is letters, digits, dot, dash and underscore" ;; esac
  [ -d "$log" ] || die "lane '$1' is from an older version of this script: down, then up"
  [ ! -e "$log/$2.jsonl" ] || die "tag '$2' is taken in lane '$1'"
  mkdir "$DIR/$1/running" 2>/dev/null || die "lane '$1' is running (if it is not: rmdir $DIR/$1/running)"
  # shellcheck disable=SC2064
  trap "rmdir '$DIR/$1/running'" EXIT
  used=$(limits | sed -n 's/^primary \([0-9]*\).*/\1/p')
  if [ "${used:-0}" -ge "$STOP_AT" ] && [ -z "${FORCE:-}" ]; then
    limits >&2; die "at $used% a run may stop half way; wait for the reset, or FORCE=1"
  fi
  # What an interrupted run left behind must not be reviewed as if it were the code.
  in_lane "$1" "git fetch -q /mirror review && git checkout -q -f --detach FETCH_HEAD && git clean -fdq"
  cp "$DIR/commit" "$log/$2.commit"; cp "$3" "$log/$2.prompt.md"
  [ ! -s "$thread" ] || args=(resume "$(cat "$thread")")
  # The first answer lists findings; every later one also answers for the earlier ones.
  [ -z "$(find "$log" -name '*.out.json' -size +0)" ] || kind=next
  # Codex's own sandbox is off because the container is the sandbox. Never do this outside one.
  # shellcheck disable=SC2016
  docker exec -i "$PRE-$1" sh -c '"$CODEX" exec "$@"' codex ${args[@]+"${args[@]}"} \
    --output-schema "/schema/$kind.json" --json --ignore-user-config -m "$MODEL" --effort "$EFFORT" \
    --dangerously-bypass-approvals-and-sandbox -o "/io/$2.out.json" - \
    <"$log/$2.prompt.md" >"$log/$2.jsonl" 2>&1 || true
  docker stop -t 2 "$PRE-$1" >/dev/null
  # The lane stands still now. Take its answer and patches over, regular files only (find does not follow links).
  find "$io" -maxdepth 1 -type f -name "$2.out.json" -exec cp {} "$log/" \;
  find "$io/repro" -maxdepth 1 -type f -exec cp {} "$log/repro/" \; 2>/dev/null || true # the lane may have removed it
  [ -s "$thread" ] || sed -n 's/.*"thread.started","thread_id":"\([^"]*\)".*/\1/p' "$log/$2.jsonl" | head -n 1 >"$thread"
  # A refused first run leaves nothing worth resuming.
  if [ $kind = first ] && [ ! -s "$log/$2.out.json" ] && grep -q 'flagged for' "$log/$2.jsonl"; then rm -f "$thread"; fi
  show "$1" "$2"
}

show() { lane "$1"; python3 -I "$HERE/show.py" "$DIR/$1/log" "$2"; }

# shellcheck disable=SC2086
status() { python3 -I "$HERE/show.py" "$DIR" status $LANES; }

sync() {
  local l
  for l in $LANES; do [ ! -e "$DIR/$l/running" ] || die "lane '$l' is still reading the last commit"; done
  mirror "$1"
  for l in $LANES; do
    [ -d "$DIR/$l" ] || continue
    in_lane "$l" "git fetch -q /mirror review && git checkout -q -f --detach FETCH_HEAD && git clean -fdq"
    echo "$l at $(cut -c1-12 "$DIR/commit")"
  done
}

down() {
  local ids
  ids=$(docker ps -aq --filter "label=lanes=$RUN")
  # shellcheck disable=SC2086
  [ -z "$ids" ] || docker rm -f $ids >/dev/null
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -f "$DIR"/*/home/auth.json # preflight-allow: under DIR, not a home path
  echo "removed; reports are still in $DIR/<lane>/log, and the image $PRE is left"
}

cmd=$1; shift
case $cmd in
  limits | up | box | check | start | show | status | sync | down) "$cmd" "$@" ;;
  sh) [ $# -ge 2 ] || die "usage: sh <name> <command>"; l=$1; shift; [ ! -e "$DIR/.boxes/$l" ] || fill_box "$l"; in_lane "$l" "$*" ;;
  *) die "unknown command '$cmd'; try help" ;;
esac
