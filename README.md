<div align="center">

# mows-harness

### Keep Claude Code running on your own server — and drive it from everywhere.

A fleet of coding agents on hardware **you** control: they survive dropped SSH and closed
laptops, restart themselves when they wedge, and wait behind your Google login on a
dashboard + web terminal that work from any device — phone included.

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Platform: Ubuntu 24.04 + systemd](https://img.shields.io/badge/platform-Ubuntu%2024.04%20%2B%20systemd-E95420?logo=ubuntu&logoColor=white)
![Node 20+](https://img.shields.io/badge/node-20%2B-339933?logo=nodedotjs&logoColor=white)
![Dashboard: no build step, zero dependencies](https://img.shields.io/badge/dashboard-no%20build%20step%2C%200%20deps-00d492)
![Installable PWA](https://img.shields.io/badge/mobile-installable%20PWA-9f9fa9)

</div>

<img src="docs/assets/hero.png" alt="The mows control dashboard: a pill nav (Sessions, History, System, Device, Agents), a New Session button, and four live Claude Code session cards — one waiting on a confirmation, one working, one paused, one idle — each with its project and the agent's latest message.">

<p align="center"><sub><b>mows control</b> — four live agents at a glance: one <b>waiting on you</b>, one <b>working</b>, one <b>paused</b>, one <b>idle</b>, each with what it's doing <i>right now</i>. (Synthetic demo data — see below.)</sub></p>

## Quickstart

```bash
git clone https://github.com/alhe99/mows-harness.git
cd mows-harness && ./install.sh --claude
```

That's the laptop install — config, skills, and commands only. Add `--watchdogs` on a server
you leave running, `--all` for the full web cockpit.

**Six layers, install any subset:**

- **claude** — `CLAUDE.md`, 9 commands, 13 skills, an agent, settings + MCP templates
- **watchdogs** — 7 cron jobs that restart a wedged agent, reap idle sessions and orphaned
  MCP processes, monitor OS patch health, and auto-continue past usage-limit stalls
- **infra** — Caddy + Google OAuth, the **mows control** dashboard (Sessions / History /
  System / Device / Agents, one installable shell with push), a themeable browser terminal (the phone view)
- **fleet** — several Claude identities on one box, switched with one command; per-session
  git worktrees so parallel sessions never fight over one checkout
- **agy** — antigravity: `ag` launcher, `agy-run` (composes Discord messages),
  `claude-quota`, `agy-notify` → `~/.local/bin`
- **agents** — purpose-scoped agents that run unattended: one Claude Code agent file + a
  `mows:` policy block (or a mowa-kit `kit:` stage manifest, run by `kit run`), budgets per run/day/account, systemd timers and HMAC webhooks as
  triggers, Discord escalation, an `/agents` dashboard tab

## Why you'd want this

- 🔁 **Survives everything** — every session lives in tmux under systemd; watchdogs restart a
  wedged agent, auto-continue past usage-limit stalls, and reap what leaks.
- 👀 **Know who needs you** — the dashboard classifies each session from its actual terminal
  pane: **waiting on you** floats to the top, working/paused/idle sort below, updated live.
- 📱 **Run it from your phone** — installable PWA with a bottom tab bar, whole-card tap
  targets, pull-to-refresh, and a phone-first terminal: a message field, and Claude's pickers,
  questions and permission prompts as native sheets.
- 🔗 **Share a report like a gist** — `mdv -s report.md` prints a secret link anyone can
  open, no sign-in, and no path from your box in it.
- 🧑‍✈️ **Many agents, one box** — several Claude identities switched with one command,
  per-session git worktrees so parallel agents never fight over a checkout.
- 🤖 **Agents can QA real UIs** — an on-demand Android emulator and a takeover browser stream
  straight into the dashboard's Device tab.
- 🔐 **Locked down by default** — everything behind Google OAuth (except HMAC-signed agent
  webhooks and the share links you mint), every sudo grant a narrow anchored pattern, nothing
  dangerous installed silently.

## What it looks like

**Sessions** (the hero above) — every live session on the box, across every profile, as a
card: its state (**working** / **waiting on you** / **paused** / **idle**, classified from the
actual terminal pane), its project, and what the agent is doing *right now* (the transcript's
newest message). Attach, pause, rename, or kill from the card's menu; the list updates live
over SSE.

**Grid** — the Sessions view's other mode, for a desktop: live terminals beside one list of every
session, grouped by whose turn it is (Your turn, Working, Idle) or by project. Click a session to
open it; **Split**, shift+click or a drag puts up to six side by side, and a split stays together
in the list as one block. Columns resize, a pane zooms, and the whole layout comes back on reload.
Keyboard chords (⌘⇧ on a Mac, Ctrl⇧ elsewhere, or Alt — set on System) go to a session in the
list (1–9, ↑ ↓), move between panes (← →), zoom (Z), close (X) and hide the list (B).

<img src="docs/assets/grid.png" alt="The grid view: a sidebar of live sessions grouped by project (mows/harness, storefront/web, ledger/api) with their states, and one tab holding two terminals side by side — refund double-count, working, with its tests passing, and payouts migration, waiting, on a permission prompt asking to run the migration against the dev database." width="820">

**History** — every session ever run, live or finished, across every account: grouped by day,
filterable (account, project, time window, free text), with LIVE badges on the ones still
running and pagination that holds up at hundreds of sessions. Any row opens a detail view with
resume.

<img src="docs/assets/history.png" alt="The History view: a filter bar, sessions grouped under TODAY / YESTERDAY / dated headers, each row with relative time, account, project, a LIVE badge where applicable, the opening prompt, transcript size and session id — and pagination below." width="820">

**System** — live host metrics (load, memory, swap, disk) as bars, an environment card
(service status, Claude Code version, uptime, last deploy, Node/OS), per-account usage limits
and daily spend with a burn rate, a measured disk-reclaim preview, and the one host-wide
destructive action (restart all sessions) behind its own confirm, the grid view's shortcut
modifier, and push notifications for a session that needs you.

<img src="docs/assets/system.png" alt="The System view: metric bars for load average, memory, swap and disk; an environment card with STATUS ONLINE, version, uptime and last deploy; a master-process card with a Restart All Sessions danger button; a shortcuts card with the grid modifier; a push-notifications card; and usage cards with per-account 5-hour and weekly limit bars, spend and burn rate." width="820">

**Device** — a segmented Mobile / Web stage. **Mobile** is a containerized Android emulator
(redroid + ws-scrcpy) streamed into the page, touch-controllable, one button to start; **Web**
is the on-demand QA browser (Xvfb + Chrome over noVNC) with remote keys — both for watching an
agent drive a real UI, or taking over yourself.

<img src="docs/assets/device.png" alt="The Device view, Mobile segment: a left rail with the Mobile/Web toggle, an Android Emulator card (state STOPPED, adb target), Start Emulator / Refresh / Console controls — and a dashed stage on the right reading 'Awaiting stream…'." width="820">

**Agents** — purpose-scoped Claude Code agents that run unattended, on a timer, a filesystem
path, or an HMAC-signed webhook, each capped by its own per-run/per-day/account-quota budget.
The `/agents` tab lists every one with its last state and 7-day spend, a detail page per agent
with its run history and timer status, and run/pause/resume/stop actions; a failed or
budget-capped run escalates to Discord if configured. See [`agents/SETUP.md`](agents/SETUP.md).

**On a phone** it's a PWA: bottom tab bar, floating terminal button, whole-card tap targets,
pull-to-refresh, and each card's ⋯ menu as a floating popover — pause, rename inline, kill
with confirm.

<img src="docs/assets/phone.png" alt="The mows control dashboard on a phone: four live Claude Code session cards, each with its state (waiting / working / paused / idle), project, and what the agent is doing right now; a terminal button floating bottom-right and a floating Sessions / History / System / Device / Agents tab bar along the bottom." width="300"> <img src="docs/assets/phone-menu.png" alt="The Sessions view on a phone with one card's ⋯ menu open as a floating popover: Pause, a RENAME text field with Save, and Kill." width="300">

**The web terminal** — a real Claude Code session in a browser tab, in whichever of the 12
built-in color schemes you picked. Themes are converted from
[iTerm2-Color-Schemes](https://github.com/mbadolato/iTerm2-Color-Schemes) and switch live, with
no reconnect.

<img src="docs/assets/theme-cycle.gif" alt="The /term web terminal showing a Claude Code session, cycling through the Material Ocean, TokyoNight, Catppuccin Mocha, Nord, Rose Pine, GitHub Light and Material Darker color schemes." width="820">

**On a phone the terminal is built for a thumb.** You type in a message field that stays above
the keyboard. It holds photos and files you attach with its `+`, and `/` opens Claude's
commands, skills and plugins. A chip shows the permission mode and cycles it with shift+tab;
another shows the model and opens Claude's `/model` picker. Claude's own pickers, questions
and permission prompts open as sheets you swipe down to close, in place of the terminal
drawing. Start a message with `!` to run it as a shell command. Links in the output open on a
tap. The ⋯ key opens a sheet with copy and paste, attach, text size, theme, detach, restart
pane, and the Archify diagrams. That sheet also lists the session's Workflow runs and
background agents that are still running, and you can tap any of them to read its detail as a transcript. Two rows
of keys hold the keys a phone keyboard lacks (esc, tab, arrows, ctrl and alt that latch).

**On a desktop, links open in your default browser**, not inside the installed app.

**Pick a theme per device from the ⋯ sheet** — the choice sticks to that browser. A global
default lives in the dashboard's `settings.json` (`POST /settings/term-theme`); open terminal
tabs follow a global change within about 30 seconds.

**Markdown and diagrams, one tap away.** `mdv <file>` prints a dashboard link that renders a
`.md`/`.txt` file, or an Archify `.html` diagram in a sandbox; `/diagrams` lists every Archify
page. `mdv -s <file>` snapshots the file to a gist-style secret link, `https://<domain>/p/<token>`,
that opens without sign-in and never shows the file's path; `mdv -s` on the same file again
refreshes the same link, `mdv -l` lists your links, `mdv -u` revokes one.

**The fleet CLI** — several Claude Code identities on one box, each with its own config dir,
switched with one command.

<img src="docs/assets/fleet.gif" alt="Terminal recording: claude-rc status lists three profiles with their systemd units active, a dry-run switches the whole fleet to one profile, and cc --help shows the session launcher." width="820">

<sub>Every screenshot above is taken against a synthetic demo — fake accounts, fake projects,
fake sessions, fake spend — brought up by <a href="docs/assets/stage-demo.sh"><code>docs/assets/stage-demo.sh</code></a>,
never against a live box.</sub>

> **Before you install anything on a server:** the infra layer puts a web terminal on the
> public internet behind Google sign-in. Read [Security defaults](#security-defaults) first —
> it explains what is and isn't gated, and why every sudo grant here is a narrow anchored
> pattern rather than `NOPASSWD: ALL`.

**Who this is for:** people who already self-host and want an AI coding agent running
unattended on their own hardware. Layer 1 works on any laptop. Layers 2–4 assume you're
comfortable with a VPS, DNS, and creating a Google OAuth app — there's no way around that,
and the setup guide walks each step.

Requires Ubuntu/Debian + systemd, Node 18+ (20+ recommended), tmux. MIT.

**The guide, in four parts:**
[Part 1 — Agent brief](#part-1--agent-brief) (point Claude at this repo and say *"install this
harness"*) · [Part 2 — Autonomous install](#part-2--autonomous-install) ·
[Part 3 — Going live on a VPS](#part-3--infra-human-in-the-loop) ·
[Part 4 — Reference](#part-4--reference) (architecture, security defaults, requirements)

---

# Part 1 — Agent brief

**This part is written to be executed by a Claude Code agent.** Point Claude at this repo and
say *"install this harness"*; everything below — the decision tree, exact commands, what to
verify, and what it must stop and ask you about — is what it needs to do that autonomously.

**You are installing this on the machine you are running on.** Read this whole part before
running anything.

## What you are installing

| Layer | Flag | What lands where | Reversible? |
|---|---|---|---|
| **claude** | `--claude` | `CLAUDE.md`, rules, 9 commands, 13 skills, 1 agent, `settings.json`, `mcp-interactive.json` → `~/.claude/` | Yes — prior files backed up to `~/.claude.bak-<ts>/` |
| **watchdogs** | `--watchdogs` | 7 scripts → `~/.local/bin/` (+ `~/bin/` for the limit shield). Cron block is **printed, never installed** | Yes |
| **infra** | `--infra` | Renders VPS templates into `./rendered/` **only**. Installs nothing, enables nothing, starts nothing | Yes — nothing leaves the repo dir |
| **fleet** | `--fleet` | `cc`, `ccname`, `ccswap`, `ccwt`, `claude-rc`, `claude-status`, `reset-claude-env` → `~/.local/bin/` | Yes |
| **agy** | `--agy` | `ag`, `agy-run`, `claude-quota`, `agy-notify` → `~/.local/bin`; config seeded at `~/.config/mows-agy/config` | No — config never clobbered |
| **agents** | `--agents` | `mows-agent`, `mows-agent-meta` → `~/.local/bin`; config seeded at `~/.config/mows-agents/config`; example agent seeded at `~/.claude/agents/harness-reviewer.md` | No — config and example never clobbered |

All six are idempotent and independent. Re-running with a different flag set is safe.

## Decide which layers to install

Ask the human only if their intent is genuinely ambiguous — otherwise infer from the box:

- **Laptop / workstation, human drives Claude interactively** → `--claude`
- **Server the human checks in on remotely** → `--claude --watchdogs`
- **Multiple Claude accounts/identities on one box** → add `--fleet`
- **Public VPS with a dashboard and web terminal** → `--all`, then Part 3 (needs the human)

## Preconditions — check these first, in this order

```bash
command -v apt-get systemctl        # both required; install.sh refuses to run without them
node -v                             # want v20+; see Requirements below if older
command -v tmux || echo "MISSING: sudo apt-get install -y tmux"
command -v jq >/dev/null || echo "MISSING: sudo apt-get install -y jq"
command -v git curl                 # needed for clone + Node install
```

Install + first login of the Claude Code CLI (`npm install -g @anthropic-ai/claude-code` or `curl -fsSL https://claude.ai/install.sh | bash`) is required before the `--claude` or `--fleet` layers are usable.

`install.sh` hard-guards on `apt-get` **and** `systemctl` being present. This is
Ubuntu/Debian + systemd only; on anything else, stop and tell the human rather than
improvising.

## Values you cannot invent

Only the `--infra` layer needs these (with `PROJECTS_ROOT` and `CONTEXT7_API_KEY` also used by `--claude`). **Never fabricate, guess, or placeholder-fill a real
credential** — stop and ask the human:

| Value | Where the human gets it | Needed for |
|---|---|---|
| `DOMAIN` | their registrar; DNS `A` record must already point at this box | Caddy TLS, oauth2-proxy cookies |
| `OAUTH_CLIENT_ID` / `OAUTH_CLIENT_SECRET` | Google Cloud Console → APIs & Services → Credentials → OAuth client (Web application) | the auth gate |
| `ADMIN_EMAIL` | the Google account allowed to log in | oauth2-proxy allowlist |
| `CONTEXT7_API_KEY` | context7.com (optional — skip if they don't use it) | the `context7` MCP server |
| `PROJECTS_ROOT` | path where project repos live (e.g. `~/Projects` or `$HOME/Projects`) | `open.md` and `work.md` commands (`--claude`) |

You *may* generate `COOKIE_SECRET` yourself — `install.sh` does it automatically with
`openssl rand -base64 32 | tr -- '+/' '-_'` (URL-safe) when it's unset. `ADMIN_USER` defaults to the invoking user.
`EXAMPLE_SUB` is any subdomain label (e.g. `alpha`) used as the template's worked example.

Pass values as environment variables to stay non-interactive:

```bash
DOMAIN=example.com ADMIN_EMAIL=you@example.com ./install.sh --infra --non-interactive
```

With `--non-interactive`, any value you don't supply is left as a literal `{{...}}` placeholder
in the rendered output and reported on a `WARN:` line. That is safe — nothing is installed —
but **never `sudo install` a rendered file that still contains a placeholder.**

## Rules — do not violate these autonomously

1. **Never enable or start an infra service without explicit human confirmation.** `--infra`
   only stages files into `./rendered/`. Installing them is Part 3, and it is the human's call.
2. **Never apply a firewall ruleset non-interactively.** `infra/os/firewall/*.template` can
   lock the human out of their own box. Use `iptables-apply` (auto-reverts without
   confirmation), never a blind `iptables-restore`.
3. **Never change DNS, create cloud resources, or register OAuth apps.** Those are the
   human's accounts.
4. **Never add `alias claude="claude --dangerously-skip-permissions"`.** See Security
   defaults. If the human asks for it, quote the warning first.
5. **Never run `caddy fmt --overwrite` on `infra/caddy/Caddyfile.template`** — it mangles the
   `{{...}}` placeholder braces.
6. **Never edit `~/.claude/settings.json` by hand after install** — re-run `install.sh
   --claude`, which backs the old one up first.
7. **Stop and report** if `./scripts/preflight.sh` fails, if a verification step below
   doesn't produce the expected output, or if you'd have to invent a credential to continue.

---

# Part 2 — Autonomous install

Everything here is safe for you to run without asking, once the human has said "install it".

## Step 1 — clone and self-check

```bash
git clone https://github.com/alhe99/mows-harness.git
cd mows-harness
./scripts/preflight.sh
```

Expect the last line to be `preflight: ALL CLEAN`. That gate checks manifest completeness,
scans for leaked secrets/identity, shellchecks every script, runs a sandboxed install dry-run,
and runs the dashboard's own gates inline — the per-route size budgets, the service-worker and push checks, the
chat renderer's XSS assertions, and the capability panel's honesty assertions. Each
one **fails** rather than skips when it cannot run. **If it fails, stop** — do not install from
a repo that fails its own gate.

There is also a full end-to-end test, if you want proof before touching your own box:

```bash
./scripts/e2e-container       # needs docker; ~4 min
```

It builds a throwaway `ubuntu:24.04`, creates an unprivileged user, and runs everything in
Part 2 as that user — preflight, install, every verification command below, the crontab
recipe, `--infra` rendering with real values — then asserts idempotency (a second install
backs up and restores cleanly) and blast radius (nothing written outside `$HOME`). All checks
must pass.

Two more suites exist and neither is wired into `preflight.sh`, on purpose:

```bash
MOWS_HOST=<your dashboard host> ./scripts/e2e-infra   # the layer-3 auth chain, for real; ~5 min
./docs/qa/probes/run.sh all webkit                    # real-browser probes for /ui
```

`e2e-infra` stands Caddy + oauth2-proxy + the dashboard up in a container. `MOWS_HOST` is
optional and additive: with it the suite also runs the HTTP/2 assertion against your live host,
which a container with no DNS and no certificate cannot prove; without it that one check SKIPs
and says so. `docs/qa/probes/` is the scripted form of `docs/qa/journeys/agent-chat.md` and is
where the **WebKit** evidence for `/ui` comes from — streaming, scroll anchoring, mid-turn SSE
reconnect, and the CSP refusing an injected handler. It needs a Playwright install that this
repo deliberately does not own; without one every probe SKIPs and prints the install command.
See [`docs/qa/probes/README.md`](docs/qa/probes/README.md), which also lists what these probes
**cannot** tell you — a real on-screen keyboard among them.

## Step 2 — install the layers you chose

```bash
./install.sh --claude                        # config only
./install.sh --claude --watchdogs            # + unattended supervision
./install.sh --claude --watchdogs --fleet    # + multi-identity CLIs
./install.sh --all                           # + infra staging (Part 3 follows)
./install.sh                                 # interactive picker (human at keyboard only)
```

Add `--non-interactive` when nobody is at the keyboard. Full flags: `./install.sh --help`.

## Step 3 — verify what you installed

Run the checks for the layers you actually installed. Each has an expected result; if one
doesn't match, report it rather than working around it.

```bash
# --claude
ls ~/.claude/CLAUDE.md ~/.claude/settings.json ~/.claude/mcp-interactive.json
ls ~/.claude/skills | wc -l            # expect 12
ls ~/.claude/commands | wc -l          # expect 9
python3 -m json.tool ~/.claude/settings.json > /dev/null && echo "settings.json OK"
grep -c '{{' ~/.claude/mcp-interactive.json    # expect 0; nonzero = an unfilled placeholder
grep -rl '{{' ~/.claude/commands/ || echo "commands placeholders resolved"

# --watchdogs
ls ~/.local/bin/claude-health ~/.local/bin/claude-mem-health ~/.local/bin/patch-health ~/bin/claude-limit-shield.sh
~/.local/bin/claude-health --once      # runs a single pass; expect exit 0

# --fleet
cc --help 2>&1 | head -1               # or: ~/.local/bin/cc --help
claude-rc help | head -1
ccwt list 2>&1 | head -1               # per-session worktrees (cc -w creates them)

# --infra
ls rendered/                           # staged templates; nothing installed yet
grep -rl '{{' rendered/ || echo "all placeholders resolved"
```

`~/.local/bin` must be on `PATH`. `install.sh` offers to append it to `~/.bashrc`
(it asks first, and it never writes an alias).

## Step 4 — cron, if you installed watchdogs

`install.sh` **prints** the crontab block; it never edits crontab. Show the human the printed
block and let them paste it, or — if they've told you to handle cron — install it
additively, never destructively:

```bash
# additive: keeps every existing entry, appends ours
{ crontab -l 2>/dev/null; sed "s|\$HOME|$HOME|g" watchdogs/crontab.example | grep -v '^#'; } | crontab -
crontab -l                             # verify the 7 entries landed
```

Cron does not expand `$HOME` — that `sed` is required, not cosmetic.

## Step 5 — report back

Tell the human, concretely: which layers installed, the verification results, anything you
skipped and why, and — if they asked for infra — that Part 3 needs their credentials and
decisions before anything goes live.

---

# Part 3 — Infra: human-in-the-loop

`--infra` has staged `./rendered/` and stopped. Nothing is live. Going live needs decisions
and credentials only the human can supply, in this order (full walkthrough with exact
commands: [`infra/SETUP.md`](infra/SETUP.md)):

1. **DNS** — `A` records for the apex and each subdomain, pointed at this box. Must be in
   place *before* Caddy starts, or ACME HTTP-01 cert issuance fails.
2. **Packages** — Caddy, ttyd, and Node 20 from NodeSource. Mask the distro's own ttyd unit
   immediately (`sudo systemctl mask --now ttyd.service`) — it is unauthenticated; this
   harness runs ttyd only behind Caddy + oauth2-proxy.
3. **Google OAuth app** — consent screen + Web application client, redirect URI exactly
   `https://<domain>/oauth2/callback`.
4. **Review `./rendered/`** — read every file before it is installed with `sudo`. Confirm no
   `{{...}}` placeholder survives in anything root will execute.
5. **Install and enable, in order** — caddy → oauth2-proxy → dashboard → web terminal →
   transcript prune timer (`claude-transcript-prune.timer`). The sudoers file goes in via
   `visudo -cf` validation, mode `0440`. The dashboard step is **five artifacts** — `lite.mjs`,
   `chat-stream.mjs`, `capability.mjs`, `static.mjs`, and the whole `app/` and `dist/` trees (`scripts/deploy-dashboard.sh`
   installs them) — plus a unit restart;
   `./install.sh --infra` prints the exact lines, and "Deploying this change" in
   [`docs/architecture.md`](docs/architecture.md) says what each way of splitting them looks
   like when it goes wrong.
6. **`sudo loginctl enable-linger <user>`** — `claude-rc`'s ad-hoc listeners use user-scope
   systemd and will fail fast without it.
7. **Web terminal page** — run `infra/webconsole/make-term-index.sh`. Without it, `/term`
   returns 404: the page is `dist/term.html`, built from `web/pages/term/` (xterm.js 6 on
   ttyd's socket, the message field, the two-row key bar and its ⋯ sheet, Claude's pickers,
   questions and permission prompts as sheets, Workflow runs and agents, tappable links, color
   themes, keyboard suggestions + reconnect) and committed, and
   the script installs it where Caddy serves it, keeping any page already there as
   `term-index.legacy.html` (rollback is a file swap). Re-run it after a repo update.
   If you want the dashboard to serve the global terminal theme (terminal tabs poll
   `/settings/term-theme.json`), also
   `sudo install -D -m644 infra/webconsole/themes.json /opt/claude-dashboard/themes.json`.
   For `mdv` and its share links, install the CLI as
   [`infra/SETUP.md`](infra/SETUP.md) shows. The Caddyfile template already routes `/p/*`
   outside the sign-in; the 128-bit token is the only gate.
8. **Verify** — `curl -sI https://<domain>` should redirect toward Google sign-in.

Optional, on demand: the browser-QA watch stack (`infra/qa-watch/SETUP.md`) needs
`xvfb fluxbox x11vnc websockify novnc xdotool` plus Chrome/Chromium. It ships **disabled** on
purpose — the `qa` skill starts and stops it. Also optional: the Android web console
(`infra/droid/SETUP.md`) — a containerized Android device (redroid + patched ws-scrcpy)
streamed and touch-controllable from the dashboard's `/device` page, for mobile QA over
adb/maestro.

---

# Part 4 — Reference

## Architecture

```mermaid
flowchart TB
    subgraph Layer1["Layer 1: claude (config)"]
        CFG["CLAUDE.md, rules, skills, commands, agents<br/>settings.json + MCP template"]
    end

    subgraph Layer4["Layer 4: fleet (multi-identity)"]
        PROFILE["profile model:<br/>cc / claude-rc / claude-status / reset-claude-env"]
        AGENT["agent model:<br/>add-agent.sh (one Linux user per agent)"]
    end

    subgraph Layer5["Layer 5: agy"]
        AGY["ag / agy-run / agy-notify<br/>claude-quota (usage signal)"]
    end

    subgraph Layer6["Layer 6: agents (purpose-scoped, unattended)"]
        MAGENT["mows-agent: lint / run / list / prune / render / residents<br/>agents/*.md + mows: policy block or kit: stage manifest"]
    end

    subgraph RCUNITS["systemd: claude-remote@profile / claude-remote-control@profile"]
        RC["claude remote-control processes"]
    end

    subgraph AGENTUNIT["systemd: mows-agent@name.service, timer/path-triggered or webhook-started"]
        ARUN["one bounded claude -p --agent name per run"]
    end

    subgraph Layer2["Layer 2: watchdogs (cron, every box)"]
        WD["claude-health, claude-mem-health, reap-idle-claude,<br/>reap-mcp-orphans, claude-limit-shield, log-boot"]
    end

    subgraph Layer3["Layer 3: infra (public VPS surface)"]
        CADDY["Caddy :443<br/>TLS + reverse proxy"]
        OAUTH["oauth2-proxy :4180<br/>Google-gated auth"]
        DASH["dashboard (lite.mjs + shell) unix:dash.sock"]
        TERM["ttyd /term unix:ttyd.sock"]
        WATCH["qa-watch: Xvfb + Chrome + noVNC<br/>:6080 / :9222, on-demand"]
    end

    Browser(("browser / phone")) --> CADDY
    CADDY --> OAUTH
    OAUTH --> Google(("accounts.google.com"))
    CADDY --> DASH
    CADDY --> TERM
    CADDY --> WATCH

    CFG -.->|CLAUDE_CONFIG_DIR| RC
    PROFILE --> RC
    AGENT --> RC
    TERM --> PROFILE
    TERM --> AGY
    AGY -.->|quota signal per profile| PROFILE
    DASH -.->|reads transcripts, drives tmux| RC
    WD -->|supervises, recovers| RC
    MAGENT -->|systemctl start --no-block| ARUN
    CFG -.->|CLAUDE_CONFIG_DIR| ARUN
    DASH -.->|/agents tab: 4 actions| MAGENT
    CADDY -->|/wh/*, HMAC-gated, no OAuth| DASH
    CADDY -->|/p/*, share token, no OAuth| DASH
    DASH -.->|verified webhook: systemctl start| ARUN
```

## What each layer contains

- **`claude/`** — the agentic config: `CLAUDE.md`, a context7 rule, 9 commands, 12
  agentic-dev/harness-ops skills, a PR-summary agent, plus `settings.json` (Remote Control is not auto-started; run `/remote-control` per session)
  and MCP templates. Also installable as a standalone plugin
  (below).
- **`watchdogs/`** — seven cron scripts keeping the host and remote-control Claude Code processes
  alive and clean: unit/wedge recovery, memory-capture verification, idle-session reaping,
  orphaned-MCP reaping, usage-limit auto-continue, OS patch-health monitoring, boot logging.
- **`infra/`** — templates for the public surface: Caddy (TLS + reverse proxy), oauth2-proxy
  (Google-gated auth), the **mows control** dashboard — a PWA-installable cockpit whose server
  imports Node builtins only: `lite.mjs` (plus `core.mjs`, `sse.mjs`, `static.mjs`, `routes/`,
  `chat-stream.mjs`, `capability.mjs`) serves one shell document for Sessions / History / System /
  Device / Agents (and the agent detail, run and transcript routes) with live SSE updates and a
  pane-content session classifier. The shell is Preact built off-server from `web/` into the
  committed `dist/` (per-route size budgets, a service worker, an app badge and Web Push on a
  session needing you), built on `GET /api/*` and one multiplexed `GET /stream` per tab. The
  previous server-rendered pages are one flag away (`--ui=legacy`) until they are deleted.
  **Deploying it is several artifacts and a restart, not one `install`** — `scripts/deploy-dashboard.sh`,
  see [`docs/architecture.md`](docs/architecture.md) — a `ttyd` web terminal with 12
  switchable color themes, an on-demand browser-QA watch stack, the containerized Android
  emulator console, firewall templates, and scoped sudoers.
- **`fleet/`** — several Claude identities on one box: named *profiles* under one account
  (`cc`, `claude-rc`, `claude-status`, `reset-claude-env`), or separate Linux-user *agent*
  accounts (`add-agent.sh`). Per-session helpers ride along: `ccname` labels the session
  you're in (the label shows up in the dashboard and the browser tab), `ccswap` continues a
  quota-blocked session on the other account, and `ccwt` manages the per-session git
  worktrees that `cc -w <name>` creates — one branch per session, so two agents in one repo
  never overwrite each other, merged back with `ccwt done`.
- **`agy/`** — Antigravity (agy): the `ag` tmux launcher, `agy-run` sync wrapper (the
  Discord bridge uses it to compose messages), `agy-notify` webhook poster, and
  `claude-quota`, the per-account usage signal (SessionStart line, `mows-agent` quota
  floor). See
  [`agy/SETUP.md`](agy/SETUP.md).
- **`agents/`** — purpose-scoped agents that run unattended: `mows-agent` owns policy (lint,
  budget, refusal, run records, escalation, pruning) while the Claude daemon owns the process
  itself; an agent with a mowa-kit `kit:` block is handed to `kit run`, and `mows-agent` stays
  its host (quota floor, profile, escalation); systemd timers/path units and HMAC-signed webhooks trigger a run, staged into
  `./rendered/` and never installed or enabled by `install.sh`. `mows-agent chat <name>
  [--stream]` resumes an agent's last completed run for a follow-up question; `--stream`
  (first argument only) streams the reply token-by-token to the dashboard instead of
  returning it whole. See [`agents/SETUP.md`](agents/SETUP.md).

Deeper detail — port map, the profile-vs-agent model, watchdog rationale, known operational
caveats — is in [`docs/architecture.md`](docs/architecture.md). Attributions:
[`ATTRIBUTIONS.md`](ATTRIBUTIONS.md). Per-module guides: [`infra/SETUP.md`](infra/SETUP.md),
[`fleet/SETUP.md`](fleet/SETUP.md), [`watchdogs/SETUP.md`](watchdogs/SETUP.md),
[`infra/os/SETUP.md`](infra/os/SETUP.md), [`infra/qa-watch/SETUP.md`](infra/qa-watch/SETUP.md),
[`agy/SETUP.md`](agy/SETUP.md), [`agents/SETUP.md`](agents/SETUP.md).

## The plugin route (skills/commands/agents only)

For just the commands, agents, and skills — no clone, no `install.sh` — run these inside a
Claude Code session:

```
/plugin marketplace add alhe99/mows-harness
/plugin install mows-core@mows-harness
```

This does **not** give you the global `~/.claude/CLAUDE.md`, the `settings.json`/MCP
templates, or the watchdogs/infra/fleet layers. For those, clone and run `install.sh`.

## Security defaults

**No `--dangerously-skip-permissions` alias, ever, by default.** Nothing this harness
installs makes Claude Code skip its own permission prompts. If you want that anyway, it's an
opt-in you add yourself, understanding what it removes:

```bash
# OPT-IN ONLY — this harness does not install this. Adding it means every tool call
# (Bash, Edit, Write, MCP calls...) runs with ZERO confirmation: no "may I run this
# command", no diff review before a Write/Edit lands, no guard against a prompt-injected
# instruction reaching a destructive command. Only add this on a box/account where you've
# already accepted that risk.
alias claude="claude --dangerously-skip-permissions"
```

`cc` and the web terminal's launcher do pass `--allow-dangerously-skip-permissions`. That flag
skips nothing. Each session still starts in its profile's `defaultMode`, and the flag only adds
bypass as one of the modes shift+tab (and the terminal's mode chip) cycles through, so you have
to pick it deliberately. A managed `permissions.disableBypassPermissionsMode` still takes it away.

**Scoped sudoers, never `NOPASSWD: ALL`.** Every sudo grant this harness ships
(`infra/os/sudoers.d/claude-harness.template`, `claude-harness-agent.template`) is a named,
anchored command list — `systemctl start|stop|restart|enable|disable` on exactly the
`claude-remote@*`/`claude-remote-control@*` unit families, plus `start`/`stop` on
`claude-qa-watch` and `reload` on `caddy`. Never a bare `ALL`, never an unanchored glob. The
admin template's header walks through the concrete exploit this closes: sudoers matches a
command line as one concatenated string, so a shell-style `claude-remote@*` would also match
one extra space-separated argument — e.g. an absolute path to an attacker-placed unit file —
handing out password-free root code execution. Every pattern is anchored `^...$` to prevent
exactly that. Rationale in [`docs/architecture.md`](docs/architecture.md); install steps in
[`infra/os/SETUP.md`](infra/os/SETUP.md).

## Requirements

- **Ubuntu 24.04** is the target and reference platform. `install.sh` hard-guards only on
  `apt-get` + `systemctl`, so other systemd Debian-family distros will likely work for
  `--claude`/`--watchdogs`/`--fleet`; `--infra` has had less cross-distro scrutiny.
- **Node.js — 18+ (20+ recommended, required for `chrome-devtools-mcp`).** The dashboard runs fine
  on 18, but its systemd unit execs `/usr/bin/node` as root, and a root process never sources
  a per-user fnm/nvm shim — so `/usr/bin/node` itself must be current. Of the bundled MCP
  servers, `@playwright/mcp` needs `>=18` but `chrome-devtools-mcp` needs
  `^20.19 || ^22.12 || >=23`. Don't reach for `apt-get install nodejs`: Ubuntu 24.04 ships
  18.19.1, too old. Use NodeSource — exact commands in [`infra/SETUP.md`](infra/SETUP.md)
  step 2.
- **tmux.** Every interactive session this harness launches runs inside a named tmux session,
  so a closed browser tab or dropped SSH connection never kills the process.
- **systemd.** Remote-control units, the transcript-prune timer, the dashboard, oauth2-proxy
  and the qa-watch stack are all systemd units.

## Plugin split

`claude/settings.template.json` pre-registers three ecosystem marketplaces
(`extraKnownMarketplaces`) and pre-enables five plugins (`enabledPlugins`), which come up
active with no manual `/plugin install` once `settings.json` is in place:

| Plugin | Marketplace registered by this repo? | Pre-enabled? |
|---|---|---|
| `mows-core@mows-harness` | — (this repo's own checkout) | No — install yourself (see the plugin route) |
| `superpowers@`, `code-review@`, `security-guidance@`, `skill-creator@` `claude-plugins-official` | built into the CLI | **Yes** |
| `claude-mem@thedotmack` | Yes | **Yes** |
| `ponytail@ponytail` | Yes | No — optional: `/plugin install ponytail@ponytail` |
| `andrej-karpathy-skills@karpathy-skills` | Yes | No — optional |
| `figma@claude-plugins-official` | No — not referenced here | No — optional |

`mows-core` needs a manual install because its marketplace source is a local checkout path,
not a portable GitHub reference a template can bake in — see `install.sh`'s `layer_claude()`
header for the reasoning.

## Credits

Extracted from a running single-box Claude Code deployment and generalized for reuse.

MIT-licensed (see [`LICENSE`](LICENSE)). Third-party skills, upstream infra projects, and
their licenses are catalogued in [`ATTRIBUTIONS.md`](ATTRIBUTIONS.md).
