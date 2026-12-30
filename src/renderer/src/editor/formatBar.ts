// The formatting bar: select words in a note (with the mouse or the keys) and a small bar appears just above them, for
// the marks (bold, italic, strike-through, a highlight in one of six colours, code, a link), for what the line turns into
// (a heading, a list, a tick-box, a quote), and for what to do with the words: a task, a comment, a rewrite, a question.
//
// It waits until the mouse is let go, sits above the words (below them when there is no room above, never over them), and
// goes on Escape, when the selection goes, and while typing. Alt+F10 puts the keys on it: ←/→ move, Enter presses, ↓
// opens a button's choices, Esc or Tab goes back to the words. Every button runs the same command as its keys and menus.

import { syntaxTree } from '@codemirror/language';
import { Facet, StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { EditorView, showTooltip, ViewPlugin, type Tooltip, type TooltipView } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { iconMarkup, type IconName } from '../components/Icon';
import { HIGHLIGHT_COLOURS, type HighlightColour } from '../lib/highlights';
import { numberAt } from '../../../shared/number-names';
import { colourAgain, colourText, highlightAgain, lookNow, toggleUnderline } from './looks';
import { TEXT_COLOURS } from '../../../shared/text-style';
import { cycleTask, insertLink, setHeading, setHighlight, toggleBullet, toggleMark, toggleNumbered, toggleQuote } from './commands';
import { keysFor } from './keysFor';
import { changeProps, readProps } from '../../../shared/frontmatter';
import { SELECTION_ACTIONS, taskLineFor } from '../../../shared/note-task';
import { NOTE_FONTS, NOTE_SIZES } from '../lib/noteFont';
import { minPopupTop } from '../lib/windowButtons';
import { wholeOf } from './within';

export interface FormatBarHost {
  /** Switched off in Settings › Writing: it comes only when its keys ask for it. */
  off?(): boolean;
  /** [[links]] or [text](address) for Link (Settings › Writing). */
  wikilinks(): boolean;
  /** Puts the selected words in the chat's message box, about this note (left out for a private note). */
  askAbout?(words: string): void;
  /** The other things selecting words offers: add to a project, or an Ask choice by its id. */
  selectionAction?(action: string, words: string): void;
  /** Comment on the selected words (left out where comments can't be kept). */
  comment?(view: EditorView): void;
  /** Writing in place the assistant rewrites the selection as a suggested change, by its action id. */
  write?(view: EditorView, action: string): void;
  /** The writing choices, in order. */
  writeChoices?: readonly { id: string; label: string }[];
}

interface BarFlags {
  /** Escape put it away (until the next selection). */
  dismissed: boolean;
  /** The mouse is still selecting. */
  dragging: boolean;
  /** The editor (or the bar itself) has the keys. */
  focused: boolean;
  /** Alt+F10 asked for it, with or without a selection. */
  forced: boolean;
}

const setBar = StateEffect.define<Partial<BarFlags>>();

const barFlags = StateField.define<BarFlags>({
  create: () => ({ dismissed: false, dragging: false, focused: false, forced: false }),
  update(value, tr) {
    let next = value;
    for (const e of tr.effects) if (e.is(setBar)) next = { ...next, ...e.value };
    if (tr.effects.some((e) => e.is(setBar))) return next;
    // Finding selects what it found, which is not choosing words.
    if (tr.isUserEvent('select.search')) return { ...next, dismissed: true };
    // Typing puts it away; a fresh selection brings it back after Escape.
    if (tr.docChanged && (tr.isUserEvent('input.type') || tr.isUserEvent('delete')) && (next.forced || next.dismissed)) next = { ...next, forced: false, dismissed: false };
    else if (tr.selection && next.dismissed && !tr.selection.main.eq(tr.startState.selection.main)) next = { ...next, dismissed: false };
    return next;
  },
});

function barTooltip(state: EditorState): Tooltip | null {
  const flags = state.field(barFlags);
  if (state.readOnly || flags.dismissed || flags.dragging || !flags.focused) return null;
  const sel = state.selection.main;
  if ((sel.empty || state.facet(barHost).off?.()) && !flags.forced) return null;
  return { pos: sel.from, end: sel.to, above: true, arrow: false, create: createBar };
}

/** What the selection is already in, so its buttons show pressed (bold inside bold…). */
function activeMarks(state: EditorState): Set<string> {
  const out = new Set<string>();
  const sel = state.selection.main;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(sel.from, 1); node; node = node.parent) {
    if (node.to < sel.to) continue;
    switch (node.name) {
      case 'InlineCode':
        out.add('code');
        break;
      case 'Link':
      case 'Wikilink':
        out.add('link');
        break;
      case 'Blockquote':
        out.add('quote');
        break;
      case 'BulletList':
        out.add('bullets');
        break;
    }
  }
  const now = lookNow(state);
  for (const [id, is] of [['bold', now.bold], ['italic', now.italic], ['strike', now.strike], ['highlight', now.highlight], ['underline', now.under], ['colour', now.color]] as const) if (is) out.add(id);
  const heading = /^\s{0,3}(#{1,6})\s/.exec(state.doc.lineAt(sel.from).text)?.[1].length ?? 0;
  if (heading) out.add(`heading-${heading}`);
  if (heading) out.add('heading');
  return out;
}

interface Button {
  id: string;
  /** A picture, or `text`: never both, so the row stays short enough for a narrow sheet. */
  icon?: IconName;
  label: string;
  /** The command with the same job (state/commands.ts), for its keys in the tip. */
  command?: string;
  /** A small arrow beside it opens these choices. */
  menu?: 'highlight' | 'colour' | 'heading' | 'font' | 'ask' | 'write';
  text?: string;
  run?(view: EditorView, host: FormatBarHost): void;
}

const BUTTONS: (Button | 'sep')[] = [
  { id: 'bold', icon: 'bold', label: 'Bold', command: 'bold', run: (v) => toggleMark(v, '**') },
  { id: 'italic', icon: 'italic', label: 'Italic', command: 'italic', run: (v) => toggleMark(v, '*') },
  { id: 'underline', icon: 'underline', label: 'Underline', command: 'underline', run: toggleUnderline },
  { id: 'strike', icon: 'strike', label: 'Strikethrough', command: 'strike', run: (v) => toggleMark(v, '~~') },
  { id: 'highlight', icon: 'highlight', label: 'Highlight', command: 'highlight', menu: 'highlight', run: highlightAgain },
  { id: 'colour', icon: 'inkA', label: 'Text colour', command: 'text-colour', menu: 'colour', run: colourAgain },
  { id: 'code', icon: 'code', label: 'Code', command: 'inline-code', run: (v) => toggleMark(v, '`') },
  { id: 'link', icon: 'link', label: 'Link', command: 'link', run: (v, h) => insertLink(v, h.wikilinks()) },
  'sep',
  { id: 'heading', label: 'Turn the line into…', text: 'Turn into', menu: 'heading' },
];

/** What a line can be, under "Turn into". */
const LINES: { label: string; command?: string; is?: string; level?: number; run(view: EditorView): unknown }[] = [
  { label: 'Heading 1', level: 1, run: (v) => setHeading(v, 1) },
  { label: 'Heading 2', level: 2, run: (v) => setHeading(v, 2) },
  { label: 'Heading 3', level: 3, run: (v) => setHeading(v, 3) },
  { label: 'Plain words', level: 0, run: (v) => setHeading(v, 0) },
  { label: 'Bulleted list', command: 'bullets', is: 'bullets', run: toggleBullet },
  { label: 'Numbered list', command: 'numbers', run: toggleNumbered },
  { label: 'Tick-box', command: 'task', run: cycleTask },
  { label: 'Quote', command: 'quote', is: 'quote', run: toggleQuote },
];

const ASK: Button = {
  id: 'ask',
  label: 'Ask about this',
  text: 'Ask',
  menu: 'ask',
  run: (v, h) => {
    const sel = v.state.selection.main;
    const words = v.state.sliceDoc(sel.from, sel.to).trim() || v.state.doc.lineAt(sel.head).text.trim();
    if (words) h.askAbout?.(words);
  },
};

/** Selecting words offers this too: a task here (in a meeting or note of a project, that is the project's task). */
const MAKE_TASK: Button = {
  id: 'make-task',
  label: 'Make a task of it',
  text: 'Task',
  run: (v) => {
    const sel = v.state.selection.main;
    const words = v.state.sliceDoc(sel.from, sel.to);
    if (!words.trim()) return;
    const line = taskLineFor(words);
    v.dispatch({ changes: { from: sel.from, to: sel.to, insert: line }, selection: { anchor: sel.from + line.length }, userEvent: 'input.task' });
    v.focus();
  },
};
/** Only while what is chosen is a number. */
const WORK: Button = { id: 'work', icon: 'sum', label: 'Make this number work', command: 'sums:number', run: () => void import('../state/commands').then((m) => m.runCommand('sums:number')) };
const isFigure = (state: EditorState): boolean => {
  const { from, to } = state.selection.main;
  const line = state.doc.lineAt(from);
  return to <= line.to && !!numberAt(line.text, from - line.from, to - line.from);
};
/** Comment on the selected words. */
const COMMENT: Button = { id: 'comment', label: 'Comment on it', text: 'Comment', command: 'comment-add', run: (v, h) => h.comment?.(v) };
/** Writing in place its choices open from the button. */
const WRITE: Button = { id: 'write', label: 'Rewrite, shorten, fix, translate…', text: 'Rewrite', menu: 'write' };

const tip = (b: Button) => {
  const keys = b.command ? keysFor(b.command) : undefined;
  return keys ? `${b.label} (${keys})` : b.label;
};

/** The note's own part (its link style, whether it may go to the assistant). */
const barHost = Facet.define<FormatBarHost, FormatBarHost>({ combine: (values) => values[0] ?? { wikilinks: () => true } });

/** The bar itself (one per editor; CodeMirror keeps it while the selection moves, and calls update). */
function createBar(view: EditorView): TooltipView {
  const host = view.state.facet(barHost);
  const dom = document.createElement('div');
  dom.className = 'nv-format-bar';
  dom.setAttribute('role', 'toolbar');
  dom.setAttribute('aria-label', 'Formatting');
  const row = document.createElement('div');
  row.className = 'nv-fb-row';
  dom.appendChild(row);
  let menu: HTMLElement | null = null;
  let menuFor: HTMLButtonElement | null = null;

  const buttons = [...BUTTONS, 'sep' as const, WORK, MAKE_TASK, ...(host.comment ? [COMMENT] : []), ...(host.write ? [WRITE] : []), ...(host.askAbout ? [ASK] : [])];
  const tops: HTMLButtonElement[] = [];
  for (const b of buttons) {
    if (b === 'sep') {
      const sep = document.createElement('span');
      sep.className = 'nv-fb-sep';
      sep.setAttribute('aria-hidden', 'true');
      row.appendChild(sep);
      continue;
    }
    const group = document.createElement('span');
    group.className = `nv-fb-group${b.menu ? ' has-menu' : ''}${b.id === 'ask' ? ' is-ask' : ''}`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nv-fb-btn';
    button.dataset.id = b.id;
    button.title = tip(b);
    button.setAttribute('aria-label', tip(b));
    if (b.icon) button.innerHTML = iconMarkup(b.icon, 16);
    else button.textContent = b.text ?? b.label;
    if (b.menu && !b.run) button.insertAdjacentHTML('beforeend', iconMarkup('chevronDown', 12));
    if (b.run) {
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        b.run!(view, host);
        closeMenu(false);
      });
    } else if (b.menu) {
      button.setAttribute('aria-haspopup', 'menu');
      button.setAttribute('aria-expanded', 'false');
      button.addEventListener('click', () => (menuFor === button ? closeMenu(true) : openMenu(b.menu!, button, false)));
    }
    group.appendChild(button);
    tops.push(button);
    if (b.menu && b.run) {
      // The highlight's colours: a small arrow of its own beside it.
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'nv-fb-more';
      more.title = b.menu === 'ask' ? 'More ways to ask' : b.menu === 'colour' ? 'Choose a text colour' : 'Highlight colour';
      more.setAttribute('aria-label', more.title);
      more.setAttribute('aria-haspopup', 'menu');
      more.setAttribute('aria-expanded', 'false');
      more.innerHTML = iconMarkup('chevronDown', 12);
      more.addEventListener('click', () => (menuFor === more ? closeMenu(true) : openMenu(b.menu!, more, false)));
      group.appendChild(more);
      tops.push(more);
    }
    row.appendChild(group);
  }
  tops.forEach((t, i) => (t.tabIndex = i === 0 ? 0 : -1));

  function closeMenu(refocus: boolean): void {
    if (!menu) return;
    menu.remove();
    menu = null;
    menuFor?.setAttribute('aria-expanded', 'false');
    if (refocus) menuFor?.focus();
    menuFor = null;
  }

  function openMenu(kind: 'highlight' | 'colour' | 'heading' | 'font' | 'ask' | 'write', anchor: HTMLButtonElement, focusFirst: boolean): void {
    closeMenu(false);
    menu = document.createElement('div');
    menu.className = `nv-fb-menu nv-fb-menu-${kind}`;
    menu.setAttribute('role', 'menu');
    const items: HTMLButtonElement[] = [];
    const add = (label: string, checked: boolean, run: () => void, swatch?: string, keys?: string) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `nv-fb-item${checked ? ' is-checked' : ''}`;
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(checked));
      item.tabIndex = -1;
      item.innerHTML = `${swatch ? `<span class="nv-fb-swatch" style="--swatch: var(--hl-${swatch})"></span>` : ''}<span class="nv-fb-item-label"></span>${checked ? iconMarkup('check', 14) : ''}`;
      (item.querySelector('.nv-fb-item-label') as HTMLElement).textContent = label;
      if (keys) item.append(Object.assign(document.createElement('kbd'), { textContent: keys }));
      item.addEventListener('click', () => {
        run();
        closeMenu(true);
      });
      menu!.appendChild(item);
      items.push(item);
    };
    if (kind === 'write') {
        for (const c of host.writeChoices ?? []) add(c.label, false, () => host.write?.(view, c.id));
    } else if (kind === 'ask') {
      const sel = view.state.selection.main;
      const words = view.state.sliceDoc(sel.from, sel.to).trim() || view.state.doc.lineAt(sel.head).text.trim();
      add('Ask about this', false, () => words && host.askAbout?.(words));
      for (const choice of SELECTION_ACTIONS) if ('ask' in choice) add(choice.label, false, () => words && host.selectionAction?.(choice.id, words));
    } else if (kind === 'colour') {
      const now = lookNow(view.state).color;
      for (const c of TEXT_COLOURS) {
        add(c.label, now === c.hex, () => colourText(view, c.hex), c.id);
        items[items.length - 1].querySelector<HTMLElement>('.nv-fb-swatch')?.style.setProperty('--swatch', `var(--tx-${c.id})`);
      }
      if (now) add('No colour', false, () => colourText(view, undefined), 'none');
    } else if (kind === 'highlight') {
      const now = (lookNow(view.state).highlight ?? null) as HighlightColour | null;
      for (const c of HIGHLIGHT_COLOURS) add(c.label, now === c.id, () => setHighlight(view, c.id), c.id);
      if (now) add('No highlight', false, () => setHighlight(view, null), 'none');
    } else if (kind === 'font') {
      // A designed panel, not a list: each font a tile showing itself, the size as a stepper with quick sizes.
      const props = readProps(view.state.doc.toString());
      const font = typeof props.font === 'string' ? props.font : '';
      const size = typeof props['text size'] === 'number' ? (props['text size'] as number) : 0;
      const section = (title: string, cls: string) => {
        const h = document.createElement('div');
        h.className = 'nv-ff-title';
        h.textContent = title;
        menu!.appendChild(h);
        const box = document.createElement('div');
        box.className = cls;
        menu!.appendChild(box);
        return box;
      };
      const button = (box: HTMLElement, cls: string, label: string, checked: boolean, run: () => void, html?: string) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = `${cls}${checked ? ' is-checked' : ''}`;
        el.setAttribute('role', 'menuitemradio');
        el.setAttribute('aria-checked', String(checked));
        el.setAttribute('aria-label', label);
        el.tabIndex = -1;
        if (html) el.innerHTML = html;
        else el.textContent = label;
        el.addEventListener('click', () => {
          run();
          closeMenu(true);
        });
        box.appendChild(el);
        items.push(el);
        return el;
      };
      const tiles = section('Font for this note', 'nv-ff-tiles');
      for (const f of NOTE_FONTS) {
        const t = button(tiles, 'nv-ff-tile', f.label, f.value === font, () => setNoteProp(view, 'font', f.value || null), '<span class="nv-ff-sample">Ag</span><span class="nv-ff-name"></span>');
        (t.querySelector('.nv-ff-sample') as HTMLElement).style.fontFamily = f.css;
        (t.querySelector('.nv-ff-name') as HTMLElement).textContent = f.label;
      }
      const sizes = section('Text size', 'nv-ff-size');
      const now = size || 0;
      const step = (by: number) => {
        const list = NOTE_SIZES.filter((n) => n > 0);
        const base = now || 16;
        const at = list.reduce((best, n) => (Math.abs(n - base) < Math.abs(best - base) ? n : best), list[0]);
        const next = list[Math.max(0, Math.min(list.length - 1, list.indexOf(at) + by))];
        setNoteProp(view, 'text size', next);
      };
      button(sizes, 'nv-ff-step', 'Smaller', false, () => step(-1), '<span aria-hidden="true">A</span>');
      const shown = document.createElement('span');
      shown.className = 'nv-ff-now';
      shown.textContent = now ? `${now} px` : 'Default';
      sizes.appendChild(shown);
      button(sizes, 'nv-ff-step is-big', 'Larger', false, () => step(1), '<span aria-hidden="true">A</span>');
      const quick = section('', 'nv-ff-quick');
      quick.previousElementSibling?.remove();
      for (const [label, n] of [['Default', 0], ['S', 14], ['M', 16], ['L', 18], ['XL', 22]] as [string, number][]) button(quick, 'nv-ff-chip', label === 'Default' ? 'Default size' : `${label}, ${n} px`, n === now, () => setNoteProp(view, 'text size', n || null)).textContent = label;
      const foot = document.createElement('div');
      foot.className = 'nv-ff-foot';
      foot.textContent = 'For every note: Settings › Look';
      menu!.appendChild(foot);
    } else {
      const line = view.state.doc.lineAt(view.state.selection.main.from).text;
      const level = /^\s{0,3}(#{1,6})\s/.exec(line)?.[1].length ?? 0;
      const on = activeMarks(view.state);
      for (const l of LINES) add(l.label, l.is ? on.has(l.is) : l.level ? l.level === level : false, () => void l.run(view), undefined, l.command && keysFor(l.command));
      add('Font and size…', false, () => setTimeout(() => openMenu('font', anchor, true)));
      // Each heading at its own size.
      items.forEach((item, i) => LINES[i]?.level && item.classList.add(`is-h${LINES[i].level}`));
    }
    anchor.setAttribute('aria-expanded', 'true');
    menuFor = anchor;
    const group = anchor.closest('.nv-fb-group') as HTMLElement;
    menu.style.left = `${group.offsetLeft}px`;
    dom.appendChild(menu);
    // Away from the words when there is room (above a bar that sits above them), else the other way.
    const bar = dom.getBoundingClientRect();
    const room = menu.offsetHeight + 12;
    const up = dom.classList.contains('cm-tooltip-above') ? bar.top > room : window.innerHeight - bar.bottom < room;
    menu.classList.add(up ? 'is-up' : 'is-down');
    // Always wholly in the window and below the window buttons' band: the other way if it runs off, else as
    // tall as the room there is (it scrolls).
    const fit = () => {
      const r = menu!.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 8 && menu!.classList.contains('is-down') && bar.top - 12 > window.innerHeight - bar.bottom) {
        menu!.classList.replace('is-down', 'is-up');
      } else if (r.top < minPopupTop() && menu!.classList.contains('is-up') && window.innerHeight - bar.bottom - 12 > bar.top) {
        menu!.classList.replace('is-up', 'is-down');
      }
      const r2 = menu!.getBoundingClientRect();
      const roomNow = menu!.classList.contains('is-up') ? bar.top - 14 : window.innerHeight - bar.bottom - 14;
      if (r2.height > roomNow) menu!.style.maxHeight = `${Math.max(160, roomNow)}px`;
    };
    fit();
    if (focusFirst) (items.find((i) => i.classList.contains('is-checked')) ?? items[0])?.focus();
  }

  const refresh = () => {
    const on = activeMarks(view.state);
    for (const t of tops) {
      const id = t.dataset.id;
      if (id && t.hasAttribute('aria-pressed')) t.setAttribute('aria-pressed', String(on.has(id)));
      if (id === 'heading') t.classList.toggle('is-on', on.has('heading'));
      if (id === 'work') t.parentElement!.hidden = !isFigure(view.state);
    }
  };
  refresh();

  // The mouse never takes the keys from the words (so the selection stays and stays drawn).
  dom.addEventListener('mousedown', (e) => e.preventDefault());
  dom.addEventListener('keydown', (e) => {
    const inMenu = !!menu && menu.contains(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (menu) closeMenu(true);
      else backToWords(view);
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      closeMenu(false);
      backToWords(view, false);
      return;
    }
    if (inMenu) {
      const items = [...menu!.querySelectorAll<HTMLButtonElement>('.nv-fb-item')];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      const go = (i: number) => items[(i + items.length) % items.length]?.focus();
      if (e.key === 'ArrowDown') go(at + 1);
      else if (e.key === 'ArrowUp') go(at - 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(items.length - 1);
      else return;
      e.preventDefault();
      return;
    }
    const at = tops.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const go = (i: number) => {
      const next = tops[(i + tops.length) % tops.length];
      tops.forEach((t) => (t.tabIndex = t === next ? 0 : -1));
      next.focus();
    };
    if (e.key === 'ArrowRight') go(at + 1);
    else if (e.key === 'ArrowLeft') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(tops.length - 1);
    else if (e.key === 'ArrowDown' && tops[at].getAttribute('aria-haspopup')) {
      const id = tops[at].closest('.nv-fb-group')?.querySelector<HTMLButtonElement>('.nv-fb-btn')?.dataset.id;
      openMenu(id === 'heading' ? 'heading' : id === 'ask' ? 'ask' : id === 'colour' ? 'colour' : 'highlight', tops[at], true);
    } else return;
    e.preventDefault();
  });

  return {
    dom,
    offset: { x: 0, y: 8 },
    // The selection's whole height (so the bar sits above its first line, or below its last, never over it), centred
    // over the words when they are on one line.
    getCoords: () => {
      const sel = view.state.selection.main;
      const a = view.coordsAtPos(sel.from, 1);
      const b = view.coordsAtPos(sel.to, -1) ?? a;
      if (!a || !b) return { top: -1e4, bottom: -1e4, left: 0, right: 0 };
      const oneLine = Math.abs(a.top - b.top) < 4;
      const width = dom.offsetWidth || 0;
      // Kept inside the note's own sheet, which is wider than a table's cell or a box of a free page.
      let sheet = view.scrollDOM;
      for (let up = sheet.parentElement?.closest<HTMLElement>('.cm-scroller'); up; up = up.parentElement?.closest<HTMLElement>('.cm-scroller')) sheet = up;
      const pane = sheet.getBoundingClientRect();
      dom.style.maxWidth = `${pane.width - 16}px`;
      const centred = oneLine ? (a.left + b.right) / 2 - width / 2 : a.left;
      const left = Math.max(pane.left + 8, Math.min(centred, pane.right - width - 8));
      // Its right edge stays the words' own (CodeMirror hides a tooltip whose place is off the side of the note).
      return { top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom), left, right: Math.max(a.right, b.right) };
    },
    update(update) {
      if (update.docChanged || update.selectionSet) {
        closeMenu(false);
        refresh();
      }
    },
  };
}

