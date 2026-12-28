// A task line's owner and day as chips while writing (8.0 section E, 29 Oct 2026): in Live Preview the line's "—
// Sam Okafor · by 13 Nov" (or its 📅 day, or a day typed in plain words) reads as two small chips at the line's
// end, the day tinted when it is today or past. Every owner chips the same, the note owner included, a done line
// muted (p16). The Markdown shows again on the line the cursor is on, as with everything else in Live Preview.
// Clicking the day chip changes the day; the line is rewritten the one plain way Tasks reads (src/shared/tasks.ts
// setTaskDue). A plain-words day is written canonically once the cursor leaves its line (src/shared/note-task.ts),
// so "fri" written today is still that Friday next week.

import { MapMode, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { TASK_LINE } from '../../../shared/markdown';
import { dueChipTone, plainDateRewrite, taskChips, taskMarks } from '../../../shared/note-task';
import { itsWords, setTaskDue } from '../../../shared/tasks';
import { minPopupTop } from '../lib/windowButtons';
import { toast } from '../state/store';
import { isEnterKey } from '../lib/enterKey';
import { parentNowComplete, setTaskIds, taskTree, waitingOn } from '../../../shared/task-deps';

// 3.1 wave B (#5): a parent task's parts as "2/5" at its line's end, and "waiting" on a task that waits on an open one.
class PartsChip extends WidgetType {
  constructor(
    readonly done: number,
    readonly total: number,
  ) {
    super();
  }
  eq(other: PartsChip) {
    return other.done === this.done && other.total === this.total;
  }
  toDOM() {
    const chip = document.createElement('span');
    chip.className = `cm-nv-chip wb-chip-parts${this.done === this.total ? ' is-all' : ''}`;
    chip.title = `${this.done} of ${this.total} parts done`;
    chip.style.setProperty('--wb-pct', `${Math.round((this.done / this.total) * 100)}%`);
    const dot = document.createElement('span');
    dot.className = 'wb-chip-ring';
    dot.setAttribute('aria-hidden', 'true');
    const words = document.createElement('span');
    words.textContent = `${this.done}/${this.total}`;
    chip.append(dot, words);
    return chip;
  }
}

/** Any other mark on the line, in words: "done today", "pressing", "weekly". */
class MarkChip extends WidgetType {
  constructor(readonly words: string) {
    super();
  }
  eq(other: MarkChip) {
    return other.words === this.words;
  }
  toDOM() {
    const chip = document.createElement('span');
    chip.className = 'cm-nv-chip cm-nv-chip-mark';
    chip.textContent = this.words;
    return chip;
  }
}

class WaitChip extends WidgetType {
  constructor(readonly words: string) {
    super();
  }
  eq(other: WaitChip) {
    return other.words === this.words;
  }
  toDOM() {
    const chip = document.createElement('span');
    chip.className = 'cm-nv-chip wb-chip-wait';
    chip.title = `Waiting on ${this.words}. It stays off Today until that is done.`;
    chip.textContent = `Waiting on ${this.words}`;
    return chip;
  }
}

// The window learns which task ids are open once, the first time a line waits on one (the Tasks view keeps it fresh).
let idsAsked = 0;
let idsVersion = 0;
function askIds(view: EditorView): void {
  // Asked again after a short while, so a task ticked elsewhere lets this one go.
  if (Date.now() - idsAsked < 15_000) return;
  idsAsked = Date.now();
  void window.nv.tasks.view().then(
    (d) => {
      if (d.ids) setTaskIds(new Map(d.ids));
      idsVersion++;
      view.dispatch({});
    },
    () => undefined,
  );
}

class OwnerChip extends WidgetType {
  constructor(
    readonly name: string,
    readonly done: boolean = false,
  ) {
    super();
  }
  eq(other: OwnerChip) {
    return other.name === this.name && other.done === this.done;
  }
  toDOM() {
    const chip = document.createElement('span');
    chip.className = `cm-nv-chip cm-nv-chip-owner${this.done ? ' is-done' : ''}`;
    chip.title = `With ${this.name}`;
    const initial = document.createElement('span');
    initial.className = 'cm-nv-chip-initial';
    initial.textContent = this.name.trim().charAt(0).toUpperCase() || '?';
    const words = document.createElement('span');
    words.textContent = this.name;
    chip.append(initial, words);
    return chip;
  }
}

class DueChip extends WidgetType {
  constructor(
    readonly words: string,
    readonly tone: 'today' | 'overdue' | 'done' | '',
    readonly iso: string,
  ) {
    super();
  }
  eq(other: DueChip) {
    return other.words === this.words && other.tone === this.tone && other.iso === this.iso;
  }
  toDOM() {
    const chip = document.createElement('span');
    chip.className = `cm-nv-chip cm-nv-chip-due${this.tone ? ` is-${this.tone}` : ''}`;
    chip.dataset.due = this.iso;
    chip.setAttribute('role', 'button');
    chip.title = this.tone === 'overdue' ? 'Past its day. Click to change it' : 'Click to change the day';
    chip.textContent = this.words;
    return chip;
  }
  ignoreEvent() {
    return false;
  }
}

const todayIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function touchesLine(view: EditorView, lineFrom: number, lineTo: number): boolean {
  return view.hasFocus && view.state.selection.ranges.some((r) => r.from <= lineTo && r.to >= lineFrom);
}

function build(view: EditorView): DecorationSet {
  const out: Range<Decoration>[] = [];
  const now = new Date();
  const today = todayIso(now);
  const { doc } = view.state;
  const tree = doc.length < 400_000 ? taskTree(doc.toString()) : new Map();
  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (TASK_LINE.test(line.text)) {
        const chips = taskChips(line.text, now);
        if (chips && !touchesLine(view, line.from, line.to)) {
          // The day, where it is written, becomes its chip (a linked owner stays the mention chip Live Preview draws).
          if (chips.due && chips.dueSpan) {
            const tone = dueChipTone(chips.due, today, chips.done);
            out.push(Decoration.replace({ widget: new DueChip(chips.dueWords!, tone, chips.due) }).range(line.from + chips.dueSpan[0], line.from + chips.dueSpan[1]));
          }
          if (chips.owner && chips.ownerSpan && !chips.ownerRaw?.includes('[[')) {
            out.push(Decoration.replace({ widget: new OwnerChip(chips.owner, chips.done) }).range(line.from + chips.ownerSpan[0], line.from + chips.ownerSpan[1]));
          }
          // The separators the chips replace hide with them (p14): no stray dash or dot beside the chips.
          for (const [a, b] of chips.hideSpans ?? []) {
            if (b > a && a >= 0 && b <= line.text.length) out.push(Decoration.replace({}).range(line.from + a, line.from + b));
          }
        }
        if (!touchesLine(view, line.from, line.to))
          for (const m of taskMarks(line.text, now)) out.push(Decoration.replace(m.words ? { widget: new MarkChip(m.words) } : {}).range(line.from + m.at, line.from + m.end));
        const node = tree.get(line.number - 1);
        if (node?.total) out.push(Decoration.widget({ widget: new PartsChip(node.doneCount, node.total), side: 1 }).range(line.to));
        if (line.text.includes('⛔') && !node?.done) {
          askIds(view);
          const w = waitingOn(line.text);
          // Nothing open to wait on (or not known yet): no chip.
          if (w.length) out.push(Decoration.widget({ widget: new WaitChip(w.map((x) => `“${itsWords(x.words)}”`).join(', ')), side: 1 }).range(line.to));
        }
      }
      pos = line.to + 1;
    }
  }
  return Decoration.set(out, true);
}

