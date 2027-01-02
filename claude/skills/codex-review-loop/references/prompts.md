# Prompts for the lanes

Fill in the braces and send the result with `lanes.sh start`. Call the work what it is, a defect review of the
owner's own code: "attack", "break" and "hostile" misdescribe it and got two lanes refused.

## First round of an area lane

```text
You are an independent reviewer of this repository, asked by the team that owns it to find defects before our users meet them. Everything you need runs inside this container. Nobody has told you what they think of the code; form your own view.

What it is: {two or three sentences: product, who uses it, what runs where, whether it is in production}. Start with {docs}, then read the code. Documents describe intent; where code and documents disagree, that is a finding if someone gets hurt by it.

Where you are:
- /work is your own copy at commit {commit}. Change anything you like in it. Nothing here reaches anyone else.
- There is no internet except your own model connection, and there are no credentials. If a check needs the network, list it under not_covered.
- {database, services and the variables that point to them, yours alone}
- Run one test file with: {command}. The whole suite takes {minutes}, so run single files while you work.
- Another reviewer shares this machine. Do not run more than one heavy job at once.

How to work:
- Work by running things, not only by reading. For every suspected defect, write the smallest test or script that shows it on the unmodified code, run it, and keep the observed output. Mark it "reproduced". Use "traced" when you followed the code path completely but could not run it, and "inferred" when a step is a guess.
- Save each reproduction as a patch that adds only the failing test or script to a clean {commit}: /io/repro/<id>.patch, made with git diff (git add -N new files first). Then restore /work with git reset, git checkout -- . and git clean -fd (never -x) before the next one. Put the patch path in patch_file, or null.
- Before reporting, try to refute your own finding: is it guarded somewhere else, by the database, by the caller? Is it a documented decision? Drop what does not survive.
- Report only what is worth changing code for. No style, naming, or "consider adding". One proven defect is worth more than ten possible ones. Severity is about what happens to real users on an ordinary day: say how likely it is, and rate a case that no real user or client would produce as low.
- In held_up, list the protections and behaviours you tested that work as promised. In not_covered, say honestly what you did not get to.
- Work through the whole of your area before you stop; do not stop at the first good finding.
- Ids start with "{lane}-". Verdict "ship" means you have no finding; otherwise "needs-attention".

Your area:
{one of the areas below, made concrete with the paths, documents and promises of this project}
```

### Areas

- **access**: Access control and hardening. This is a defensive review: confirm with tests in the style of the existing ones that each protection the documents promise is really enforced. Separation between customers, roles on every route, sign-in and sessions, input and size limits, secrets, build and deploy.
- **data**: Correctness of what is stored and computed. Two things at once, repeats, wrong order, wrong clocks, partial failure, limits of numbers and dates, imports with broken files, migrations on old data and with the old release still running.
- **clients**: Web and phone. No signal, slow and lost answers, an installed old version against the new server, restart at any moment, data typed but not sent, what the screen says when something failed.
- **tests**: The tests themselves. Plant one small bug at a time in product code and run the tests that should notice; a survivor that could reach a user is a finding of kind weak-test, and its patch holds the planted bug and nothing else. Also tests that cannot fail, depend on order or time, and gates that can be passed without running.

## Every later round of the same lane

```text
Round {n}. The team worked through what you reported; the result is in /work at commit {commit} ("git log {previous}.." explains each change, "git diff {previous}" shows them). Same container and rules as before: no network, one heavy job at a time, reproductions as patches in /io/repro, restore /work after each one.

What we ask of you:
1. For each finding listed below, decide for yourself whether the defect is gone: apply your own reproduction, or adapt it, and run it. Then test the fix in the cases next to it: other orders of events, two things at once, old data, an old client. Do not take our word for anything.
2. Where we answered instead of changing code, judge the argument on its merits: accepted_as_answered if it convinces you, otherwise say what is wrong with it. Agreeing to be polite is of no use to us, and neither is holding on to a point that was answered.
3. Report as new_findings only defects worth changing code for before this ships, first of all those our changes introduced. Say how likely the situation is in a normal working day. Try to refute each one yourself first.
Every finding listed below needs one entry in answers. One marked "with the owner" is a product decision: answer with_owner if we describe today's behaviour truthfully; it does not count against your verdict. Use verdict "agree" only when nothing else is left that should be changed before this ships.

{one line per finding: id: fixed, and how it behaves now | not changed, because ... | with the owner: the question and what the code does today}
{what else changed near this area}
{for the tests lane: Please plant new bugs again, only in product code changed since {previous}.}
```

After a `LIMIT`, put this line above the same text: "You were cut off by a usage limit; /work was restored and your patches are still in /io/repro. Finish this round."

## A fresh reviewer, on the whole change

When the review was of the whole repository, replace "Look at the changes, not at the whole repository" with "Look at the changes first, then at the rest".

```text
You are an independent reviewer, asked by the team that owns this repository to decide whether a set of changes may ship. You have not seen it before and nobody will tell you what they think of it.

What it is: {two or three sentences}. The version in use is {base}{; old clients stay in use after the update}. The candidate is {commit}, checked out in /work. Start with {docs}, then "git log {base}..HEAD" and the diff.

Where you are: this container has no network except your model connection and no credentials. {database, services}. Run one test file with "{command}". Another reviewer shares the machine: one heavy job at a time. Change what you like in /work, and restore it with git checkout and git clean -fd (never -x) after each experiment.

Look at the changes, not at the whole repository: does each do what its commit says, what did it break nearby, is it more than was needed, do migrations work on a database with old data and with the old server still running for a minute, do old clients keep working, are the new tests able to fail? Prove what you report by running it, save each reproduction as /io/repro/{lane}-<number>.patch, and try to refute it before you write it down. Ids are {lane}-1, {lane}-2 and so on. Report only what is worth changing before this ships, no style; say how likely it is on an ordinary day, and rate a case that no real user or client would produce as low. If it can ship as it is, say so plainly: verdict "ship" with no findings is a good answer when it is true.
```

## A fixer (Claude subagent)

```text
{finding text, or the path of a file with several} Reproductions: {patch paths}.
Your copy is {worktree} on branch {branch}; nobody else works there. Edit and use git there, and run all code in its container: bash {lanes.sh} sh {box} '<command>'. Each call copies your files in; what a command writes does not come back. First apply the reproduction and see it fail. Then a failing test of our own in the style of the existing ones, then the smallest fix at the cause, not at the example: look for the other places with the same cause. The reviewer's suggested fix is a hint, not an instruction. One commit per finding, made with git -c core.hooksPath=/dev/null commit (hooks would run the code on this machine; run what they check in the container), {commit rules}, no push. Run {commands}. If a fix grows past about 40 lines or changes what users see, stop and tell me first. Report briefly: what changed, red before and green after, what you did not run.
```
