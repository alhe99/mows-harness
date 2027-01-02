// grid.mjs — the /grid view (docs/superpowers/specs/2026-10-11-grid-view-design.md, "One list" at its end): the sidebar is the only list of
// sessions, and each terminal has one bar that names it. A view (state.mjs "tab") is 1–6 panes, each pane ONE iframe of the terminal document
// mounted once and never re-inserted (moving an iframe in the DOM reloads it: pane wrappers keep creation order). Pure state in
// ../grid/state.mjs, chords in ../grid/keys.mjs. Desktop only.
import { h } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { store } from '../store.mjs';
import { hid } from '../shared.mjs';
import * as S from '../grid/state.mjs';
import { chordOf, detectMod, MODS } from '../grid/keys.mjs';
import { CSS } from '../grid/css.mjs';
import { base } from '../shared.mjs';
import { setView, WORD, ORDER, relStr, gridDesk as desktop } from './sessions.mjs';
// the shell's header is hidden on /grid (its row goes to the panes); its pages are the sidebar's last rows
const NAV = [['Grid'], ['List', '/'], ['History', '/history'], ['System', '/system'], ['Device', '/device'], ['Agents', '/agents']];

const svg = (...ds) => h('svg', { width: 14, height: 14, viewBox: '0 0 14 14', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.17, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, ds.map(d => h('path', { d })));
const BOX = 'M2.9 2.3h8.2a1.2 1.2 0 0 1 1.2 1.2v7a1.2 1.2 0 0 1-1.2 1.2H2.9a1.2 1.2 0 0 1-1.2-1.2v-7a1.2 1.2 0 0 1 1.2-1.2z';
const I = {
  x: () => svg('M10.5 3.5l-7 7', 'M3.5 3.5l7 7'),
  plus: () => svg('M2.9 7h8.2', 'M7 2.9v8.2'),
  expand: () => svg('M8.75 1.75h3.5v3.5', 'M12.25 1.75L8.2 5.8', 'M1.75 12.25L5.8 8.2', 'M5.25 12.25h-3.5v-3.5'),
  shrink: () => svg('M2.3 8.2h3.5v3.5', 'M11.7 5.8H8.2V2.3', 'M8.2 5.8l4-4', 'M1.75 12.25l4-4'),
  panel: () => svg(BOX, 'M5.25 2.3v9.4'),
  split: () => svg(BOX, 'M7 2.3v9.4'),
  folder: () => svg('M11.7 11.7a1.2 1.2 0 0 0 1.2-1.2V4.7a1.2 1.2 0 0 0-1.2-1.2H7.1l-1.3-1.7H2.3a1.2 1.2 0 0 0-1.2 1.2v7.5a1.2 1.2 0 0 0 1.2 1.2z'),
  pen: () => svg('M9.3 2.3l2.4 2.4-7 7H2.3V9.3z'),
  go: () => svg('M2.9 7h8.2', 'M7 2.9L11.1 7 7 11.1'),
};
// an icon button: the title is its name. The click stops at the button itself: one in a row may be gone (re-rendered) before a wrapper hears it
const ib = (cls, title, icon, onClick, more) => h('button', { class: 'gib ' + cls, type: 'button', title, 'aria-label': title, onClick: e => { e.stopPropagation(); onClick(); }, ...more }, icon());
const mint = () => [...crypto.getRandomValues(new Uint8Array(4))].map(b => b.toString(16).padStart(2, '0')).join('');

const st = signal(/** @type {S.State|null} */ (null));
const parked = signal(/** @type {Set<string>} */ (new Set()));
const tick = signal(0);
const tabids = new Map();   // session name -> this pane's 8-hex tab id, minted once per mount (never persisted: a reload is a new client)
let saveT = 0, noteT = 0;
const dispatch = f => { const next = f(st.value); if (next !== st.value) st.value = next; };
const labelOf = (f, name) => (f ? (f.kind === 'service' ? f.name : f.label || f.proj || f.name) : S.isPicker(name) ? 'new session' : name.replace(/^cc-[^-]+-/, ''));
const dot = state => h('span', { class: 'gdot', 'data-state': state, role: 'img', 'aria-label': WORD[state] || state });
const fleetMap = () => new Map(store.fleet.value.map(f => [f.name, f]));
// a drag: pointer capture on the handle, every iframe ignores the pointer meanwhile (#grid.drag); onMove gets the pointer's x, which becomes
// the handle's left edge. It ends on pointerup, pointercancel or a lost capture (released off the window), whichever comes first.
const ENDS = ['pointerup', 'pointercancel', 'lostpointercapture'];
function drag(e, onMove) {
  if (e.button !== 0) return;
  const el = /** @type {HTMLElement} */ (e.currentTarget), g = document.getElementById('grid');
  el.setPointerCapture(e.pointerId);
  g?.classList.add('drag');
  const move = ev => onMove(ev.clientX);
  const end = () => { el.removeEventListener('pointermove', move); for (const n of ENDS) el.removeEventListener(n, end); g?.classList.remove('drag'); };
  el.addEventListener('pointermove', move); for (const n of ENDS) el.addEventListener(n, end);
  e.preventDefault();
}
const postMod = () => { for (const f of document.querySelectorAll('iframe.gfr')) /** @type {HTMLIFrameElement} */ (f).contentWindow?.postMessage({ t: 'grid-mod', mod: st.value.mod }, location.origin); };
const focusPaneFrame = () => setTimeout(() => /** @type {HTMLElement|null} */ (document.querySelector('.gw:not([hidden]) .gp.on iframe'))?.focus(), 0);
// a click that picks a pane (a row, split, a pane header or its buttons, a tab) hands it the keyboard: the button or row that was clicked
// would keep the focus otherwise and typing would go nowhere (2026-10-12). The frame's own document moves it on to xterm (term.mjs).
const go = f => { dispatch(f); focusPaneFrame(); };
const focused = s => { const t = s.tabs.find(t => t.id === s.active); return t && t.panes[t.focus]; };
// a decoded chord (keys.mjs), from this document or from a pane. tab:n and tabrel:±1 walk the sidebar's rows as they are on screen (or would
// be, while it is hidden). A chord that moves the focus (row, pane, close) hands the keyboard to the newly focused terminal: typing resumes
// there, and its forwarder sends the next chord from the right pane
const act = key => {
  dispatch(s => {
    const m = /^tab(rel)?:(-?\d)$/.exec(key);
    if (m) {
      const ns = sideRows().filter(r => r.checkVisibility()).map(r => r.dataset.name), i = ns.indexOf(focused(s));
      const n = ns[m[1] ? (i < 0 && m[2] < 0 ? ns.length - 1 : (i + +m[2] + ns.length) % ns.length) : m[2] - 1];
      return n ? S.openTab(s, n) : s;
    }
    if (key === 'pane:-1' || key === 'pane:1') return S.stepPane(s, +key.slice(5));
    if (key === 'zoom') return S.toggleZoom(s);
    if (key === 'sidebar') return S.toggleSidebar(s);
    if (key === 'close') { const t = s.tabs.find(t => t.id === s.active); return t ? S.closePane(s, t.id, t.focus) : s; }
    return s;
  });
  if (/^(tab|tabrel|pane):|^close$/.test(key)) focusPaneFrame();
};
const typing = () => { const t = document.activeElement; return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || /** @type {HTMLElement} */ (t).isContentEditable); };
function onKey(e) {
  if (e.defaultPrevented || !st.value) return;
  const key = chordOf(e, st.value.mod);
  if (key) { if (typing()) return; e.preventDefault(); act(key); return; }
  if (typing() || e.altKey || e.ctrlKey || e.metaKey) return;
  if (/^[1-9]$/.test(e.key)) { e.preventDefault(); act('tab:' + e.key); }
  else if (e.key === 'z') { e.preventDefault(); act('zoom'); }
  else if (e.key === 'Escape') { if (st.value.tabs.find(t => t.id === st.value.active)?.zoom != null) act('zoom'); }
}
// picker panes: every 2 s ask /a/tab which session the picker's tmux client sits in; once it is one the fleet knows, the pane becomes
// that session (its iframe reloads into a plain attach, which takes the client over from the picker's). A session already open in another
// pane closes there first (state.renamePane). Nothing to ask while no picker is open.
function pollPickers() {
  const s = st.value; if (!s) return;
  for (const name of s.tabs.flatMap(t => t.panes).filter(S.isPicker)) {
    const id = tabids.get(name); if (!id) continue;
    fetch(`/a/tab?tab=${id}`).then(r => r.json()).then(({ session }) => {
      if (session && fleetMap().has(session) && st.value && S.find(st.value, name)) dispatch(x => S.renamePane(x, name, session));
    }).catch(() => {});
  }
}
function onMsg(e) {
  if (e.origin !== location.origin || !e.data || e.data.t !== 'grid-key' || typeof e.data.key !== 'string') return;
  const f = [...document.querySelectorAll('iframe.gfr')].find(x => /** @type {HTMLIFrameElement} */ (x).contentWindow === e.source);
  const name = f?.closest('.gp')?.getAttribute('data-name');
  if (name) { const at = S.find(st.value, name); if (at) dispatch(s => S.focusPane(s, at.tab, at.i)); }
  act(e.data.key);
}
// an iframe taking focus is the one event the parent sees of a click inside a terminal: it also closes the Split list (the popover's
// own click-outside never sees a click in a frame)
// (and the one that follows our own focusPaneFrame: that pane is the focused one already, so nothing is dispatched, which also keeps a notice
// such as a refused split on screen instead of clearing it with the no-op update)
function onBlur() { setTimeout(() => { document.querySelector('#gpick:popover-open')?.hidePopover(); const a = document.activeElement; if (a && a.classList.contains('gfr')) { const name = a.closest('.gp')?.getAttribute('data-name'); const s = st.value, at = name && s && S.find(s, name); if (at && (at.tab !== s.active || s.tabs.find(t => t.id === at.tab)?.focus !== at.i)) dispatch(x => S.focusPane(x, at.tab, at.i)); } }, 0); }
// parking (spec: 10 min hidden): a tab off screen for S.CAPS.park ms unmounts its panes (their sockets close) and shows the .gpark
// placeholder until its row is clicked. The page hidden that long parks every tab, the one on screen included (a background browser tab holds no
// sockets); back on screen, that one remounts at once and the others stay parked until clicked. Swept every minute and on every state
// change (an active-tab change starts or clears a tab's hidden clock at once)
const hiddenAt = new Map(); // tab id -> ms it was last hidden (runtime only)
let pageHiddenAt = 0;
function sweep() {
  const s = st.value; if (!s) return;
  const now = Date.now(), p = new Set(parked.value), away = pageHiddenAt > 0 && now - pageHiddenAt >= S.CAPS.park;
  for (const t of s.tabs) {
    if (away) { p.add(t.id); continue; }
    if (t.id === s.active) { hiddenAt.delete(t.id); p.delete(t.id); continue; }
    if (!hiddenAt.has(t.id)) hiddenAt.set(t.id, now);
    else if (now - hiddenAt.get(t.id) >= S.CAPS.park) p.add(t.id);
  }
  for (const id of p) if (!s.tabs.some(t => t.id === id)) p.delete(id);
  if (p.size !== parked.value.size || [...p].some(x => !parked.value.has(x))) parked.value = p;
}
function onVis() {
  if (document.visibilityState === 'hidden') { pageHiddenAt = Date.now(); return; }
  if (pageHiddenAt && Date.now() - pageHiddenAt >= S.CAPS.park && st.value) {
    // the sweep parked every tab if it ran meanwhile (a suspended laptop runs none): all but the one on screen stay parked, that one remounts
    parked.value = new Set(st.value.tabs.map(t => t.id).filter(id => id !== st.value.active));
    for (const t of st.value.tabs) hiddenAt.set(t.id, Date.now());
  }
  pageHiddenAt = 0;
}

