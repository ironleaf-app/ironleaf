// Answers that came back, standing in pencil where they would go: a gap shows what was written in it, words changed show
// the old ones struck and the new beside them, and a table, which the page draws whole, has its answers under it. Each has
// Keep and Rub out. Loaded only for a note with an answer waiting.

import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from '@codemirror/view';
import type { Pencil, Remark } from '../../../../shared/send-lay';
import { alsoInBoxes } from '../../editor/within';
import { editorsOf } from '../../state/layout';
import { getState } from '../../state/store';
import { byFile, keep, keepRemarks, redraw, rubOut, waitingOn, type Waiting } from './laid';
import { onSends } from './state';

/** Typing goes on; the pencil is set right once it rests. */
const REST = 250;

function button(label: string, cls: string, name: string, run: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = label;
  b.setAttribute('aria-label', name);
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    run();
  });
  return b;
}
function words(tag: string, cls: string, said: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = said;
  return el;
}

function acts(path: string, w: Waiting, p: Pencil): HTMLElement {
  const box = words('span', 'cm-nv-sg-actions', '');
  if (getState().canEdit) box.append(button(p.state === 'clash' ? 'Use this' : 'Keep', 'cm-nv-sg-keep', `Keep “${p.says || 'taken out'}” for ${p.label}`, () => keep(path, w, [p.key])));
  box.append(button('Rub out', 'cm-nv-sg-discard', `Rub out “${p.says || 'taken out'}” for ${p.label}`, () => rubOut(w, [p.key])));
  return box;
}

/** What tells one drawing from the next, so a pencil that hasn't changed isn't drawn again. */
const same = (p: Pencil): string => `${p.key} ${p.state} ${p.now} ${p.says}`;

