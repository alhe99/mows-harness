// composer.mjs — the message field over the keys (2026-10-23). Return sends what is typed: a bracketed paste and, 60 ms later, a \r (the
// paste and the Enter must not land in one read). Shift+return breaks the line. On a phone (coarse pointer) return only breaks the line
// and the send button is the one way to send (2026-10-30: a message went out half-written). Phone text, so autocorrect, dictation and the caret work as
// in any other field.
// In a Claude session the field stands in for Claude Code's own input box (claudebox.mjs): the terminal is made taller than the space it shows
// by exactly the rows of Claude's chrome (the box, its status and mode lines, a task list, tmux's status line), so the pty has those rows and
// they sit under the dock while every visible row is conversation; what a row's remainder leaves is closed by a shift of less than a row. A
// tap on the terminal brings the keyboard up in the field (from the touch itself: iOS ignores a focus moved inside a focus event). What Claude holds in its box (an attached image's [Image #1], a prompt recalled with ↑) shows as the draft chip, and send
// submits it with whatever is typed; with an empty field, send submits the draft alone. The mode line comes back as the mode chip (tap =
// shift+tab). A picker (/model), a question, a permission dialog come up as a sheet (pick.mjs); one the sheet cannot read (taller than the
// screen): nothing is hidden, a bare digit picks. A `!` first is a shell command for Claude's shell mode, typed as in a terminal (no
// autocorrect, no capitals). A shell or a full-screen program: no field, the terminal is the one input. Off unless ?comp=on (2026-12-01).
// The layout must not depend on the screen from one frame to the next: showing the field resizes the terminal, Claude and tmux redraw, and
// mid-redraw the box is briefly gone (the phone, 2026-10-23: the field flashed on and off). So the field appears at once and goes only after
// Claude has been off the screen for LINGER ms, and the shift and the chips are kept through the same window.
// The hidden rows change only when Claude's chrome changes height (a dialog, an exit, a multi-line draft), never while a resize is settling
// (SETTLE ms): each change is one pty resize. (The first version shifted the terminal down instead: no resizes, but the hidden rows came
// back as a blank band at the top, and with the keyboard up on a small phone that band was most of the screen. 2026-10-23)
import { claudeScreen } from './claudebox.mjs';
import { coarse, el, icon, param, say } from './dom.mjs';
import { mods } from './bar.mjs';

const SEND = '<path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
const LINGER = 1500, SETTLE = 400, ASKED = 3000;
// Claude at work: its spinner line over the box (`· Recombobulating… (4m 18s · ↓ 15.1k tokens)`); a stopped turn: `⎿  Interrupted · …`
const WORK = /^\s*[^\s\w]\s+\p{Lu}[\p{L}-]*…/u, STOP = /⎿\s+Interrupted\b/;

/** @param {{ url: string, name: string, path: string }[]} uploads images sent from this page, in order (attach.mjs)
 *  @param {() => void} pick opens the file picker (attach.mjs)
 *  @param {(e: KeyboardEvent) => boolean} chord a /grid chord typed in the field goes up to the grid, as from the terminal (gridkeys.mjs) */