let openPicker: (() => void) | null = null;

/** The day chip's small picker: Save writes the day the plain way; Clear takes it off the line. */
function showPicker(view: EditorView, chipEl: HTMLElement, iso: string): void {
  openPicker?.();
  const box = document.createElement('div');
  box.className = 'rm-picker nv-due-picker';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Change the day');
  box.innerHTML = `
    <div class="rm-picker-head">Due</div>
    <div class="rm-picker-fields"><label><span>Day</span><input type="date" class="rm-picker-date" value="${iso}"></label></div>
    <div class="rm-picker-actions">
      <button type="button" class="rm-picker-remove">Clear</button>
      <span></span>
      <button type="button" class="button rm-picker-cancel">Cancel</button>
      <button type="button" class="button primary rm-picker-save">Save</button>
    </div>`;
  document.body.append(box);
  const rect = chipEl.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 288))}px`;
  // Never up under the window buttons (8.6.1): below their band.
  box.style.top = `${rect.bottom + 160 > window.innerHeight ? Math.max(minPopupTop(), rect.top - 166) : Math.max(minPopupTop(), rect.bottom + 6)}px`;
  const date = box.querySelector<HTMLInputElement>('.rm-picker-date')!;
  date.focus();
  const close = () => {
    box.remove();
    document.removeEventListener('pointerdown', outside, true);
    openPicker = null;
  };
  const outside = (e: Event) => {
    if (!box.contains(e.target as Node)) close();
  };
  document.addEventListener('pointerdown', outside, true);
  openPicker = close;
  const write = (next: string | null) => {
    const line = view.state.doc.lineAt(view.posAtDOM(chipEl));
    const changed = setTaskDue(line.text, next);
    if (changed !== line.text) view.dispatch({ changes: { from: line.from, to: line.to, insert: changed } });
    close();
    view.focus();
  };
  // Save with no day says so (9.2 uplift F89): empty never silently clears — Clear is the way to clear.
  const save = () => {
    if (!date.value) {
      toast('Pick a day first, or Clear to take it off.');
      return;
    }
    write(date.value);
  };
  box.querySelector('.rm-picker-save')!.addEventListener('click', save);
  box.querySelector('.rm-picker-remove')!.addEventListener('click', () => write(null));
  box.querySelector('.rm-picker-cancel')!.addEventListener('click', () => {
    close();
    view.focus();
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      view.focus();
    } else if (isEnterKey(e)) {
      e.preventDefault();
      save();
    }
  });
}

/** The last open part of a task just ticked in the note: offer to tick the parent too (3.1 wave B, #5). */
export function offerParent(u: Pick<ViewUpdate, 'changes' | 'state' | 'startState' | 'view'>): void {
  const ticked: number[] = [];
  u.changes.iterChangedRanges((_fa, _ta, fromB, toB) => {
    const a = u.state.doc.lineAt(fromB).number;
    const b = u.state.doc.lineAt(Math.min(toB, u.state.doc.length)).number;
    for (let n = a; n <= b && ticked.length < 4; n++) if (/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[xX]\]/.test(u.state.doc.line(n).text)) ticked.push(n);
  });
  if (!ticked.length) return;
  const was = u.startState.doc;
  const text = u.state.doc.toString();
  const back = u.changes.invertedDesc;
  for (const n of ticked) {
    // Only a box that was open before this change: the line as it was, found through the change (lines added above
    // in the same step shift the numbers; 3.1 review, 9 Dec 2026).
    // A box written in this very step (pasted, typed whole) has no earlier line and counts as open.
    const line = u.state.doc.line(n);
    const at = back.mapPos(line.from + line.text.indexOf('['), -1, MapMode.TrackDel);
    if (at !== null && /\[[xX]\]/.test(was.lineAt(at).text.slice(0, 12))) continue;
    const p = parentNowComplete(text, n - 1);
    if (p === null) continue;
    const view = u.view;
    const parentText = u.state.doc.line(p + 1).text;
    const words = parentText.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[.\]\s+/, '').slice(0, 60);
    toast(
      `Every part is done. Tick “${words}” too?`,
      {
        label: 'Tick it',
        run: () => {
          const line = view.state.doc.line(p + 1);
          const next = line.text.replace(/\[[^\]]\]/, '[x]');
          if (next !== line.text) view.dispatch({ changes: { from: line.from, to: line.to, insert: next } });
        },
      },
      9000,
    );
    return;
  }
}

/** Live Preview's task chips, their picker, and plain-words days made canonical on leaving the line. */
export function taskChipPills(): Extension {
  const pills = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      seen = idsVersion;
      constructor(view: EditorView) {
        this.decorations = build(view);
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || this.seen !== idsVersion) {
          this.seen = idsVersion;
          this.decorations = build(u.view);
        }
        if (u.docChanged && u.transactions.some((t) => t.isUserEvent('input'))) offerParent(u);
        // Leaving the note leaves the line too: the day is written before the note is put away.
        const left = u.focusChanged && !u.view.hasFocus;
        // And so does Enter, on the way to the next one.
        const entered = u.docChanged && u.state.doc.lines === u.startState.doc.lines + 1 && u.transactions.some((t) => t.isUserEvent('input')) && u.state.doc.lineAt(u.state.selection.main.head).number === u.startState.doc.lineAt(u.startState.selection.main.head).number + 1;
        if ((u.selectionSet && !u.docChanged && u.view.hasFocus) || entered || left) {
          const was = u.startState.doc.lineAt(u.startState.selection.main.head).number;
          const is = left ? 0 : u.state.doc.lineAt(u.state.selection.main.head).number;
          if (was !== is && was <= u.state.doc.lines) {
            const line = u.state.doc.line(was);
            const change = plainDateRewrite(line.text, new Date());
            if (change) {
              const view = u.view;
              queueMicrotask(() => {
                if (was > view.state.doc.lines || view.state.doc.line(was).text !== line.text) return;
                view.dispatch({ changes: { from: view.state.doc.line(was).from + change.from, to: view.state.doc.line(was).from + change.to, insert: change.insert }, userEvent: 'input.date' });
              });
            }
          }
        }
      }
    },
    { decorations: (v) => v.decorations },
  );
  return [
    pills,
    EditorView.domEventHandlers({
      mousedown(event, view) {
        const chip = (event.target as HTMLElement).closest('.cm-nv-chip-due') as HTMLElement | null;
        if (!chip?.dataset.due) return false;
        event.preventDefault();
        if (!view.state.facet(EditorView.editable)) return true;
        showPicker(view, chip, chip.dataset.due);
        return true;
      },
    }),
  ];
}