/** The keys go back to the words; the bar goes until the next selection (or stays for Tab, as the selection does). */
function backToWords(view: EditorView, dismiss = true): void {
  view.dispatch({ effects: setBar.of({ forced: false, ...(dismiss ? { dismissed: true } : {}) }) });
  view.focus();
}

/** Alt+F10: the bar appears (for the word at the cursor when nothing is selected) and its first button has the keys. */
export function focusFormatBar(view: EditorView): boolean {
  if (view.state.readOnly) return false;
  view.dispatch({ effects: setBar.of({ forced: true, dismissed: false, focused: true, dragging: false }) });
  requestAnimationFrame(() => wholeOf(view).dom.querySelector<HTMLButtonElement>('.nv-format-bar .nv-fb-btn')?.focus());
  return true;
}

/** The keys are in the words or on the bar itself, not in the find box above them. */
const holdsKeys = (view: EditorView, el: EventTarget | null): boolean => el instanceof Element && (view.contentDOM.contains(el) || (wholeOf(view).dom.contains(el) && !!el.closest('.nv-format-bar')));

/** Tracks the mouse (the bar waits until it is let go) and where the keys are (the bar goes when they leave the note). */
const watcher = ViewPlugin.fromClass(
  class {
    private destroyed = false;
    constructor(readonly view: EditorView) {
      view.dom.addEventListener('focusin', this.focusIn);
      view.dom.addEventListener('focusout', this.focusOut);
      view.contentDOM.addEventListener('mousedown', this.down);
      // A note's editor is kept while its sheet is away: coming back, the bar follows where the keys are now.
      queueMicrotask(() => this.set({ focused: view.hasFocus, dragging: false, forced: false }));
    }
    set(flags: Partial<BarFlags>) {
      if (this.destroyed) return;
      const now = this.view.state.field(barFlags, false);
      if (!now || Object.entries(flags).every(([k, v]) => now[k as keyof BarFlags] === v)) return;
      this.view.dispatch({ effects: setBar.of(flags) });
    }
    focusIn = () => {
      // CodeMirror can restore focus while mounting a tooltip during an update. Dispatch afterwards.
      queueMicrotask(() => {
        const has = holdsKeys(this.view, document.activeElement);
        this.set(has ? { focused: true } : { focused: false, forced: false });
      });
    };
    focusOut = (e: FocusEvent) => {
      if (holdsKeys(this.view, e.relatedTarget)) return;
      // Leaving the note (another pane, the chat, another window): the bar goes, and comes back with the keys.
      setTimeout(() => {
        if (!holdsKeys(this.view, document.activeElement)) this.set({ focused: false, forced: false });
      }, 0);
    };
    down = (e: MouseEvent) => {
      if (e.button !== 0) return;
      this.set({ dragging: true, forced: false });
      window.addEventListener('mouseup', this.up, { once: true });
    };
    up = () => this.set({ dragging: false });
    destroy() {
      this.destroyed = true;
      this.view.dom.removeEventListener('focusin', this.focusIn);
      this.view.dom.removeEventListener('focusout', this.focusOut);
      this.view.contentDOM.removeEventListener('mousedown', this.down);
      window.removeEventListener('mouseup', this.up);
    }
  },
);

