// SPDX-License-Identifier: AGPL-3.0-or-later
// The sealed box a block of somebody's own runs in, and the few words it and the window say to each other.
//
// The box is a page at an address of its own (src/main/parts/make.ts answers it), in a frame that may run a script and do
// nothing else: another origin, another process, no network, no pictures but its own, nowhere to go. The block's code is
// sent in by message, so an error's line is the line of that code. What a block says back is only words, checked here:
// whatever is running in the frame could have said it.

export const BLOCK_HOST = 'block-';

/** What the box may do, as the browser holds it to. */
export const BLOCK_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data:',
  // Ironleaf's own letters, and nothing else.
  'font-src nv-frame://local',
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  'sandbox allow-scripts',
].join('; ');

/** Nothing a page may ask the computer for is for a block, whatever the rest of the window has been allowed. */
export const BLOCK_PERMISSIONS = ['camera', 'microphone', 'geolocation', 'display-capture', 'clipboard-read', 'clipboard-write', 'fullscreen', 'usb', 'serial', 'hid', 'bluetooth', 'midi', 'payment', 'screen-wake-lock', 'web-share', 'storage-access', 'publickey-credentials-get', 'idle-detection', 'local-fonts']
  .map((p) => `${p}=()`)
  .join(', ');

/** The most of anything a block may say or be. */
export const BLOCK_LIMITS = { name: 60, value: 2000, lines: 200, changes: 200, code: 200_000, height: 1600, aSecond: 120, still: 200_000 } as const;

export type BlockLine = [name: string, value: string];

/** What the frame is told. */
export type ToBlock =
  | { nv: 'start'; html: string; css: string; js: string; lines: BlockLine[]; look: BlockLook; locale: string; canEdit: boolean }
  | { nv: 'lines'; lines: BlockLine[]; sets: number }
  | { nv: 'look'; look: BlockLook }
  | { nv: 'beat'; n: number }
  | { nv: 'still' };

export interface BlockLook {
  dark: boolean;
  calm: boolean;
  /** The app's colours, letters, sizes and spaces, by their own names. */
  tokens: Record<string, string>;
  /** @font-face rules for the letters it is set in. */
  fonts: string;
}

/** A line given a value, taken away with null, or given another name in the same place. */
export type BlockChange = [name: string, value: string | null, to?: string];

/** What the frame may say. */
export type FromBlock =
  | { nv: 'ready' }
  | { nv: 'started' }
  | { nv: 'drawn' }
  | { nv: 'set'; changes: BlockChange[] }
  | { nv: 'size'; height: number }
  | { nv: 'beat'; n: number }
  | { nv: 'wrong'; words: string; line: number }
  | { nv: 'still'; html: string }
  | { nv: 'out' };