export function composer(/** @type {import('@xterm/xterm').Terminal} */ term, /** @type {HTMLElement} */ tc, fit = () => {}, uploads = [], pick = () => {}, chord = (_e) => false) {
  // ponytail: opt-in since 2026-12-01: the owner prefers Claude Code's own input box after weeks with this one. ?comp=on brings the field back
  if (param('comp') !== 'on') return null;
  const ta = /** @type {HTMLTextAreaElement} */ (el('textarea', { id: 'ccmsg', rows: 1, placeholder: 'Message Claude…', enterKeyHint: coarse() ? 'enter' : 'send', 'aria-label': 'message to this session' }));
  for (const [k, v] of [['autocomplete', 'on'], ['autocorrect', 'on'], ['autocapitalize', 'sentences'], ['spellcheck', 'true']]) ta.setAttribute(k, v);
  const mode = el('button', { type: 'button', id: 'ccmode', hidden: true, 'aria-label': 'permission mode, tap to cycle' });
  // the model, when a status line names it: tap opens Claude's own /model picker (its list, always current), answered from the field
  const modelName = el('span'), modelEffort = el('small');
  const model = el('button', { type: 'button', id: 'ccmodel', hidden: true, 'aria-label': 'model, tap to change' }, modelName, modelEffort,
    icon('<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'));
  // the draft chip: what Claude's box holds. Tap it to see it (the attached images, from this phone's own copy); × clears it (one ctrl+c:
  // Claude clears a non-empty input with it and stays; checked on Claude Code 2026-10-24)
  const draftText = el('button', { type: 'button', id: 'ccdraft', 'aria-label': "show what is attached" });
  const clear = el('button', { type: 'button', id: 'ccclear', 'aria-label': 'remove it from the message', textContent: '×' });
  const draft = el('span', { className: 'dchip', hidden: true }, draftText, clear);
  const send = el('button', { type: 'submit', id: 'ccsend', 'aria-label': 'send' }, icon(SEND));
  send.addEventListener('pointerdown', e => e.preventDefault()); // the field keeps the focus: on a phone send is the only way, and the keyboard stays up
  // + attaches: iOS anchors its Photo Library / Camera / Files menu to the tap, so it opens from here, the bottom bar, not from the middle of the
  // screen where the ⋯ sheet's tile was (the phone, 2026-10-24). A plain click: the picker needs a full user activation
  const add = el('button', { type: 'button', id: 'ccadd', 'aria-label': 'attach a photo or file' }, icon('<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'));
  add.addEventListener('click', () => pick());
  // the "/" menu: Claude's commands, the session's skills and custom commands (/app/commands.json), filtered as the field is typed; it opens
  // above the field, over the terminal (no layout change: nothing resizes); a tap puts the command in the field
  const cmds = el('div', { id: 'cccmds', role: 'listbox', 'aria-label': 'commands', hidden: true });
  // Claude's /model and the like, as a sheet. Its own chunk (2026-11-01: the term route's 132 kB): fetched once the page is idle, so it is
  // in hand by the first picker; a picker up before that waits for it, and the latest one asked for is the one shown
  /** @type {{ show: (p: any) => void } | null} */ let sh = null, want = null;
  const load = () => import('./pick.mjs').then(m => { sh = m.picker(term); sh.show(want); }, () => {});
  let loading = null;
  const sheet = { show: (/** @type {any} */ p) => { want = p; if (sh) sh.show(p); else if (p) loading ||= load(); } };
  setTimeout(() => { loading ||= load(); }, 1500);
  // the entry (the phone, 2026-10-24: opening a session showed Claude's own box and tmux's line, cut mid-resize, before the field took over).
  // The page starts as it will look: the field up, and Claude's rows already under the dock (as many as this session had last time, so the
  // pty's first size is its final one: no resize, no second redraw); the terminal stays out of sight until Claude has redrawn with its box
  // hidden (ready() in scan), a dialog is up, or the session turns out to be no Claude at all. A session not known as Claude (a first visit,
  // a shell last time) opens without the field: it comes with Claude's box, while the terminal is still out of sight.
  const args = new URLSearchParams(location.search).getAll('arg'), KEY = 'cchid:' + (args[0] === 'attach' ? args[1] || '' : '');
  let last = 0; try { last = +(localStorage.getItem(KEY) || 0); } catch { /* storage off: a first visit every time */ }
  // ultrathink in the message: Claude's own note under it (`Deeper reasoning requested for this turn`, over its box) is under the dock, so the
  // field says it, in the keyword's colours
  const uth = el('div', { className: 'uth', 'aria-live': 'polite' }, 'Deeper reasoning requested for this turn');
  // Claude's figures from the status line under its box (claudebox.mjs usage), which goes under the dock with the box: background agents, the
  // 5 h / week quota, the session's cost and the context used, as a ring
  // the agents chip is Claude's `← 1 agent`: its agents view (the account's background sessions), opened with ← from an empty box; esc returns
  const agents = el('button', { type: 'button', id: 'ccagents', hidden: true });
  const quota = el('span', { className: 'q' }), cost = el('span', { className: 'c' }), ctxN = el('span');
  const ring = icon('<circle class="bg" cx="12" cy="12" r="9"/><circle class="rg" cx="12" cy="12" r="9" stroke-dasharray="0 57"/>');
  const ctx = el('span', { className: 'x' }, ring, ctxN);
  const use = el('span', { id: 'ccuse', hidden: true }, quota, cost, ctx);
  const txt = (/** @type {HTMLElement} */ n, /** @type {string} */ t) => { n.hidden = !t; if (n.textContent !== t) n.textContent = t; };
  const figures = (/** @type {any} */ u) => {
    agents.hidden = !u?.agents;
    if (u?.agents) txt(agents, u.agents + (u.agents === 1 ? ' agent' : ' agents'));
    use.hidden = !u || !(u.cost || u.h5 !== null || u.ctx);
    if (use.hidden) return;
    txt(quota, u.h5 !== null ? `5h ${u.h5}% · wk ${u.wk}%` : '');
    txt(cost, u.cost);
    ctx.hidden = !u.ctx;
    if (ctxN.textContent !== u.ctx) ctxN.textContent = u.ctx;
    ring.querySelector('.rg')?.setAttribute('stroke-dasharray', `${0.565 * (u.pct ?? 0)} 57`);
  };
  const form = el('form', { id: 'cccomp', autocomplete: 'off', hidden: !last }, cmds, uth, ta, el('div', { className: 'cbar' }, add, mode, model, agents, draft, use, send));
  let booting = true, got = false, cap = 0;
  document.body.classList.add('ccboot');
  // a desktop page on its own: the keys go to the field once it is up, as they went to the terminal (a phone raises no keyboard unasked; a
  // /grid pane is focused by the grid, term.mjs)
  const home = () => { if (!coarse() && window.parent === window && !form.hidden && document.activeElement === document.body) ta.focus(); };
  const ready = () => { if (booting) { booting = false; back = 0; dark = false; clearTimeout(cap); document.body.classList.remove('ccboot'); home(); } };
  // a restart (the ⋯ sheet): the entry again, until Claude is back. back 1: Claude still on screen, 2: gone (the pane respawned). A resumed long
  // conversation takes seconds to print: the phone, 2026-10-27, showed a black terminal and the key bar meanwhile, read as the old UI
  // The same wait for a screen gone blank once it held something (back 2): a pane restarted from anywhere else (the dashboard, 02:57 on
  // 2026-10-30: three sessions resumed at once), a socket reopened after the phone slept (ttyd.mjs resets the terminal). Claude draws nothing
  // for seconds while it loads, and the LINGER without its box dropped the page to the bare terminal and the key bar (the phone, 2026-10-30).
  // A blank screen is never one to act on. Once something shows after it the wait ends with Claude's box, or 3 s on without it (a shell, a
  // view of Claude's own); a screen blank for 30 s is shown as it is, and waits again only after it has held something
  let back = 0, blank = false, drawn = false, dark = false;
  const hold = (/** @type {number} */ b, /** @type {string} */ t) => { booting = true; back = b; drawn = false; stage.textContent = t; document.body.classList.add('ccboot'); clearTimeout(cap); cap = setTimeout(ready, 30000); };
  const reboot = () => hold(1, 'restarting');
  // meanwhile, where the newest line will appear: the session and what is happening, under a blinking cursor (the phone, 2026-10-24: a black
  // screen read as stuck). Shown only past 150 ms (term.css), so a quick entry never flashes it
  const stage = el('span', { className: 'st' }, 'connecting');
  tc.parentElement?.append(el('div', { id: 'ccload', role: 'status' },
    el('b', {}, args[0] === 'attach' && args[1] ? args[1].replace(/^cc-[^-]+-/, '').replace(/^web-/, '') : 'terminal'), el('span', {}, stage, el('i', { 'aria-hidden': 'true' }))));

  /** @type {{ t: string, p: number } | null} */ let sent = null;
  let top = -1, shift = '', choice = 0, held = '', seen = 0; // top: the row of the box's top rule while it is hidden; seen: Claude last on screen
  // the picker sheet answers with keys, so it is shown only for a picker that came up within LINGER of Claude's own box (or ASKED of a slash
  // command sent from the field, which is only up with Claude), and for as long as it stays up: a shell or a program that prints one is not
  // Claude (security review 2026-10-24). While it is up the pty keeps the rows hidden under the dock (no resize: a resize makes Claude
  // repaint the whole conversation, seconds on a long one, and the phone froze on open and on cancel; 2026-10-24); they give the picker
  // room too. A page opened on a picker already up (a question Claude asked while the phone was away, 2026-10-26) takes the dashboard's word
  // that Claude is in front in the pane (claude(), from workflows.json every 5 s: up to 5 s stale once Claude exits). ponytail: a picker
  // taller than the rows (its keys cut off) gets Claude's drawing and the field, as before
  // A dialog trusted so stays trusted while it stays up: through Claude's redraws, and the resize that a keyboard going down makes (seconds on
  // a long conversation), any gap under LINGER, and only the same kind of picker (dlgAt: the last scan that showed it, trusted; dlgKind)
  // The dashboard's word counts only once fetched after the dialog came up (frontAt > upAt; a dialog asks for it at once: need), never a
  // word up to a poll older than what is on screen (security review 2026-10-26)
  let boxAt = 0, askedAt = 0, trusted = false, front = false, frontAt = 0, upAt = 0, upKind = '', dlgAt = 0, dlgKind = '', need = () => {};
  // the field fits its text, one to five lines. Measured only while it is laid out: a field that is not (hidden, or the page not rendered under the
  // iOS file picker) measures 0, and a 0 px field stayed collapsed after an attach (the phone, 2026-10-24); term.css keeps a one-line minimum
  const grow = () => {
    form.classList.toggle('has', !!ta.value.trim() || !!held);
    form.classList.toggle('ut', /\bultrathink\b/i.test(ta.value + ' ' + held));
    if (!ta.offsetParent) return;
    ta.style.height = 'auto';
    const h = ta.scrollHeight;
    ta.style.height = h ? Math.min(h, 120) + 'px' : '';
  };
  // a field resized while it could not be measured is measured again once it can
  new ResizeObserver(() => { if (ta.offsetParent && ta.style.height === '') grow(); }).observe(form);
  /** @type {any[] | null} */ let cmdList = null, cmdLoad = null;
  const loadCmds = () => (cmdLoad ||= fetch('/app/commands.json?tab=' + (/^[0-9a-f]{8}$/.test(args[2] || '') ? args[2] : '00000000') + (args[0] === 'attach' ? '&s=' + encodeURIComponent(args[1] || '') : ''))
    .then(r => (r.ok ? r.json() : { cmds: [] })).then(j => { cmdList = j.cmds || []; setTimeout(() => { cmdLoad = null; }, 300000); showCmds(); }, () => { cmdLoad = null; }));
  const KIND = { 'built-in': '', skill: 'skill', project: 'project', plugin: 'plugin', workflow: 'workflow' };
  // the "/" word at the caret: the whole field (a command), or a word after a space mid-message (a skill, as Claude's own box offers them
  // there, 2026-11-01: `explain me that using /archify` opened nothing, and the spell-check offered "archery")
  const slash = () => {
    const c = ta.selectionStart, m = /(^|\s)\/(\S*)$/.exec(ta.value.slice(0, c));
    if (!m || ta.selectionEnd !== c || /^\S/.test(ta.value.slice(c))) return null;
    const from = c - m[2].length - 1;
    return { q: m[2], from, to: c, mid: !!(ta.value.slice(0, from) + ta.value.slice(c)).trim() };
  };
  /** @type {ReturnType<typeof slash>} */ let tok = null;
  const put = (/** @type {string} */ n) => { if (tok) ta.setRangeText('/' + n + ' ', tok.from, tok.to, 'end'); grow(); showCmds(); ta.focus(); };
  function showCmds() {
    tok = form.hidden || choice ? null : slash();
    // a "/" word is not prose: no spell-check or autocorrect while it is typed (the keyboard of a phone reads them at its next focus)
    if (!shell) for (const [k, prose, cmd] of TRAITS) if (ta.getAttribute(k) !== (tok ? cmd : prose)) ta.setAttribute(k, tok ? cmd : prose);
    if (!tok) { cmds.hidden = true; return; }
    if (!cmdList) { loadCmds(); cmds.hidden = true; return; }
    const q = tok.q.toLowerCase();
    const rank = c => (c[0].toLowerCase().startsWith(q) ? 0 : c[0].toLowerCase().includes(q) ? 1 : (c[2] || '').toLowerCase().includes(q) ? 2 : 9);
    const hits = cmdList.filter(c => !tok?.mid || c[3] !== 'built-in').map(c => [rank(c), c]).filter(([r]) => r < 9).sort((x, y) => x[0] - y[0] || x[1][0].localeCompare(y[1][0])).slice(0, 60).map(([, c]) => c);
    cmds.textContent = ''; at = 0;
    for (const [n, a, d, k] of hits) {
      const b = el('button', { type: 'button', className: 'cmd', role: 'option' },
        el('span', { className: 'cn' }, '/' + n, a ? el('span', { className: 'ca' }, ' ' + a) : null, KIND[k] ? el('span', { className: 'ck' }, KIND[k]) : null),
        d ? el('span', { className: 'cd' }, d) : null);
      b.dataset.n = n;
      b.addEventListener('pointerdown', e => e.preventDefault()); // keep the keyboard on the field
      b.addEventListener('click', () => put(n));
      cmds.append(b);
    }
    if (!hits.length && tok.mid) { cmds.hidden = true; return; } // a path mid-message (`see /etc/hosts`) is not asking for the menu
    if (!hits.length) cmds.append(el('div', { className: 'none' }, 'No command matches /' + tok.q));
    cmds.hidden = false; mark();
  }
  // a keyboard: ↑ ↓ move the highlight, Tab puts the command in the field, Enter runs it (Claude's own list does the same)
  let at = 0;
  const mark = () => cmds.querySelectorAll('.cmd').forEach((b, i) => { b.classList.toggle('on', i === at); if (i === at) b.scrollIntoView({ block: 'nearest' }); });
  // a desktop's attachments (2026-10-30): a file attached, pasted or dropped is a token in the text, where the cursor was (`[image: red.png]`),
  // not Claude's draft chip ahead of the whole message (it read as an outside attachment). On send the message goes into Claude's box in its
  // order: the text up to the token, the image's path (Claude turns it into its [Image #N] right there), the rest. Any other file is its path
  // in backticks: a message that starts with `/` would be a command
  /** @type {Map<string, { path: string, image: boolean }>} */
  const files = new Map();
  const imgs = () => (held.match(/\[Image #\d+\]/g) || []).length;
  let sending = false;
  const wait = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));
  const inline = async (/** @type {string} */ t) => {
    const re = new RegExp('(' + [...files.keys()].map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')');
    let text = '', want = imgs();
    const flush = async () => { if (text) { term.paste(text); text = ''; await wait(80); } };
    sending = true;
    for (const p of t.split(re)) {
      const f = files.get(p);
      if (!f) text += p;
      else if (!f.image) text += '`' + f.path + '`';
      else {
        await flush();
        term.paste(f.path); want++;
        // Claude reads the image and puts its [Image #N] in. ponytail: 2.5 s, then on regardless (a wrapped token is not counted)
        for (let i = 0; i < 25 && imgs() < want; i++) await wait(100);
      }
    }
    await flush();
    files.clear(); sending = false;
    setTimeout(() => term.input('\r'), 60);
  };
  const submit = () => {
    scan(); // what is on screen right now, not 30 ms ago: a dialog that just appeared takes a digit, not a paste and an Enter
    let t = ta.value.replace(/\s+$/, '');
    ta.value = ''; grow(); shellMode();
    cmds.hidden = true;
    // a dialog or a picker (Claude's /model, /config, a permission question): a number picks; send with nothing typed is its Enter (after
    // ↑ ↓ on the keys); nothing else is sent into it
    if (choice) { if (/^\d{1,2}$/.test(t)) term.input(t); else if (!t) term.input('\r'); return; }
    if (!t) { if (held) term.input('\r'); return; } // the draft alone (an attached image, a recalled prompt): it is on screen, in the chip
    if (t[0] === '!' && mode.className === 'sh') t = t.slice(1); // Claude already in shell mode: its `!` is typed
    if (t[0] === '/') askedAt = Date.now();
    if ([...files.keys()].some(k => t.includes(k))) { sent = null; inline(t); return; }
    sent = held ? null : { t, p: 0 }; // ponytail: a message sent with a draft (an image) is not given back; the draft stays Claude's
    term.paste(t);
    setTimeout(() => term.input('\r'), 60);
  };
  form.addEventListener('submit', e => { e.preventDefault(); submit(); });
  // a `!` first: Claude's shell mode. A command is not prose: iOS capitalised and corrected it (`!ls` sent as `!Ls`). The keyboard reads a
  // field's traits when it takes the focus, so the field takes it again (as ime.mjs does)
  const TRAITS = [['autocorrect', 'on', 'off'], ['autocapitalize', 'sentences', 'off'], ['spellcheck', 'true', 'false']];
  let shell = false;
  const shellMode = () => {
    if (ta.value.startsWith('!') === shell) return;
    shell = !shell; form.classList.toggle('sh', shell);
    for (const [k, prose, cmd] of TRAITS) ta.setAttribute(k, shell ? cmd : prose);
    if (document.activeElement === ta) { ta.blur(); ta.focus(); }
  };
  ta.addEventListener('input', () => { shellMode(); grow(); showCmds(); });
  ta.addEventListener('click', () => showCmds());
  ta.addEventListener('keyup', e => { if (/^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) showCmds(); });
  // a keyboard (a desktop, or one on a tablet): the keys Claude's own box takes go to Claude, as from the terminal: shift+tab (its mode), esc
  // (stop it), ctrl+c (the field cleared if it holds text, else Claude's ctrl+c; with text selected in the terminal, a copy of it), ↑ ↓ with
  // nothing typed (its history), and on a dialog the arrows (its sheet's too: the field keeps the focus). A /grid chord goes up to the grid
  const ARROW = { ArrowUp: '\x1b[A', ArrowDown: '\x1b[B', ArrowLeft: '\x1b[D', ArrowRight: '\x1b[C' };
  ta.addEventListener('keydown', e => {
    if (e.isComposing || chord(e)) return;
    if (e.key === 'Enter' && coarse()) return; // a phone: return is a line break, the field's own; send is the button
    const bs = /** @type {NodeListOf<HTMLElement>} */ (cmds.querySelectorAll('.cmd'));
    if (!cmds.hidden && bs.length && !e.shiftKey && /^(ArrowUp|ArrowDown|Tab|Enter)$/.test(e.key)) {
      e.preventDefault();
      if (e.key[0] === 'A') { at = (at + (e.key < 'ArrowE' ? 1 : -1) + bs.length) % bs.length; mark(); }
      else if (e.key === 'Tab' || tok?.mid) put(bs[at].dataset.n || ''); // mid-message, Enter puts the skill in; the message is sent by the next
      else { ta.value = '/' + bs[at].dataset.n; submit(); }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); return; }
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    let k = '';
    if (e.key === 'Tab' && e.shiftKey && plain) k = '\x1b[Z';
    else if (e.key === 'Escape' && plain) { if (!cmds.hidden) { cmds.hidden = true; e.preventDefault(); return; } k = '\x1b'; }
    else if (e.key === 'c' && e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      if (term.hasSelection()) { navigator.clipboard?.writeText(term.getSelection()).catch(() => {}); e.preventDefault(); return; }
      if (ta.selectionStart !== ta.selectionEnd) return; // the field's own copy
      if (ta.value) { e.preventDefault(); ta.value = ''; grow(); shellMode(); showCmds(); return; }
      k = '\x03';
    } else if (ARROW[e.key] && plain && !e.shiftKey && cmds.hidden && (choice || !ta.value && /[UD]/.test(e.key))) k = ARROW[e.key]; // ← on an empty box is Claude's agents view: not from here
    if (k) { e.preventDefault(); term.input(k); }
  });
  // a latched ctrl/alt turns the next typed character into a key for the terminal, not text for the field
  ta.addEventListener('beforeinput', (/** @type {any} */ e) => {
    if ((mods.Ctrl === 'off' && mods.Alt === 'off') || e.inputType !== 'insertText' || !e.data || [...e.data].length !== 1) return;
    e.preventDefault(); term.input(e.data);
  });
  mode.addEventListener('click', () => term.input('\x1b[Z'));
  agents.addEventListener('click', () => {
    scan();
    if (held) { say('Send or remove what is attached first'); return; } // ← would move the cursor in Claude's box, not open the view
    if (top >= 0 && !choice) term.input('\x1b[D');
  });
  model.addEventListener('click', () => {
    scan();
    if (held) { say('Send or remove what is attached first'); return; } // typed after it, /model would be text, not the command
    if (top < 0 || choice) return;
    askedAt = Date.now();
    term.paste('/model');
    setTimeout(() => term.input('\r'), 60);
  });

  // esc while Claude works on a message sent from here gives the message back in the field, to edit, as the terminal would (the phone,
  // 2026-10-24). Claude puts it back in its own box when stopped before it answered (then it moves to the field), and nowhere once it had
  // begun (it says Interrupted over the box). sent.p: 1 echoed in the box, 2 taken, 3 Claude at work; a turn that just ends forgets it.
  function track(/** @type {string[]} */ rows, /** @type {number} */ t) {
    if (!sent) return;
    const same = held.replace(/\s/g, '') === sent.t.replace(/\s/g, ''), above = rows.slice(Math.max(0, t - 12), t);
    if (sent.p === 0) { if (same) sent.p = 1; return; }
    if (sent.p === 1) { if (!held) sent.p = 2; return; }
    if (above.some(r => WORK.test(r))) { sent.p = 3; return; }
    if (sent.p < 3 && !same) return; // taken, not started yet
    // stopped: Interrupted is the last thing over the box (on a phone it wraps: what follows it is its own rest, no new ● or ❯ line)
    const i = above.findLastIndex(r => STOP.test(r)), stopped = i >= 0 && above.slice(i + 1).every(r => !/^\s*[●❯⎿✻✢✳✶✽·*]/.test(r));
    const back = sent.t;
    sent = null;
    if (ta.value.trim() || !(same || !held && stopped)) return;
    if (same) term.input('\x03'); // out of Claude's box (one ctrl+c clears it), so it is in one place
    ta.value = back; grow();
  }

  // the cell height: a DOM row's (the renderer iOS uses), else the screen's height over the rows. Right after a resize the screen keeps its
  // old height until xterm renders, so that ratio is stale for a frame: the rAF pass after a resize corrects it
  const cellH = () => { const r0 = /** @type {HTMLElement | null} */ (document.querySelector('.xterm-rows > div')), scr = document.querySelector('.xterm-screen'); return r0?.offsetHeight || (scr ? scr.clientHeight / term.rows : 0); };
  const place = (/** @type {number} */ t) => {
    // the shift that puts the box's top rule just under the wrap's bottom edge (the screen sits a padding into the container): with the rows
    // hidden by height, what is left is a row's remainder
    const scr = document.querySelector('.xterm-screen'), wrap = tc.parentElement;
    if (t < 0 || !scr || !wrap) return '';
    // measured from the top of the space shown: the box starts a row above it (its margin, the row standing over the top edge), and both
    // rects carry the current shift, which cancels out
    const y = tc.offsetTop + scr.getBoundingClientRect().top - tc.getBoundingClientRect().top + t * cellH();
    // up as well as down: while tmux has cut the pane (the lines under the cursor go first) and Claude has not redrawn, the box's top rule sits
    // higher than the rows hidden under the dock, and the newest lines with it; moving up, at most by those rows, keeps them in view
    return `translateY(${Math.max(-extraPx, Math.ceil(wrap.clientHeight - y))}px)`;
  };
  // no Claude on screen, and something else is (a plain shell, nano, the session picker): a plain terminal, top-aligned, no row over the top
  // edge and nothing under the dock (body.ccplain, term.css). That row is for Claude's screen, which sits on the bottom; a shell or nano starts
  // at the top and lost its first line under the bar (the desktop, 2026-11-01). Entered in Claude's layout as before (its first size is the
  // final one); a blank pane (Claude restarting, loading) keeps it, and so does the entry (booting). The switch is one refit, after the linger (fit() coalesces it with hide()'s)
  let plain = false;
  const layout = (/** @type {boolean} */ p) => { if (p === plain) return; plain = p; document.body.classList.toggle('ccplain', p); fit(); };
  // rows hidden under the dock by height: the container grows by them, the pty gets them (one resize per change)
  let extra = 0, extraPx = 0, resized = 0, cellSet = 0;
  const hide = (/** @type {number} */ n) => {
    // the rows, and the terminal's bottom padding under them, so the box's top rule lands on the dock's edge with no shift (a shift down would
    // open a strip at the top)
    const pad = n && term.element ? parseFloat(getComputedStyle(term.element).paddingBottom) || 0 : 0;
    const px = n ? Math.ceil(n * cellH() + pad) : 0;
    if (n === extra && px === extraPx) return;
    extra = n; extraPx = px;
    tc.style.setProperty('--cc-hid', px + 'px');
    try { localStorage.setItem(KEY, String(n)); } catch { /* the next entry measures again */ }
    fit();
  };
  // the screen, read in the same write that changed it (before the frame is painted: the shift and the content move together), and after
  // every resize
  /** @type {any} */ let pend = 0;
  /** @type {any} */ let linger = 0;
  /** @type {any} */ let settle = 0;
  const scan = () => {
    clearTimeout(pend); pend = 0;
    if (!got) return; // nothing on screen yet: the entry's state stands
    const b = term.buffer.active;
    if (b.viewportY !== b.baseY) return; // scrolled back in xterm's own history: nothing to read, nothing changes
    const rows = [], typed = [], cell = b.getNullCell();
    for (let i = 0; i < term.rows; i++) {
      const l = b.getLine(b.viewportY + i);
      rows.push(l?.translateToString(true) ?? '');
      // only what Claude draws in the terminal's default colour, not dim, not its inverse cursor: typed text. Its hints are grey or dim.
      let t = '';
      if (l) for (let x = 0; x < l.length; x++) { const c = l.getCell(x, cell); if (!c || !c.getWidth()) continue; t += c.isFgDefault() && !c.isDim() && !c.isInverse() ? c.getChars() || ' ' : ' '; }
      typed.push(t);
    }
    // one row more than fits, standing above the top edge (term.css): the screen sits on the bottom of its box, so without it the part of a row
    // that does not fit was a blank strip under the status bar (the phone, 2026-10-23); with it the top is always text, faded
    const ch = Math.ceil(cellH());
    if (ch && ch !== cellSet) { cellSet = ch; tc.style.setProperty('--cc-cell', ch + 'px'); fit(); }
    blank = !rows.slice(0, -1).some(x => x.trim()); // tmux's status line, the last row, does not count
    if (blank && drawn && !booting && !plain) hold(2, 'loading'); // not a shell's `clear` (the desktop, 2026-11-02: the loader and the field over it)
    if (!blank) drawn = true;
    if (back === 2) { if (blank) dark = true; else if (dark) { dark = false; clearTimeout(cap); cap = setTimeout(ready, 3000); } }
    const s = claudeScreen(rows, typed), now = Date.now();
    // at most 16 rows holding something (box, Claude's status and mode lines, a task list, tmux's line; blank rows a redraw has not reached
    // yet do not count): a misread screen cannot swallow the conversation. Not a share of the rows: with the keyboard up on a small phone the
    // box alone is two thirds of them, and on an SE with the second key row open it starts on the first row.
    const ok = r => r >= 0 && rows.slice(r).filter(x => x.trim()).length <= 16;
    let t = s.box && ok(s.box.top) ? s.box.top : -1;
    const recent = now - seen < LINGER;
    if (t >= 0 || s.choice) seen = now;
    else if (recent && ok(s.edge)) t = s.edge; // a redraw in flight: the box's top rule and prompt are there, its bottom is not yet
    choice = s.choice;
    if (s.box) boxAt = now;
    // the dialog's kind: a question (its `Chat about this` row, read or cut off), a picker, or a permission dialog. Trust carries over only to
    // the same kind, and a dialog of another kind is a new one: it came up now, and needs its own proof (security review 2026-10-26)
    const kind = !s.choice ? '' : s.picker ? (s.picker.perm ? 'perm' : s.picker.ask ? 'ask' : 'pick') : rows.some(r => /^\s*(?:❯\s*)?\d+\. Chat about this$/.test(r)) ? 'ask' : 'perm';
    if (kind !== upKind) { upKind = kind; upAt = kind ? now : 0; if (kind && now - boxAt >= LINGER) need(); } // came up with no box just before: ask the dashboard now
    if (kind && (now - dlgAt < LINGER && kind === dlgKind || front && frontAt > upAt || now - boxAt < LINGER || now - askedAt < ASKED)) { dlgAt = now; dlgKind = kind; }
    trusted = !!s.picker && dlgAt === now;
    sheet.show(trusted ? s.picker : null);
    // a question Claude asks (its `Chat about this` row) while the keyboard is up: the keyboard goes, so the terminal gets the rows to show
    // it whole and the sheet can take it (the phone, 2026-10-26: cut off at the top, it stayed in Claude's drawing)
    if (s.choice && !s.picker && document.activeElement === ta && rows.some(r => /^\s*(?:❯\s*)?\d+\. Chat about this$/.test(r))) ta.blur();
    clearTimeout(linger);
    if (t >= 0) {
      // Claude's chrome, from the box's top rule down: those rows go under the dock (a cut box, mid-redraw, changes nothing; nor does a resize
      // still settling)
      if (s.box && now - resized > SETTLE) { layout(false); hide(Math.min(16, term.rows - t)); }
      else if (s.box) { clearTimeout(settle); settle = setTimeout(scan, SETTLE - (now - resized) + 10); } // look again once the resize has settled
      top = t; shift = place(t);
      if (s.box) { // the whole box: its draft and mode are current; a cut one keeps what was read last
        held = s.box.draft || '';
        if (sent) track(rows, t);
        mode.hidden = !s.mode;
        // the chip says it short (its colour says which mode; the model chip needs the room), its label in full
        if (s.mode) { mode.textContent = s.mode.label.replace(/ (mode|permissions)$/, ''); mode.className = s.mode.cls; mode.setAttribute('aria-label', s.mode.label + ', tap to cycle'); }
        model.hidden = !s.model;
        if (s.model && modelName.textContent !== s.model.name) modelName.textContent = s.model.name;
        if (s.model && modelEffort.textContent !== s.model.effort) modelEffort.textContent = s.model.effort;
        figures(s.use);
      }
    } else if (choice || !recent) { top = -1; held = ''; shift = ''; mode.hidden = true; model.hidden = true; figures(null); if (!trusted) hide(0); if (!choice && !blank && !booting) layout(true); } // a dialog shows at once; the rest after LINGER without Claude
    else linger = setTimeout(scan, LINGER - (now - seen) + 10); // a redraw in flight: keep the last shift and chips, look again when the window ends
    if (tc.style.transform !== shift) tc.style.transform = shift;
    document.body.classList.toggle('ccclaude', top >= 0);
    if (draftText.textContent !== held) { draft.hidden = !held || sending; draftText.textContent = held; grow(); match(); } // only on a change: grow() moves the layout
    const ph = choice ? 'Pick a number, or ↑ ↓ then send…' : held ? 'Add a message, or send as it is…' : mode.className === 'sh' && top >= 0 ? 'Shell command…' : 'Message Claude…';
    if (ta.placeholder !== ph) ta.placeholder = ph;
    const show = top >= 0 || choice > 0 || recent || back > 0; // waiting for Claude back: the field stays, under the entry
    // the terminal comes into sight once what it shows is final: Claude's whole box, hidden, after any resize has settled; a dialog (nothing is
    // hidden); or no Claude, and not a box tmux has cut mid-resize either (that one is Claude, about to redraw)
    if (back === 1 && !s.box && !s.choice) back = 2;
    if (booting && back !== 1 && (s.box && t >= 0 && now - resized > SETTLE && extra === Math.min(16, term.rows - t) || choice || !back && !show && s.edge < 0)) ready();
    if (form.hidden === show) {
      form.hidden = !show;
      if (show) home();
      if (!show && document.activeElement === ta) term.focus(); // the keyboard carries on in the terminal, the one input left
    }
    // while the field is the input, xterm's own input is disabled: nothing can type into Claude's box behind it, not a tap, not the iOS
    // keyboard bar's ^/v (which walks the page's text fields), not a focus from anywhere else (the phone, 2026-10-24: a message landed in
    // Claude's box). The bar's keys do not need it: they write through term.input().
    const x = term.textarea;
    if (x && x.disabled !== show) {
      const had = document.activeElement === x;
      x.disabled = show;
      if (show && had) ta.focus();
      if (!show && document.activeElement === ta) term.focus();
    }
  };
  // before the socket opens: the row over the top edge and the rows this session's Claude had, so the first size sent is the final one
  { const ch = Math.ceil(cellH()); if (ch) { cellSet = ch; tc.style.setProperty('--cc-cell', ch + 'px'); } if (last) hide(last); }
  const later = () => { pend ||= setTimeout(scan, 30); };
  // the first output starts the entry's clock (a slow network must not use it up): Claude is taken as just seen, and the terminal shows within
  // 2.5 s whatever the screen holds. The refits before it never reached the pty (the socket sends its size when it opens): nothing to settle
  term.onWriteParsed(() => { if (!got) { got = true; resized = 0; stage.textContent = 'opening'; if (last) seen = Date.now(); cap = setTimeout(() => blank ? hold(2, 'loading') : ready(), 2500); } scan(); });
  term.onScroll(later);
  // Claude's box is hidden: the keyboard belongs to the composer, so a tap on the terminal lands there. From the touch itself (a user gesture,
  // which iOS needs to raise the keyboard), cancelled so xterm never takes the focus; a drag is a scroll, not a tap. The focus redirect stays
  // for any other way xterm gets the focus.
  let tx = 0, ty = 0;
  tc.parentElement?.addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  tc.parentElement?.addEventListener('touchend', e => {
    const p = e.changedTouches[0];
    if (top < 0 || form.hidden || !p || Math.abs(p.clientX - tx) + Math.abs(p.clientY - ty) > 10) return;
    e.preventDefault(); ta.focus();
  });
  term.textarea?.addEventListener('focus', () => { if (!form.hidden) ta.focus(); });
  // a tap the touch handler did not see (a mouse, an accessibility tap): the click is a gesture too
  // not a mouse that just selected text in the terminal: that click is the end of the selection, kept for ctrl+c
  tc.parentElement?.addEventListener('click', () => { if (!form.hidden && document.activeElement !== ta && !term.hasSelection()) ta.focus(); });
  // a refit or a new wrap height (keyboard, second key row, a growing field) moves the rows: place the shift again
  // xterm can leave its viewport off the bottom after a resize that pushed rows into its scrollback, showing an older view until the next
  // output; under tmux that scrollback is never read (the finger scrolls tmux), so the view goes back to the bottom at once
  term.onResize(() => { resized = Date.now(); term.scrollToBottom(); scan(); requestAnimationFrame(() => scan()); });
  // from the observer: the shift is placed at once (a transform: it cannot resize what is observed, and the frame paints with it), the full
  // scan a tick later (it can show or hide the field, which inside the callback would be a ResizeObserver loop: WebKit reports it)
  if (tc.parentElement) new ResizeObserver(() => { if (top >= 0) tc.style.transform = shift = place(top); clearTimeout(pend); pend = setTimeout(scan, 0); }).observe(tc.parentElement);
  // [Image #N] in the draft -> the upload it came from: each new token takes the next upload not yet matched, in order
  const imgOf = new Map();
  let nextUp = 0;
  const match = () => {
    for (const [tok] of held.matchAll(/\[Image #\d+\]/g)) if (!imgOf.has(tok) && nextUp < uploads.length) imgOf.set(tok, uploads[nextUp++]);
  };
  // the preview: every image of the draft, and the draft's text
  const prevBody = el('div', { className: 'pv-body' });
  const prev = el('div', { id: 'ccprev', role: 'dialog', 'aria-label': 'attached to your message' },
    el('div', { className: 'pv-bar' }, el('span', { className: 'pv-t' }, 'In your message'),
      el('button', { type: 'button', className: 'pv-rm', textContent: 'Remove' }), el('button', { type: 'button', className: 'pv-x', textContent: 'Close' })), prevBody);
  document.body.append(prev);
  const closePrev = () => prev.classList.remove('on');
  const remove = () => { closePrev(); scan(); if (held && !choice) term.input('\x03'); };
  draftText.addEventListener('click', () => {
    prevBody.textContent = '';
    for (const [tok] of held.matchAll(/\[Image #\d+\]/g)) {
      const u = imgOf.get(tok);
      prevBody.append(el('figure', {}, u ? el('img', { src: u.url, alt: tok }) : el('div', { className: 'pv-none', textContent: 'No preview: attached before this page was opened' }), el('figcaption', { textContent: tok + (u?.name ? ' · ' + u.name : '') })));
    }
    const rest = held.replace(/\[Image #\d+\]/g, '').trim();
    if (rest) prevBody.append(el('p', { className: 'pv-text', textContent: rest }));
    prev.classList.add('on');
  });
  prev.querySelector('.pv-x')?.addEventListener('click', closePrev);
  prev.querySelector('.pv-rm')?.addEventListener('click', remove);
  clear.addEventListener('click', remove);
  /** text from the menu's Paste: it goes where the user types. true if taken */
  const insert = t => {
    if (form.hidden || choice) return false;
    ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); grow();
    return true;
  };
  /** the dashboard's word: Claude is (or is not) the program in front in this pane */
  // an answer asked earlier than the newest one taken, yes or no, changes nothing (they can arrive out of order: an old yes must not undo a
  // newer no); a no always ends the trust
  let lastAt = 0;
  const claude = (b, at = Date.now()) => {
    if (!b) { front = false; lastAt = Math.max(lastAt, at); scan(); return; }
    if (at <= lastAt) return;
    lastAt = at; front = true; frontAt = at; scan();
  };
  /** @param {() => void} fn asks the dashboard for its word now (flows.mjs tick) */
  const ask = fn => { need = fn; };
  /** the page took the focus (a /grid pane chosen): the field while it is the input, else the terminal */
  const focus = () => { if (!form.hidden) ta.focus(); else term.focus(); };
  /** a file this page uploaded (attach.mjs), on a desktop: its token at the cursor. false while the field is not the input (a dialog): its
   *  path then goes to the terminal, as on a phone */
  const attach = (/** @type {string} */ path, /** @type {File} */ f) => {
    if (form.hidden || choice) return false;
    const image = /\.(png|jpe?g|gif|webp)$/i.test(path), kind = image ? 'image' : 'file';
    const name = f.name && f.name !== 'image.png' ? f.name : 'pasted'; // a pasted screenshot comes as image.png
    let tok = `[${kind}: ${name}]`;
    for (let n = 2; files.has(tok); n++) tok = `[${kind}: ${name} ${n}]`;
    files.set(tok, { path, image });
    const a = ta.selectionStart, b = ta.selectionEnd, before = ta.value.slice(0, a), after = ta.value.slice(b);
    ta.setRangeText((before && !/\s$/.test(before) ? ' ' : '') + tok + (/^\s/.test(after) ? '' : ' '), a, b, 'end');
    grow(); ta.focus();
    return true;
  };
  return { el: form, typing: () => document.activeElement === ta, insert, claude, ask, reboot, focus, attach };
}
