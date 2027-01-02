---
name: codex-review-loop
description: Use when Codex and Claude should check each other's work in rounds, as in "until you both agree", an adversarial test or review loop, letting Codex try to break the tests, a full test, integrity and security review of a repository or branch before a release, or an independent second model on a large change. Not for one quick second opinion.
---

# Codex review loop

Codex reviews sealed copies of the repository and proves what it reports. You, the lead, check each finding, have it fixed, and send the result back, until every reviewer agrees on one commit and so do you. Nobody's word counts: a finding is a test that fails, a fix makes it pass, and agreement is about one commit.

For a single pass use `codex:adversarial-review` instead.

## Set up

1. Copy `scripts/lanes.env.example` to `lanes.env` and `scripts/Dockerfile.example` to `Dockerfile` in a scratch directory, then add the project's tools. On macOS (or any non-Linux host), uncomment `npm install -g @openai/codex` in `Dockerfile` and set `CODEX_BIN=in-image` in `lanes.env` (host binaries only bind-mount on Linux).
2. `bash <this skill>/scripts/lanes.sh limits`, then `up`, then `check` (`help` lists the rest). Use these scripts rather than writing your own: the flags, the seal, resuming and reading failures are tried out. Codex on the host could read the owner's keys; in a lane it sees its copy and its own sign-in, and reaches only its model.
3. Lanes, each a reviewer with its own memory: `access`, `data`, `clients`, `tests`, as far as the project has them, and `fresh`, which stays unused until the others agree.
4. Fixes go on a branch of their own, in a worktree with a container (`lanes.sh box <name> <dir>`). With PREPARE set, a box that is gone is replaced by a new worktree, not by a second box in the old one: PREPARE runs on this machine and would run what a patch left there. The user's branch and checkout stay as they are.

## A round

1. **Ask.** Fill in a prompt from [references/prompts.md](references/prompts.md) and run `lanes.sh start <lane> <tag> <prompt-file>` as a background command: it blocks, often for half an hour, then prints the answer. At most two lanes at once on one machine. Do not read the `.jsonl` files into your context.
2. **Judge.** Read each patch, `git apply` it in a worktree of yours, run it with `lanes.sh sh <box> '<command>'`, never on the host, and see it fail. Merge findings of different lanes with one cause. Then each is one of: *fix*; *answer*, with evidence from the documents or code; or *owner*, when it is a product decision, with your recommendation.
3. **Fix.** One subagent per area of the code, each with its own worktree and box (two in one copy break each other's tests), briefed with the fixer prompt. Start them at once and in the background; lanes still reading are on their own copy.
4. **Merge.** Check that each worktree is clean (a fixer that was cut off can leave a planted bug behind), that `find <worktree> -name .git` prints only its own before you `git add` (git would obey the settings of a repository planted there; ones under node_modules and other ignored directories are never added) and read every diff yourself. Put them on one branch and run all gates there: whole suite, coverage, lint, types, contracts, a browser for changed screens, and `python3 <this skill>/scripts/replay.py planted.tsv --root <worktree>`.
5. **Return.** `lanes.sh sync <commit>`, then the later-round prompt to every lane that had findings, with one line per finding.

There is no maximum number of rounds. Continue while rounds bring fewer or smaller product defects. If two rounds in a row do not, stop and tell the user where it does not converge and why.

## When

| Situation | Do |
|---|---|
| A finding of kind weak-test | Plant the bug, see green; strengthen a test, see red; restore, see green. Add the bug as a row to `planted.tsv`, and replay the file after every merge. MOVED is not caught: plant it again by hand |
| The same place fails in a second round | Stop patching cases. Write the rule in one sentence, give it one place in the code, and check it with random sequences against a small independent model |
| It looks intended | Quote the document that says so and let the reviewer judge. No document: *owner* |
| Proven, but only with input no real user or client produces | Answer, and leave the code alone: every fix can bring its own defect. The exception is input an outsider could send on purpose |
| `owner` findings | Tell the reviewer the question is with the owner. They do not block agreement between the models; list them for the user |
| `REFUSED` | Describe the work more plainly, once, in the same honest terms. Refused again: give that lane's prompt to a Claude subagent and report that Claude, not Codex, reviewed that area. `status` cannot say ALL AGREE then, and neither can you: "all agree, except that Codex refused {area}" |
| `LIMIT`, or `start` declines | The thread is kept. Schedule yourself for just after the reset and run `start` again with a new tag. Meanwhile judge and fix. Keep room for the fresh reviewer: when it gets tight, ask the other lanes only about their listed findings |
| A lane agreed and the code changed since | That verdict is void. Let such lanes confirm once, together, on the last commit, not after every change |
| The user is away | Collect questions with a recommendation each, keep going with what does not depend on them, and send one short message when the state changes |

## Done

All of these, on one commit:

- `lanes.sh status` says ALL AGREE.
- A fresh reviewer's **first** look, with nobody telling it the history, found no product defect above low. If it did: fix, let it confirm, then add another fresh lane (add the name to LANES, `up <name>`).
- You read the whole diff and object to nothing. All gates are green and every planted bug is caught.

Then report: what would have hurt users and is fixed; tests that could not fail and now can; questions for the owner, each with today's behaviour and your recommendation; known limits; what nobody could check; refusals. Say "the reviewers found nothing more", not "there are no bugs". Finish with `lanes.sh down`, which deletes the copies of the Codex sign-in.

The branch stays local. Pushing, a pull request, merging and deploying each need the user's word.