// kill a session from its sidebar row: closes its pane here too (an ended pane is no use); the fleet stream drops the row
const closeName = name => s => { const at = S.find(s, name); return at ? S.closePane(s, at.tab, at.i) : s; };
// drag a row (a press that travels > 6 px): released over the panes it splits beside them, over another row it takes that place. The click that follows a drag is swallowed (rowDragged)
let rowDragged = false;
// the row under the pointer that a dragged row can take the place of (not itself, not a service row): in its own group, or by project in
// another one (the groups move then). A group by state is not a choice, and splits across projects always come first
const SIDE = 'Side by side';
const rowTarget = (ev, el) => {
  const r = /** @type {HTMLElement|null} */ (document.elementFromPoint(ev.clientX, ev.clientY)?.closest('#gsb .gr:not(.gsvc)')); if (!r || r === el) return null;
  const a = el.closest('.gg'), b = r.closest('.gg');
  return a === b || (st.value.byProj && a.dataset.k !== SIDE && b.dataset.k !== SIDE) ? r : null;
};
const sideRows = () => /** @type {HTMLElement[]} */ ([...document.querySelectorAll('#gsb .gr:not(.gsvc)')]);
// a press that travels more than 6 px is a drag: the element dims, iframes ignore the pointer and the panes show the drop target (#grid.drag,
// .tabdrag); over(ev) runs on each move of it, up(ev) on its release, done() whichever way it ends. A press that never moved is a click.
function press(e, up, over, done) {
  const el = /** @type {HTMLElement} */ (e.currentTarget), x0 = e.clientX, y0 = e.clientY, grid = document.getElementById('grid'); let moved = false;
  el.setPointerCapture(e.pointerId);
  const move = ev => { if (!moved && (Math.abs(ev.clientX - x0) > 6 || Math.abs(ev.clientY - y0) > 6)) { moved = true; el.classList.add('dragging'); grid?.classList.add('drag', 'tabdrag'); } if (moved) over?.(ev); };
  const end = () => { done?.(); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', fin); el.removeEventListener('pointercancel', end); el.classList.remove('dragging'); grid?.classList.remove('drag', 'tabdrag'); };
  const fin = ev => { end(); if (moved) up(ev); };
  el.addEventListener('pointermove', move); el.addEventListener('pointerup', fin); el.addEventListener('pointercancel', end);
}
function rowDrag(e, name) {
  if (e.button || /** @type {HTMLElement} */ (e.target).closest('button, form')) return;
  const el = /** @type {HTMLElement} */ (e.currentTarget);
  rowDragged = false;
  // over another row: a line where it would land, under the target (dragged down) or above it; across groups the line marks the whole group
  let mark = null;
  const unmark = () => { mark?.classList.remove('gdb', 'gda'); mark = null; };
  press(e, ev => {
    rowDragged = true; setTimeout(() => { rowDragged = false; }, 0);
    const r = rowTarget(ev, el);
    if (r) { dispatch(s => S.setOrder(s, S.placeRow(sideRows(), el, r, x => x.closest('.gg') || x).map(x => x.dataset.name))); return; } // the rows themselves: a row's group is its <details>
    const at = /** @type {HTMLElement|null} */ (document.elementFromPoint(ev.clientX, ev.clientY));
    if (at?.closest('.gw, .gempty')) go(s => S.split(s, name));
  }, ev => {
    unmark(); const r = rowTarget(ev, el); if (!r) return;
    const rows = sideRows(), g = r.closest('.gg');
    mark = g && g !== el.closest('.gg') ? g : r; mark.classList.add(rows.indexOf(r) > rows.indexOf(el) ? 'gda' : 'gdb');
  }, unmark);
}
// a form of a row, sent in place: the fleet stream brings the result. Not shared.mjs act(): that closes the nearest <details>, here the group
const send = e => { e.preventDefault(); const f = e.currentTarget; fetch(f.action, { method: 'POST', body: new URLSearchParams(/** @type {any} */ (new FormData(f))), redirect: 'manual' }).catch(() => {}); };
const inRow = esc => ({ onClick: e => e.stopPropagation(), onKeyDown: e => { e.stopPropagation(); if (e.key === 'Escape') esc(); } });
const Kill = ({ f, q, done }) => h('form', { class: 'gkc', method: 'post', action: '/a/kill', role: 'group', 'aria-label': 'confirm kill', ...inRow(done), onSubmit: e => { send(e); done(); go(closeName(f.name)); } },
  hid('name', f.name), hid('back', base() + '/grid'), h('span', { class: 'gkq' }, q),
  h('button', { class: 'gkno', type: 'button', onClick: done, ref: el => el?.focus() }, 'Cancel'), h('button', { class: 'gkyes', type: 'submit' }, 'Kill It'));
// q: the group is "waiting", so the row has its second line (the question; while the order is held, the word once it is answered)
function Row({ f, cur, on, q }) {
  const [ren, setRen] = useState(false); // rename: the pencil (shown on hover, like kill) turns the label into an input; Enter posts /a/label, the fleet stream brings the new label; Escape or blur cancels
  // kill: the × asks first, in the row, as the list view's Kill -> Kill It does; focus starts on cancel so a stray Enter keeps the session.
  // Opening beside is also on shift+click and on dragging a row
  const [kill, setKill] = useState(false);
  return h('div', { class: 'gr', 'data-name': f.name, 'data-state': f.state, 'aria-current': cur ? 'true' : undefined, tabIndex: 0,
      onPointerDown: e => rowDrag(e, f.name),
      onClick: e => { if (!rowDragged) go(s => (e.shiftKey ? S.split(s, f.name) : S.openTab(s, f.name))); },
      onKeyDown: e => { if (e.key === 'Enter') go(s => S.openTab(s, f.name)); } },
    dot(f.state),
    ren ? h('form', { class: 'grn', method: 'post', action: '/a/label', ...inRow(() => setRen(false)), onSubmit: e => { send(e); setRen(false); } },
        hid('name', f.name), h('input', { name: 'label', value: f.label || '', maxlength: 60, placeholder: 'session name', 'aria-label': 'session name', autocomplete: 'off', ref: el => el && requestAnimationFrame(() => { el.focus(); el.select(); }), onBlur: () => setRen(false) }))
      : h('span', { class: 'lb', 'data-f': 'label' }, labelOf(f, f.name)),
    ren || kill ? null : h('span', { class: 'fst', 'data-f': 'meta', title: `${WORD[f.state]} ${relStr(f.rel)}` }, (f.state === 'paused' ? 'paused ' : '') + relStr(f.rel)),
    ren || kill ? null : h('span', { class: 'gacts' },
      on ? null : ib('gadd', 'Open beside', I.split, () => go(s => S.split(s, f.name))),
      ib('gren', 'Rename', I.pen, () => setRen(true)),
      ib('gkill', 'Kill session', I.x, () => setKill(true))),
    kill ? h(Kill, { f, q: 'Kill it? The process ends now; the transcript stays, resume anytime.', done: () => setKill(false) })
      : q && !ren ? h('span', { class: 'fsnip', 'data-f': 'snip' }, f.state === 'needs-you' ? f.snippet : WORD[f.state]) : null);
}

// a tmux session with no claude in it (servers an agent parked there): not an agent row — no state, no rename, and not clickable
// (2026-10-14: its tab was an empty shell, nothing to open). The window names say what runs; kill keeps its confirm.
function ServiceRow({ f }) {
  const [kill, setKill] = useState(false);
  const wins = f.wins || [], up = wins.some(w => w.up);
  // nothing running in any window: "stopped", and the countdown to the server's auto-close (core.mjs svcPlan) when one is set
  const left = f.closeAt ? Math.max(1, Math.ceil((f.closeAt - Date.now()) / 60_000)) : 0;
  return h('div', { class: 'gr gsvc', 'data-name': f.name, 'data-kind': 'service', 'data-up': up ? '1' : '0',
      title: `tmux session ${f.name}: ${wins.map(w => `${w.n} ${w.up ? 'running' : 'stopped'}`).join(', ')}${left ? ` · closes on its own in ${left}m` : ''}` },
    h('span', { class: 'lb', 'data-f': 'label' }, f.name),
    up || kill ? null : h('span', { class: 'gsst', 'data-f': 'status', 'data-close': left ? '1' : undefined }, left ? `closes in ${left}m` : 'stopped'),
    kill ? null : h('span', { class: 'gwins', 'data-f': 'meta' }, wins.map(w => h('span', { class: 'gwin', key: w.n, 'data-up': w.up ? '1' : '0' }, w.n))),
    kill ? null : ib('gkill', 'Kill session', I.x, () => setKill(true)),
    kill ? h(Kill, { f, q: 'Kill it? Every server in it stops now.', done: () => setKill(false) })
      : null);
}

// the order holds still under the hand: a move over the list (or the keyboard in it) keeps every row in the group it is in until the pointer
// leaves, or rests 4 s; never while a row is being renamed or a kill confirmed, or the Split list is open. Dots and times stay live.
let held = /** @type {Map<string, string>|null} */ (null), heldT = 0;
const free = () => { clearTimeout(heldT); if (document.querySelector('#gsb form, #gpick:popover-open')) heldT = setTimeout(free, 1000); else if (held) { held = null; tick.value++; } };
const hold = () => { held ||= new Map(store.fleet.value.map(f => [f.name, f.state])); clearTimeout(heldT); heldT = setTimeout(free, 4000); };
const stOf = f => held?.get(f.name) || f.state;
// rows in a fixed order inside a group: as dragged (S.placeRow), then oldest-opened first, services after the agents
const svc = f => (f.kind === 'service' ? 1 : 0);
const sorted = s => { const rank = S.rankOf(s.order), r = f => Math.min(rank(f.name), 1e9); return [...store.fleet.value].sort((a, b) => svc(a) - svc(b) || r(a) - r(b) || (a.born || 0) - (b.born || 0) || a.name.localeCompare(b.name)); };
const GROUP = { 'needs-you': 'Your turn', working: 'Working', paused: 'Idle', idle: 'Idle' };
const tops = new Map(); // row name -> its offsetTop at the last render

function Sidebar() {
  tick.value;
  const s = st.value, fm = fleetMap(), cur = focused(s), seen = new Set();
  const groups = new Map((s.byProj ? [SIDE] : ['Your turn', 'Working', 'Idle']).map(k => [k, []]));
  for (const f of sorted(s)) {
    if (seen.has(f.name)) continue;
    // a split is one block: every member under one border, in the group of its most urgent one
    const t = s.tabs.find(t => t.panes.length > 1 && t.panes.includes(f.name)), fs = t ? t.panes.map(n => fm.get(n)).filter(Boolean) : [f];
    for (const x of fs) seen.add(x.name);
    const k = s.byProj ? (fs.some(x => x.proj !== f.proj) ? SIDE : f.proj || 'other') : svc(f) ? 'Services' : GROUP[fs.map(stOf).sort((a, b) => ORDER[a] - ORDER[b])[0]];
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push([t, fs]);
  }
  // rows glide to their new place (offsetTop: a scroll is not a move)
  useLayoutEffect(() => {
    const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('#gsb .gr'))) {
      const n = el.dataset.name, y = el.offsetTop, d = tops.get(n) - y; tops.set(n, y);
      if (d && !still) el.animate({ transform: [`translateY(${d}px)`, 'none'] }, { duration: 200, easing: 'cubic-bezier(.32,.72,0,1)' });
    }
  });
  const row = on => f => svc(f) ? h(ServiceRow, { key: f.name, f }) : h(Row, { key: f.name, f, cur: f.name === cur, on, q: stOf(f) === 'needs-you' && !!(f.snippet || f.state !== 'needs-you') });
  return h('aside', { id: 'gsb', 'aria-label': 'Sessions' },
    h('div', { class: 'ghd' }, h('b', null, 'mows'),
      ib('', 'Group by project', I.folder, () => dispatch(s => S.setByProj(s, !s.byProj)), { id: 'ggroup', 'aria-pressed': String(s.byProj) }),
      ib('gnew', 'New session', I.plus, () => go(S.newPane)),
      ib('gsbt', `Hide the list (${MODS[s.mod]}B)`, I.panel, () => go(S.toggleSidebar))), // sharing a screen: the session list off
    h('div', { class: 'glist', onPointerMove: hold, onFocusIn: hold, onPointerLeave: free },
      [...groups].map(([k, bs]) => bs.length ? h('details', { class: 'gg', 'data-k': k, open: true, key: k },
        h('summary', { onClick: () => tops.clear() }, k, h('span', null, bs.flatMap(b => b[1]).filter(f => s.byProj || svc(f) || GROUP[stOf(f)] === k).length)),
        bs.map(([t, fs]) => { const on = !!t && t.id === s.active; return fs.length > 1 ? h('div', { class: on ? 'gduo on' : 'gduo', role: 'group', 'aria-label': SIDE, key: t.id }, fs.map(row(on))) : row(on || fs[0].name === cur)(fs[0]); })) : null),
      fm.size ? null : h('p', null, 'No sessions are running. Start one with +.')),
    h('nav', { class: 'gpages', 'aria-label': 'Pages' }, NAV.map(([t, p]) => h('a', { href: p && base() + p, 'data-p': t, 'aria-current': p ? undefined : 'page', onClick: t === 'List' ? () => setView('list') : undefined }, t))));
}