/** An answer in its line, with its two buttons. */
class InLine extends WidgetType {
  constructor(readonly path: string, readonly w: Waiting, readonly p: Pencil) {
    super();
  }
  eq(o: InLine): boolean {
    return o.path === this.path && o.w.back.answers === this.w.back.answers && same(o.p) === same(this.p);
  }
  toDOM(): HTMLElement {
    const box = words('span', 'x-send-said', '');
    box.contentEditable = 'false';
    box.dataset.key = this.p.key;
    if (this.p.says) box.append(words('span', 'cm-nv-sg-add', this.p.says));
    box.append(acts(this.path, this.w, this.p));
    return box;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

/** Under a table or a line: each answer by name. */
class Under extends WidgetType {
  constructor(readonly path: string, readonly w: Waiting, readonly list: readonly Pencil[], readonly remarks: readonly Remark[]) {
    super();
  }
  eq(o: Under): boolean {
    return o.path === this.path && o.w.back.answers === this.w.back.answers && o.list.map(same).join('\n') === this.list.map(same).join('\n') && o.remarks.map((r) => r.key).join() === this.remarks.map((r) => r.key).join();
  }
  toDOM(): HTMLElement {
    const box = words('div', 'cm-nv-sg-block x-send-under', '');
    box.contentEditable = 'false';
    for (const p of this.list) {
      const row = words('div', 'x-send-row', '');
      row.dataset.key = p.key;
      const said = words('span', 'x-send-ans', p.says || 'Taken out');
      if (p.state === 'clash') said.append(words('span', 'x-send-now', `It says “${p.now.trim() || 'nothing'}” now`));
      row.append(words('span', 'x-send-what', p.label), said, acts(this.path, this.w, p));
      box.append(row);
    }
    for (const r of this.remarks) {
      const row = words('div', 'x-send-row', '');
      row.dataset.key = `say-${r.key}`;
      const act = words('span', 'cm-nv-sg-actions', '');
      if (getState().canEdit) act.append(button('Keep as a comment', 'cm-nv-sg-keep', `Keep “${r.words}” as a comment`, () => keepRemarks(this.path, this.w, [r])));
      act.append(button('Rub out', 'cm-nv-sg-discard', `Rub out “${r.words}”`, () => rubOut(this.w, [`say-${r.key}`])));
      row.append(words('span', 'x-send-what', byFile(this.w.back)), words('span', 'x-send-ans', r.words), act);
      box.append(row);
    }
    return box;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

function build(path: string, state: EditorState): DecorationSet {
  const text = state.doc.toString();
  const { now: w } = waitingOn(path, text);
  if (!w) return Decoration.none;
  const out: Range<Decoration>[] = [];
  const under = new Map<number, { list: Pencil[]; remarks: Remark[] }>();
  const below = (at: number): { list: Pencil[]; remarks: Remark[] } => {
    let u = under.get(at);
    if (!u) under.set(at, (u = { list: [], remarks: [] }));
    return u;
  };
  for (const p of w.pencils) {
    if (p.state === 'gone') continue;
    if (p.after !== undefined) {
      below(p.after).list.push(p);
      continue;
    }
    const widget = new InLine(path, w, p);
    // A tick's box is a drawing already, so what they did to it stands at the end of its line.
    if (p.what === 'tick') out.push(Decoration.widget({ widget, side: 3 }).range(state.doc.lineAt(p.from).to));
    // Over several lines of the note, as a line of underscores can be, a drawing can't stand in for them.
    else if (p.what === 'gap' && p.state === 'waiting' && p.to > p.from && !p.now.includes('\n')) out.push(Decoration.replace({ widget }).range(p.from, p.to));
    else {
      if (p.to > p.from) out.push(Decoration.mark({ class: 'cm-nv-sg-del' }).range(p.from, p.to));
      out.push(Decoration.widget({ widget, side: 1 }).range(p.to));
    }
  }
  for (const r of w.remarks) if (r.at) below(tableEnd(text, r.at) ?? r.at.to).remarks.push(r);
  for (const [at, u] of under) out.push(Decoration.widget({ widget: new Under(path, w, u.list, u.remarks), block: true, side: 1 }).range(state.doc.lineAt(Math.min(at, text.length)).to));
  return Decoration.set(out, true);
}

/** A remark on a row goes under its table, since nothing can stand between two rows. */
function tableEnd(text: string, at: { from: number; to: number }): number | null {
  if (!/^\s*\|/.test(text.slice(at.from, at.to))) return null;
  let end = at.to;
  for (let next = text.indexOf('\n', end); next >= 0; next = text.indexOf('\n', end)) {
    const stop = text.indexOf('\n', next + 1);
    const line = text.slice(next + 1, stop < 0 ? text.length : stop);
    if (!line.includes('|')) break;
    end = next + 1 + line.length;
  }
  return end;
}

export function pencils(path: string): Extension {
  const field = StateField.define<DecorationSet>({
    create: (state) => build(path, state),
    update: (value, tr) => (tr.effects.some((e) => e.is(redraw)) || tr.isUserEvent('undo') || tr.isUserEvent('redo') ? build(path, tr.state) : tr.docChanged ? value.map(tr.changes) : value),
    provide: (f) => EditorView.decorations.from(f),
  });
  const follow = ViewPlugin.define((view) => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = (ms: number): void => {
      clearTimeout(timer);
      timer = setTimeout(() => !gone && view.dispatch({ effects: redraw.of(null) }), ms);
    };
    const off = onSends(() => soon(0));
    return {
      update(u) {
        if (u.docChanged) soon(REST);
      },
      destroy() {
        gone = true;
        clearTimeout(timer);
        off();
      },
    };
  });
  return [field, alsoInBoxes.of((s) => s.field(field)), follow];
}

/** The next answer in pencil, after the last one gone to; the first again after the end. */
const lastGone = new Map<string, string>();
export function goTo(path: string): void {
  const view = editorsOf(path)[0]?.view();
  if (!view) return;
  const { now } = waitingOn(path, view.state.doc.toString());
  const places = [...(now?.pencils ?? []).filter((p) => p.state !== 'gone').map((p) => ({ key: p.key, at: p.after ?? p.from })), ...(now?.remarks ?? []).flatMap((r) => (r.at ? [{ key: `say-${r.key}`, at: r.at.to }] : []))].sort((a, b) => a.at - b.at);
  if (!places.length) return;
  const next = places[(places.findIndex((p) => p.key === lastGone.get(path)) + 1) % places.length];
  lastGone.set(path, next.key);
  view.dispatch({ effects: EditorView.scrollIntoView(Math.min(next.at, view.state.doc.length), { y: 'center' }) });
  requestAnimationFrame(() => {
    const drawn = view.dom.querySelector<HTMLElement>(`[data-key="${CSS.escape(next.key)}"]`);
    drawn?.querySelector('button')?.focus({ preventScroll: true });
  });
}