/** Escape puts the bar away while it shows (else Escape does what it always did). */
const escape = EditorView.domEventHandlers({
  keydown(event, view) {
    if (event.key !== 'Escape' || !wholeOf(view).dom.querySelector('.nv-format-bar')) return false;
    if (wholeOf(view).dom.querySelector('.cm-tooltip-autocomplete')) return false;
    view.dispatch({ effects: setBar.of({ dismissed: true, forced: false }) });
    return true;
  },
});

/** A property of the open note set (or taken away), through the editor so Ctrl+Z undoes it. */
export function setNoteProp(view: EditorView, key: string, value: string | number | null): void {
  const current = view.state.doc.toString();
  const next = changeProps(current, (doc) => (value === null ? doc.delete(key) : doc.set(key, value)));
  if (next === current) return;
  let start = 0;
  while (start < current.length && start < next.length && current[start] === next[start]) start++;
  let endA = current.length;
  let endB = next.length;
  while (endA > start && endB > start && current[endA - 1] === next[endB - 1]) {
    endA--;
    endB--;
  }
  view.dispatch({ changes: { from: start, to: endA, insert: next.slice(start, endB) }, userEvent: 'input.properties' });
}

export function formatBar(host: FormatBarHost): Extension {
  return [
    barFlags,
    showTooltip.compute([barFlags, 'selection'], barTooltip),
    watcher,
    escape,
    barHost.of(host),
  ];
}