// the Split button's list: every session that is not on screen, the waiting ones first
function Pick({ s, tab, fm }) {
  const fs = sorted(s).filter(f => !svc(f) && !tab.panes.includes(f.name)).sort((a, b) => ORDER[stOf(a)] - ORDER[stOf(b)]);
  return h('div', { id: 'gpick', popover: '' }, h('p', null, fs.length ? `Open beside ${labelOf(fm.get(tab.panes[tab.focus]), tab.panes[tab.focus])}` : 'No other session is running'),
    fs.map((f, i) => h('button', { type: 'button', key: f.name, 'data-name': f.name, autofocus: !i, onClick: () => { document.getElementById('gpick').hidePopover(); go(s => S.split(s, f.name)); } },
      dot(f.state), h('span', { class: 'lb' }, labelOf(f, f.name)), h('span', { class: 'fst' }, `${WORD[f.state]} ${relStr(f.rel)}`))));
}
const showList = s => (s.sb ? null : ib('gsbt', `Show the list (${MODS[s.mod]}B)`, I.panel, () => go(S.toggleSidebar)));

// the bar over a terminal says what the sidebar cannot: which of several terminals this is, and its state once the sidebar is hidden
function Pane({ s, tab, i, name, f, hiddenByZoom, cell }) {
  if (!tabids.has(name)) tabids.set(name, mint());
  const on = tab.focus === i, state = f ? f.state : 'ended', picker = S.isPicker(name), many = tab.panes.length > 1, label = labelOf(f, name), stated = many || !s.sb;
  const first = !s.sb && i === (tab.zoom ?? 0), next = first && sorted(s).find(x => x.state === 'needs-you' && !tab.panes.includes(x.name));
  return h('div', { class: `gp${on ? ' on' : ''}${state === 'needs-you' ? ' needs' : ''}${f || picker ? '' : ' ended'}`, 'data-name': name, role: 'group', 'aria-label': label, style: hiddenByZoom ? 'display:none' : cell,
      onPointerDown: e => (/** @type {HTMLElement} */ (e.target).closest('.gsplit') ? dispatch : go)(s => S.focusPane(s, tab.id, i)) }, // Split keeps the keyboard for its list: a frame taking it closes the list (onBlur)
    h('header', { class: 'gph' }, first ? showList(s) : null,
      stated && f ? dot(state) : null, h('b', null, label),
      f ? stated && state === 'needs-you' ? h('span', { class: 'gst' }, `waiting ${relStr(f.rel)}`) : null : picker ? null : h('span', { class: 'gst' }, 'ended'),
      !many && f && f.proj !== label ? h('span', { class: 'gpj' }, f.proj) : null, h('span', { class: 'gsp' }),
      next ? h('button', { class: 'gtb gnext', type: 'button', onClick: () => go(s => S.openTab(s, next.name)) }, h('span', null, `Next waiting: ${labelOf(next, next.name)}`), I.go()) : null,
      h('button', { class: many ? 'gib gsplit' : 'gtb gsplit', type: 'button', title: 'Split', 'aria-label': `Open another session beside ${label}`, popovertarget: 'gpick', disabled: tab.panes.length >= S.CAPS.panes,
        onClick: e => { hold(); const r = e.currentTarget.getBoundingClientRect(), p = document.getElementById('gpick').style; p.top = r.bottom + 6 + 'px'; p.left = Math.max(8, r.right - 264) + 'px'; } }, I.split(), many ? null : 'Split'),
      many ? ib('gzoom', tab.zoom === i ? 'Back to the split' : 'Show only this one', tab.zoom === i ? I.shrink : I.expand, () => go(s => S.toggleZoom(S.focusPane(s, tab.id, i)))) : null,
      many || !f ? ib('gclose', many ? 'Remove from the split' : 'Close', I.x, () => go(s => S.closePane(s, tab.id, i))) : null), // the session keeps running and stays in the list
    h('iframe', { class: 'gfr', src: picker ? `/term/?arg=menu&arg=&arg=${tabids.get(name)}&v=3` : `/term/?arg=attach&arg=${encodeURIComponent(name)}&arg=${tabids.get(name)}&v=3`, title: picker ? 'new session' : name, onLoad: postMod }));
}