/** A line's name as a block may write it: words on one line that can't end the block or be read as a mark. */
export function cleanName(name: unknown): string {
  if (typeof name !== 'string') return '';
  const s = name.slice(0, 400).replace(/[\p{Cc}\u2028\u2029:]+/gu, ' ').replace(/ {2,}/g, ' ').trim().slice(0, BLOCK_LIMITS.name).trim();
  return /^[\p{L}\p{N}\p{Extended_Pictographic}$£€(“"'’&+@]/u.test(s) ? s : '';
}
export const cleanValue = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value).slice(0, BLOCK_LIMITS.value).replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim() : '';

/** A message from a frame as something the window can act on; null when it is not one of the few it may send. */
export function readFromBlock(data: unknown): FromBlock | null {
  if (!data || typeof data !== 'object') return null;
  const m = data as Record<string, unknown>;
  const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  switch (m.nv) {
    case 'ready':
    case 'started':
    case 'drawn':
    case 'out':
      return { nv: m.nv };
    case 'size':
      return { nv: 'size', height: Math.min(BLOCK_LIMITS.height, Math.max(0, Math.ceil(number(m.height)))) };
    case 'beat':
      return { nv: 'beat', n: number(m.n) };
    case 'wrong':
      return { nv: 'wrong', words: cleanValue(m.words).slice(0, 300) || 'It stopped without saying why.', line: Math.max(0, Math.floor(number(m.line))) };
    case 'still':
      return typeof m.html === 'string' && m.html.length <= BLOCK_LIMITS.still ? { nv: 'still', html: m.html } : null;
    case 'set': {
      if (!Array.isArray(m.changes) || m.changes.length > BLOCK_LIMITS.changes) return null;
      const changes: BlockChange[] = [];
      for (const c of m.changes) {
        if (!Array.isArray(c)) return null;
        const name = cleanName(c[0]);
        const to = c[2] === undefined ? undefined : cleanName(c[2]);
        if (!name || to === '') return null;
        const value = c[1] === null ? null : cleanValue(c[1]);
        changes.push(to ? [name, value, to] : [name, value]);
      }
      return changes.length ? { nv: 'set', changes } : null;
    }
    default:
      return null;
  }
}

/** So many messages a second and no more: false once a block has said too much, and it is stopped. */
export function speaksSlowly(most: number = BLOCK_LIMITS.aSecond): (now: number) => boolean {
  let since = -Infinity;
  let said = 0;
  return (now) => {
    if (now - since >= 1000) (since = now), (said = 0);
    return ++said <= most;
  };
}

// The side of it that runs in the frame. It takes away what a browser's policy has no word for (calls between computers,
// addresses looked up ahead of time, a fresh page inside this one that would still have them), then runs the block.
const INSIDE = String.raw`(() => {
  'use strict';
  const up = window.parent, G = globalThis;
  const say = (m) => up.postMessage(m, '*');
  const gone = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate', 'WebTransport', 'Worker', 'SharedWorker', 'customElements', 'XSLTProcessor', 'open', 'print', 'alert', 'confirm', 'prompt', 'documentPictureInPicture', 'Notification', 'speechSynthesis', 'PaymentRequest'];
  for (const k of gone) { try { delete G[k]; } catch {} try { Object.defineProperty(G, k, { value: undefined, configurable: false, writable: false }); } catch {} }
  const BARRED = /^(?:iframe|frame|frameset|object|embed|portal|fencedframe|webview|link|base|meta|script|form)$/i;
  const refused = (tag) => new Error('A block can’t make a <' + tag + '>.');
  const D = Document.prototype;
  const make = D.createElement;
  for (const how of ['createElement', 'createElementNS']) {
    const real = D[how];
    const own = function (...a) {
      const tag = String(a[how === 'createElement' ? 0 : 1]).replace(/^.*:/, '');
      if (BARRED.test(tag)) throw refused(tag);
      return Reflect.apply(real, this, how === 'createElement' ? [tag] : [a[0], tag]);
    };
    Object.defineProperty(D, how, { value: own, writable: false, configurable: false });
  }
  for (const [o, k] of [[DOMImplementation.prototype, 'createDocument'], [DOMImplementation.prototype, 'createHTMLDocument'], [D, 'write'], [D, 'writeln'], [D, 'open'], [D, 'execCommand'], [Document, 'parseHTMLUnsafe'], [Navigator.prototype, 'sendBeacon'], [Navigator.prototype, 'mediaDevices'], [Navigator.prototype, 'clipboard'], [Navigator.prototype, 'credentials']]) {
    try { Object.defineProperty(o, k, { value: undefined, writable: false, configurable: false }); } catch {}
  }
  // Words made into parts of the page pass through here, whichever way they come in.
  const parser = new DOMParser();
  const parse = DOMParser.prototype.parseFromString;
  const clean = (html) => {
    const doc = Reflect.apply(parse, parser, [rules.raw(html), 'text/html']);
    const walk = (at) => {
      for (const el of [...at.querySelectorAll('*')]) {
        if (BARRED.test(el.localName)) { el.remove(); continue; }
        for (const a of [...el.attributes]) if (/^on|^srcdoc$/i.test(a.name)) el.removeAttribute(a.name);
        if (el.content) walk(el.content);
      }
    };
    walk(doc);
    return doc.body.innerHTML;
  };
  let raw = false;
  let own = false;
  let policy;
  const rules = { raw: (s) => { raw = true; try { return policy ? policy.createHTML(s) : s; } finally { raw = false; } } };
  if (G.trustedTypes) policy = trustedTypes.createPolicy('default', { createHTML: (s) => (raw ? s : clean(s)), createScript: (s) => (own ? s : null), createScriptURL: () => null });

  let lines = [];
  let heard = [];
  let waiting = null;
  let sent = 0;
  let canEdit = true;
  const nameOf = (n) => String(n).replace(/[\u0000-\u001f\u007f:]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 60).trim();
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  // What had the keys and was drawn again under the same id has them still.
  const tell = () => {
    const at = document.activeElement, id = at && at.id;
    for (const fn of heard) fn();
    if (id && document.activeElement !== at && !at.isConnected) { const now = document.getElementById(id); if (now) now.focus(); }
  };
  const later = (change) => {
    if (!waiting) { waiting = []; queueMicrotask(() => { sent++; say({ nv: 'set', changes: waiting }); waiting = null; tell(); }); }
    waiting.push(change);
  };
  const block = Object.freeze({
    get: (name, otherwise = '') => { const l = lines.find((x) => same(x[0], nameOf(name))); return l && l[1] !== '' ? l[1] : otherwise; },
    lines: () => lines.map((l) => [l[0], l[1]]),
    set: (name, value) => {
      if (!canEdit) return;
      const n = nameOf(name);
      if (!n) return;
      const v = value === null || value === undefined ? null : String(value).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 2000);
      const at = lines.findIndex((x) => same(x[0], n));
      if (at < 0 ? v === null : lines[at][1] === v) return;
      if (at < 0) lines.push([n, v]); else if (v === null) lines.splice(at, 1); else lines[at] = [lines[at][0], v];
      later([n, v]);
    },
    // The same line in the same place, under another name.
    rename: (name, to) => {
      const n = nameOf(name), t = nameOf(to), l = lines.find((x) => same(x[0], n));
      if (!canEdit || !l || !t || l[0] === t || lines.some((x) => x !== l && same(x[0], t))) return tell();
      l[0] = t;
      later([n, l[1], t]);
    },
    onChange: (fn) => { if (typeof fn === 'function') { heard.push(fn); fn(); } },
    get canEdit() { return canEdit; },
    get locale() { return document.documentElement.lang; },
    get dark() { return document.documentElement.dataset.theme === 'dark'; },
    get calm() { return document.documentElement.hasAttribute('data-calm'); },
  });
  Object.defineProperty(G, 'block', { value: block });

  const dress = (look) => {
    const root = document.documentElement;
    root.dataset.theme = look.dark ? 'dark' : 'light';
    root.toggleAttribute('data-calm', look.calm);
    if (look.fonts !== undefined && fonts.textContent !== look.fonts) fonts.textContent = look.fonts;
    for (const k in look.tokens) root.style.setProperty(k, look.tokens[k]);
  };
  const real = Document.prototype.querySelector;
  const fonts = Reflect.apply(real, document, ['#nv-fonts']);
  const style = Reflect.apply(real, document, ['#nv-style']);
  const box = Reflect.apply(real, document, ['#nv-box']);
  let height = -1;
  const size = () => { const h = Math.ceil(box.getBoundingClientRect().height); if (h !== height) { height = h; say({ nv: 'size', height: h }); } };
  const wrong = (words, line) => say({ nv: 'wrong', words: String(words).slice(0, 300), line: line || 0 });
  G.addEventListener('error', (e) => { e.preventDefault(); wrong(e.message, e.lineno); });
  G.addEventListener('unhandledrejection', (e) => { e.preventDefault(); wrong(e.reason && e.reason.message || e.reason, 0); });
  G.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) say({ nv: 'out' }); });
  G.addEventListener('dragover', (e) => e.preventDefault());
  G.addEventListener('drop', (e) => e.preventDefault());

  G.addEventListener('message', (e) => {
    if (e.source !== up) return;
    e.stopImmediatePropagation();
    const m = e.data;
    if (m.nv === 'beat') return say({ nv: 'beat', n: m.n });
    if (m.nv === 'look') return dress(m.look);
    if (m.nv === 'still') return say({ nv: 'still', html: '<style>' + style.textContent + '</style>' + stillOf() });
    if (m.nv === 'lines') {
      // Said before the window had heard what was last changed here: what is being typed stands.
      if (m.sets < sent || JSON.stringify(m.lines) === JSON.stringify(lines)) return;
      lines = m.lines.map((l) => [l[0], l[1]]);
      return tell();
    }
    if (m.nv !== 'start' || started) return;
    started = true;
    lines = m.lines.map((l) => [l[0], l[1]]);
    canEdit = m.canEdit;
    document.documentElement.lang = m.locale;
    document.documentElement.toggleAttribute('data-fixed', !canEdit);
    dress(m.look);
    style.textContent = m.css;
    box.innerHTML = m.html;
    new ResizeObserver(size).observe(box);
    say({ nv: 'started' });
    const code = Reflect.apply(make, document, ['script']);
    own = true;
    code.textContent = m.js;
    own = false;
    document.body.append(code);
    code.remove();
    size();
    // Seen once its letters are there, or soon after: words that come in late look broken.
    const drawn = () => say({ nv: 'drawn' });
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 500))]).then(drawn, drawn);
  });
  let started = false;
  // A drawing says what is on it: what was typed or ticked is part of the page only while it is alive.
  const stillOf = () => {
    const copy = box.cloneNode(true);
    const [was, now] = [box.querySelectorAll('input, select, textarea, canvas'), copy.querySelectorAll('input, select, textarea, canvas')];
    was.forEach((el, i) => {
      if (el.localName === 'canvas') { const img = document.createElement('img'); try { img.src = el.toDataURL(); } catch {} img.style.cssText = getComputedStyle(el).cssText; now[i].replaceWith(img); }
      else if (el.localName === 'select') [...now[i].options].forEach((o, n) => o.toggleAttribute('selected', n === el.selectedIndex));
      else if (el.localName === 'textarea') now[i].textContent = el.value;
      else { now[i].setAttribute('value', el.value); now[i].toggleAttribute('checked', el.checked); }
    });
    return copy.innerHTML;
  };
  say({ nv: 'ready' });
})();`;

/** The ground every block starts from: the app's letters and colours, and controls that look like its own. */
export const BLOCK_BASE = `
*, ::before, ::after { box-sizing: border-box; }
/* A frame whose page is dark on another scheme than its own is given a ground by the browser: so the page never says, its parts do. */
html { color-scheme: light; background: transparent; }
html[data-theme='dark'] > body { color-scheme: dark; }
body { margin: 0; color: var(--ink); font: var(--f-3)/1.5 var(--prose); overflow: hidden; -webkit-font-smoothing: antialiased; }
#nv-box { display: flow-root; position: relative; container: block / inline-size; }
button, input, select, textarea { font: inherit; color: inherit; accent-color: var(--leaf); }
button { font-family: var(--head); font-size: var(--f-2); cursor: pointer; background: none; border: 1px solid var(--rule); border-radius: var(--r); padding: var(--s-1) var(--s-3); min-height: 32px; }
button:hover { border-color: var(--leaf); color: var(--leaf); }
button.main { background: var(--leaf); border-color: var(--leaf); color: var(--on-leaf); }
button.main:hover { background: var(--leaf-2); }
button.quiet { border-color: transparent; color: var(--ink-3); }
button.quiet:hover { color: var(--leaf); }
button:disabled { color: var(--ink-4); cursor: default; }
input:not([type=checkbox], [type=radio], [type=range], [type=color]), select, textarea { background: transparent; border: 0; border-bottom: 1px solid var(--rule); border-radius: 0; padding: var(--s-1) var(--s-0); min-width: 0; }
:is(input, textarea).plain:not(:hover, :focus) { border-color: transparent !important; }
textarea { field-sizing: content; resize: none; overflow: hidden; vertical-align: top; }
input::placeholder, textarea::placeholder { color: var(--ink-4); opacity: 1; }
:is(button, input, select, textarea, [tabindex]):focus-visible { outline: 2px solid var(--leaf); outline-offset: 2px; }
h1, h2, h3 { font-family: var(--head); font-weight: 600; font-size: var(--f-4); line-height: 1.25; margin: 0; }
::selection { background: color-mix(in srgb, var(--leaf) 26%, transparent); }
p { margin: 0; }
table { border-collapse: collapse; width: 100%; }
.fact { font: var(--f-1)/1.45 var(--fact); color: var(--ink-3); }
[hidden] { display: none !important; }
html[data-fixed] :is(button, input, select, textarea) { pointer-events: none; }
html[data-calm] *, html[data-calm] ::before, html[data-calm] ::after { animation-duration: 1ms !important; transition-duration: 1ms !important; }
@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation-duration: 1ms !important; transition-duration: 1ms !important; } }
`;

/** The page in the frame, before any block is in it. */
export const blockPage = (): string =>
  `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><title>Block</title><style>${BLOCK_BASE}</style><style id="nv-fonts"></style><style id="nv-style"></style></head><body><div id="nv-box"></div><script>${INSIDE}</script></body></html>`;

/** A block as it last stood, for a frame that runs nothing: its parts with everything taken out that could ask for something. */
export const stillPage = (html: string, look: BlockLook): string =>
  `<!doctype html><html lang="en-AU" data-theme="${look.dark ? 'dark' : 'light'}" data-calm data-fixed style="${Object.entries(look.tokens).map(([k, v]) => `${k}:${v.replace(/["&<>]/g, (c) => ({ '"': '&quot;', '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)}`).join(';')}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>${BLOCK_BASE}</style></head><body><div id="nv-box">${html}</div></body></html>`;
