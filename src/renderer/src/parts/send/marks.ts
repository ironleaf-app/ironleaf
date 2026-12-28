// A place to fill in, while it is written: its brackets step back, and with the cursor in it, what kind of answer it wants
// can be chosen. A line with none of them costs one look for "[ ".

import { syntaxTree } from '@codemirror/language';
import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, showTooltip, ViewPlugin, type DecorationSet, type Tooltip, type ViewUpdate } from '@codemirror/view';
import { marksIn, writeMark, type FoundMark, type GapKind } from '../../../../shared/send-gaps';

const ask = Decoration.mark({ class: 'x-send-ask' });

const inCode = (state: EditorState, at: number): boolean => /code|comment|math/i.test(syntaxTree(state).resolveInner(at, 1).name);

function draw(view: EditorView): DecorationSet {
  const out: Range<Decoration>[] = [];
  let done = 0;
  for (const { from, to } of view.visibleRanges)
    for (let at = Math.max(from, done); at <= to; done = at) {
      const line = view.state.doc.lineAt(at);
      for (const m of marksIn(line.text)) if (!inCode(view.state, line.from + m.from + 1)) out.push(ask.range(line.from + m.from, line.from + m.to));
      at = line.to + 1;
    }
  return Decoration.set(out);
}

const seen = ViewPlugin.define(
  (view) => ({
    drawn: draw(view),
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.drawn = draw(u.view);
    },
  }),
  { decorations: (p) => p.drawn },
);

export const KINDS: { id: GapKind; name: string; like: Omit<FoundMark, 'from' | 'to' | 'kind'> }[] = [
  { id: 'words', name: 'A few words', like: { label: 'your answer', choices: [] } },
  { id: 'lines', name: 'Many lines', like: { label: 'anything else', choices: [] } },
  { id: 'number', name: 'A number', like: { label: 'how many', choices: [] } },
  { id: 'day', name: 'A day', like: { label: 'which day', choices: [] } },
  { id: 'yes', name: 'Yes or no', like: { label: '', choices: ['yes', 'no'] } },
  { id: 'one', name: 'One of several', like: { label: '', choices: ['this', 'that', 'neither'] } },
  { id: 'any', name: 'Any of several', like: { label: '', choices: ['this', 'that', 'the other'] } },
];

/** The mark as another kind, its own words kept where they still mean something. */
export function asKind(m: Pick<FoundMark, 'kind' | 'label' | 'choices'>, kind: GapKind): string {
  const { like } = KINDS.find((k) => k.id === kind)!;
  const many = kind === 'one' || kind === 'any';
  return writeMark({ kind, label: m.label || like.label, choices: many && m.choices.length > 1 && m.kind !== 'yes' ? m.choices : like.choices });
}

function markAt(state: EditorState): (FoundMark & { start: number }) | null {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  if (main.anchor < line.from || main.anchor > line.to) return null;
  const at = main.head - line.from;
  const m = marksIn(line.text).find((x) => at > x.from && at < x.to);
  return m && !inCode(state, line.from + m.from + 1) ? { ...m, start: line.from } : null;
}

function chooser(state: EditorState): Tooltip | null {
  const m = markAt(state);
  if (!m || state.readOnly) return null;
  return {
    pos: m.start + m.from,
    above: false,
    create: (view) => {
      const dom = document.createElement('div');
      dom.className = 'x-send-kinds';
      dom.setAttribute('role', 'toolbar');
      dom.setAttribute('aria-label', 'What to ask for here');
      for (const k of KINDS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = k.name;
        b.setAttribute('aria-pressed', String(k.id === m.kind));
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => {
          const now = markAt(view.state);
          if (!now) return;
          const insert = asKind(now, k.id);
          const from = now.start + now.from;
          view.dispatch({ changes: { from, to: now.start + now.to, insert }, selection: inside(insert, from), userEvent: 'input' });
          view.focus();
        });
        dom.append(b);
      }
      // On the last line in sight the sheet's own edge would cut it off, so there it goes over the line instead.
      const positioned = (): void => {
        dom.style.translate = '';
        const edge = view.dom.closest('.d-sheet')?.getBoundingClientRect().bottom ?? innerHeight;
        const box = dom.getBoundingClientRect();
        if (box.bottom > edge) dom.style.translate = `0 ${-box.height - view.defaultLineHeight}px`;
      };
      return { dom, positioned };
    },
  };
}

/** The words of a mark to type over, with what says its kind left alone. */
export function inside(mark: string, from: number): { anchor: number; head: number } {
  const lead = /^\[ (?:(?:number|day|any|one): )?/.exec(mark)![0].length;
  const tail = /…? \]$/.exec(mark)![0].length;
  return { anchor: from + lead, head: from + mark.length - tail };
}

const choosing = StateField.define<Tooltip | null>({
  create: () => null,
  update(was, tr) {
    if (!tr.docChanged && !tr.selection) return was;
    const now = chooser(tr.state);
    // The same mark with the same kind keeps its row of buttons, so the pointer isn't left over nothing.
    return now && was && was.pos === now.pos && !tr.docChanged ? was : now;
  },
  provide: (f) => showTooltip.from(f),
});

export const marks: Extension = [seen, choosing];