// the handle between columns k and k+1: the pointer's x as its new left edge sets column k's width, the pair keeps its sum, each stays >= minCol px
function colDrag(e, tab, k) {
  const g = /** @type {HTMLElement} */ (e.currentTarget).parentElement, n = tab.cols.length, W = g.clientWidth - 6 * (n - 1), left = g.getBoundingClientRect().left + g.clientLeft;
  const before = tab.cols.slice(0, k).reduce((a, b) => a + b, 0) * W, pair = (tab.cols[k] + tab.cols[k + 1]) * W, min = S.CAPS.minCol;
  drag(e, x => { const px = Math.min(Math.max(min, x - left - before - 6 * k), pair - min), cols = [...tab.cols]; cols[k] = px / W; cols[k + 1] = (pair - px) / W; dispatch(s => S.setCols(s, tab.id, cols)); });
}

// panes are placed by explicit grid cells and the handles come after every pane in the DOM: a handle appearing or going (the column count
// changes with the pane count) never shifts or reorders a pane wrapper, so no iframe is moved. Handles exist only while the tab is not zoomed.
function Tab({ s, tab, active, fm }) {
  const isParked = parked.value.has(tab.id), zoomed = tab.zoom != null, n = tab.cols.length, rows = Math.ceil(tab.panes.length / n) || 1;
  const cols = zoomed ? '1fr' : tab.cols.map(c => `minmax(${S.CAPS.minCol}px,${c}fr)`).join(' 6px ');
  return h('div', { class: zoomed ? 'gw z' : 'gw', 'data-tab': tab.id, hidden: !active, style: `grid-template-columns:${cols};grid-template-rows:repeat(${zoomed ? 1 : rows},minmax(0,1fr))` },
    isParked ? h('div', { class: 'gpark' }, 'parked') : [
      ...tab.panes.map((name, i) => h(Pane, { key: name, s, tab, i, name, f: fm.get(name), hiddenByZoom: zoomed && tab.zoom !== i, cell: zoomed ? '' : `grid-area:${(i / n | 0) + 1}/${2 * (i % n) + 1}` })),
      ...(zoomed ? [] : tab.cols.slice(1).map((_, k) => h('div', { class: 'gh', 'data-k': k, key: 'h' + k, style: `grid-column:${2 * k + 2}`, onPointerDown: e => colDrag(e, tab, k) })))]);
}

