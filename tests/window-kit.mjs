// A person at the real window, for the window tests: they type, press and point the way a person does, and read what is
// on the screen. The window is built from the source and served a real made-up vault (tests/vault-controls-harness.mjs).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { LINT } from './desk-lint.mjs';
import { startHarness } from './vault-controls-harness.mjs';

const CODES = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, Home: 36, End: 35, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, F2: 113, ' ': 32 };
const HELD = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const openWindow = async (opts) => person(await startHarness({ told: true, ...opts }));

/** Someone at a window that is already open. */
export async function person(h) {
  const { ev, send } = h.browser;

  /** Waits for something to be true on the page, and says what never came. */
  const until = async (js, what, ms = 9000) => {
    const end = Date.now() + ms;
    for (;;) {
      const got = await ev(`((v) => v instanceof Node || v instanceof NodeList ? true : v)(${js})`).catch(() => undefined);
      if (got) return got;
      if (Date.now() > end) throw new Error(`${what} (never, in ${ms / 1000} s): ${await ev(`JSON.stringify({ front: document.querySelector('.d-sheet[data-front]')?.getAttribute('aria-label'), keys: document.activeElement?.className || document.activeElement?.tagName, over: [...document.querySelectorAll('.d-slip, dialog[open], .d-toast')].map((x) => x.innerText.replace(/\\s+/g, ' ').slice(0, 220)), errors: window.__nvErrors.slice(-2) })`)}`);
      await wait(60);
    }
  };

  /** "Control+Shift+k", "Enter", "a". */
  const key = async (combo) => {
    const parts = combo.split(/\+(?=.)/);
    const name = parts.pop();
    const modifiers = parts.reduce((n, p) => n | HELD[p], 0);
    const code = /^[a-z]$/i.test(name) ? `Key${name.toUpperCase()}` : /^\d$/.test(name) ? `Digit${name}` : name === '\\' ? 'Backslash' : name === ' ' ? 'Space' : name;
    const at = CODES[name] ?? name.toUpperCase().charCodeAt(0);
    const said = modifiers & HELD.Shift && /^[a-z]$/.test(name) ? name.toUpperCase() : name;
    const says = modifiers & ~HELD.Shift || name.length > 1 ? (name === 'Enter' && !(modifiers & ~HELD.Shift) ? { text: '\r' } : {}) : { text: said };
    await send('Input.dispatchKeyEvent', { type: says.text ? 'keyDown' : 'rawKeyDown', key: said, code, windowsVirtualKeyCode: at, modifiers, ...says });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: said, code, windowsVirtualKeyCode: at, modifiers });
  };
  /** Letters one at a time, as fast as a quick typist. */
  const type = async (text, gap = 0) => {
    for (const ch of text) {
      if (ch === '\n') await key('Enter');
      else await send('Input.dispatchKeyEvent', { type: 'char', text: ch });
      if (gap) await wait(gap);
    }
  };

  /** The middle of what a person would press: the first thing on show that `find` names (a selector, with its words). */
  const spot = async (sel, words) => ev(`(() => {
    const re = ${words ? words.toString() : 'null'};
    const on = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 0;
    const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => on(e) && (!re || re.test((e.getAttribute('aria-label') || '') + ' ' + (e.title || '') + ' ' + (e.innerText || e.value || '').trim()) || re?.test((e.innerText || e.value || '').trim())));
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest' });
    const at = () => el.getBoundingClientRect();
    // Under something else, a message at the foot of the window say: a person would scroll it clear of that.
    const over = document.elementFromPoint(at().left + at().width / 2, at().top + at().height / 2);
    if (over && !el.contains(over) && !over.contains(el)) el.scrollIntoView({ block: 'center' });
    const r = at();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  })()`);
  const hover = async (sel, words) => {
    const at = await spot(sel, words);
    if (at) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    return !!at;
  };
  let last = null;
  const point = async (at, button = 'left', clicks = 1, hold) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    // A press at the same place, meant as one of its own, comes later than the second one of a double click.
    if (last && Math.hypot(at.x - last.x, at.y - last.y) < 9) await wait(Math.max(0, 520 - (Date.now() - last.when)));
    last = { x: at.x, y: at.y, when: Date.now() };
    for (let n = 1; n <= clicks; n++) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button, clickCount: n, modifiers: HELD[hold] ?? 0 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button, clickCount: n, modifiers: HELD[hold] ?? 0 });
    }
  };
  /** Presses it, waiting for it to be there first. */
  /** A page still sliding in: on a busy computer it can stand still for a moment half way. */
  const sliding = () => ev(`[...document.querySelectorAll('.d-sheet, .d-slip')].some((e) => e.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime)))`);
  const press = async (sel, words, { button = 'left', clicks = 1, ms = 9000, hold } = {}) => {
    const end = Date.now() + ms;
    let at = await spot(sel, words);
    while (!at && Date.now() < end) {
      await wait(60);
      at = await spot(sel, words);
    }
    if (!at) throw new Error(`nothing to press: ${sel}${words ? ` saying ${words}` : ''}. There: ${await ev(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(sel)})].slice(0, 12).map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 40)))`)}`);
    // What is still sliding in is pressed where it comes to rest, as a hand would.
    for (let n = 0; n < 12; n++) {
      await wait(40);
      const now = await spot(sel, words);
      const still = now && Math.hypot(now.x - at.x, now.y - at.y) < 1;
      at = now ?? at;
      if (still && !(await sliding())) break;
    }
    await point(at, button, clicks, hold);
    return at;
  };

  const FRONT = '.d-sheet[data-front]';
  /** Puts the caret after the last word of the note in front, by a press past the end of its last line. */
  const atEnd = async () => {
    const at = await until(`(() => {
      const line = [...document.querySelectorAll('${FRONT} .cm-content .cm-line')].at(-1);
      if (!line) return null;
      line.scrollIntoView({ block: 'nearest' });
      const r = line.getBoundingClientRect();
      return { x: r.right - 6, y: r.top + r.height / 2 };
    })()`, 'the note has words to press in');
    await point(at);
    await until(`document.activeElement?.closest('${FRONT} .cm-content') != null`, 'the caret is in the words');
    await key('Control+End');
  };
  /** The name of the page in front, as its heading says it. */
  const title = () => ev(`(() => { const s = document.querySelector('${FRONT}'); const t = s?.querySelector('.n-title') ?? s?.querySelector('h1'); return (t?.value ?? t?.innerText ?? s?.getAttribute('aria-label') ?? '').trim(); })()`);
  const front = (sel, what = 'innerText') => ev(`[...document.querySelectorAll('${FRONT} ${sel}')].filter((e) => e.checkVisibility()).map((e) => String(e.${what} ?? '').trim())`);
  /** Goes somewhere through the line: what it would do is chosen by its own words. */
  const go = async (words, settle = 350) => {
    await key('Control+k');
    await until(`document.activeElement?.closest('.d-line') != null`, 'the line takes the keys');
    await key('Control+a');
    await send('Input.insertText', { text: words });
    await until(`document.querySelectorAll('.d-found-row').length > 0`, `the line offers something for "${words}"`);
    await wait(120);
    await key('Enter');
    await until(`document.querySelectorAll('.d-found-row').length === 0`, `the line does what it said for "${words}"`);
    await wait(settle);
  };
  const size = async (width, height = Math.round(width * 0.625)) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await wait(260);
  };
  const dark = (on) => ev(`void (document.documentElement.dataset.theme = ${on ? "'dark'" : "'light'"})`);
  const errors = async () => {
    const list = await ev(`window.__nvErrors.splice(0)`);
    return list.filter((e) => !/ResizeObserver loop/.test(e));
  };

  const file = (rel) => {
    const at = path.join(h.vaultDir, ...rel.split('/'));
    return existsSync(at) ? readFileSync(at, 'utf8') : null;
  };
  const files = (folder = '') => readdirSync(path.join(h.vaultDir, ...folder.split('/')), { recursive: true }).map((f) => String(f).replaceAll('\\\\', '/'));
  /** Waits for a file on the disk to say something. */
  const saved = async (rel, test, what, ms = 9000) => {
    const end = Date.now() + ms;
    for (;;) {
      const now = file(rel);
      if (now !== null && (typeof test === 'function' ? test(now) : test.test(now))) return now;
      if (Date.now() > end) throw new Error(`${what} (never saved in ${rel}): ${JSON.stringify(now?.slice(0, 700) ?? null)}`);
      await wait(80);
    }
  };

  await until(`!!document.querySelector('${FRONT}')`, 'the window opens', 30000);
  /** What a person would find wrong with the page as it stands. A thing half way through its fade looks too faint, so the
   *  fades are over first. */
  const lint = async () => {
    for (let i = 0; i < 30 && (await ev(`document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity)`)); i++) await wait(50);
    return ev(LINT);
  };
  return { h, ev, send, until, key, type, spot, hover, point, press, atEnd, title, front, go, size, dark, errors, file, files, saved, lint, FRONT, close: () => h.close() };
}