export default function Grid() {
  // desktop-ness is decided at mount and only ever turns on: a desktop window narrowed for a moment (snapped to half a screen) keeps its
  // panes, since unmounting them would drop every socket and reload every terminal; a window opened narrow mounts the grid once widened
  const [ok, setOk] = useState(desktop);
  useEffect(() => {
    if (ok) return;
    const on = () => { if (desktop()) setOk(true); }, mq = matchMedia('(pointer:fine)');
    addEventListener('resize', on); mq.addEventListener('change', on);
    return () => { removeEventListener('resize', on); mq.removeEventListener('change', on); };
  }, [ok]);
  useLayoutEffect(() => {
    if (!ok) return;
    const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    document.body.classList.add('gridv');
    const live = new Set(store.fleet.value.map(f => f.name));
    const { state, dropped } = S.load(localStorage, live, detectMod());
    st.value = dropped.length ? { ...state, notice: `dropped ${dropped.length} ended session${dropped.length === 1 ? '' : 's'}` } : state;
    // /grid?open=<session>: a row of the home page (sessions.mjs attach) lands here; that session is put on screen (in its split, if it has
    // one), the keyboard goes to it, and the query leaves the URL so a reload is the plain grid
    const open = new URLSearchParams(location.search).get('open');
    if (open && live.has(open)) { st.value = { ...S.openTab(st.value, open), notice: st.value.notice }; history.replaceState(history.state, '', location.pathname); focusPaneFrame(); }
    /** @type {any} */ (window).__grid = { state: () => st.value, dispatch, fleet: () => store.fleet.value, sweep, parked: () => [...parked.value] };
    return () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(x => x !== sheet); document.body.classList.remove('gridv'); st.value = null; tabids.clear(); tops.clear(); held = null; clearTimeout(heldT); clearTimeout(noteT); parked.value = new Set(); hiddenAt.clear(); pageHiddenAt = 0; delete (/** @type {any} */ (window)).__grid; };
  }, [ok]);
  useEffect(() => {
    if (!ok) return;
    const un = st.subscribe(s => { if (!s) return; clearTimeout(saveT); saveT = setTimeout(() => S.save(localStorage, s), 250); clearTimeout(noteT); if (s.notice) noteT = setTimeout(() => dispatch(x => ({ ...x, notice: '' })), 6000); sweep(); });
    const t = setInterval(() => { tick.value++; }, 30000), sw = setInterval(sweep, 60000), pk = setInterval(pollPickers, 2000);
    document.addEventListener('keydown', onKey); addEventListener('message', onMsg); addEventListener('blur', onBlur); document.addEventListener('visibilitychange', onVis); addEventListener('pageshow', onVis); // spec s8: pageshow / visible both remount
    return () => { un(); clearInterval(t); clearInterval(sw); clearInterval(pk); clearTimeout(saveT); document.removeEventListener('keydown', onKey); removeEventListener('message', onMsg); removeEventListener('blur', onBlur); document.removeEventListener('visibilitychange', onVis); removeEventListener('pageshow', onVis); };
  }, [ok]);
  if (!ok) return h('div', { 'data-view': 'grid-phone' }, 'The grid is a desktop view (a mouse and a window at least 1024 px wide). ', h('a', { href: '/' }, 'Back to sessions'));
  const s = st.value;
  if (!s) return null;
  const fm = fleetMap(), tab = s.tabs.find(t => t.id === s.active);
  return h('div', { id: 'grid', class: s.sb ? undefined : 'nosb', style: `--gsb:${s.sidebar}px` },
    h(Sidebar, null),
    h('div', { id: 'gh-sb', title: 'drag to resize · double-click to reset',
      onPointerDown: e => { const left = document.getElementById('gsb').getBoundingClientRect().left; drag(e, x => dispatch(s => S.setSidebar(s, x - left))); },
      onDblClick: () => dispatch(s => S.setSidebar(s, 256)) }),
    h('main', { id: 'gmain' },
      tab ? null : h('div', { class: 'gempty' }, showList(s), fm.size ? 'Pick a session to open it here.' : 'Start a session with + in the list.'),
      [...s.tabs].sort((a, b) => +a.id.slice(1) - +b.id.slice(1)).map(t => h(Tab, { key: t.id, s, tab: t, active: t === tab, fm })),
      tab ? h(Pick, { s, tab, fm }) : null,
      h('div', { id: 'gnotice', role: 'status', hidden: !s.notice }, s.notice)));
}
