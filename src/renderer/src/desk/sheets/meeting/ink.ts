// A meeting's note as the editor draws it: the transcript's own lines folded away (the page lists them under the note),
// the assistant's lines in pencil, voices by their names, and beside what was said at a known moment, the moment.

import { EditorSelection, EditorState, RangeSet, StateEffect, StateField, type Range, type Text } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { useEffect, type RefObject } from 'react';
import { speakerNum, type SpeakerNames } from '../../../../../shared/meeting-speakers';
import { isQuestionLine } from '../../../../../shared/questions';
import { stamp } from '../../../../../shared/recorder';
import { editorFor, useEditorsVersion } from '../../../state/layout';
import { filledLines, stillPencil } from './pencil';

export interface Ink {
  pencil: string[] | null;
  names: SpeakerNames;
  /** When each line was said, by the line as written. */
  moments: Map<string, number>;
  play(at: number): void;
}

class Moment extends WidgetType {
  constructor(readonly at: number, readonly play: (at: number) => void) {
    super();
  }
  override eq(other: Moment): boolean {
    return other.at === this.at;
  }
  toDOM(): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pp-moment';
    b.textContent = stamp(this.at);
    b.title = 'Hear this in the recording';
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => this.play(this.at));
    return b;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}
class Name extends WidgetType {
  constructor(readonly name: string) {
    super();
  }
  override eq(other: Name): boolean {
    return other.name === this.name;
  }
  toDOM(): HTMLElement {
    const s = document.createElement('span');
    s.textContent = this.name;
    return s;
  }
}

interface Drawn {
  ink: Ink | null;
  marks: DecorationSet;
  /** The transcript's lines, which nothing typed can reach. */
  hidden: { from: number; to: number } | null;
}

function draw(doc: Text, ink: Ink | null): Drawn {
  if (!ink) return { ink, marks: Decoration.none, hidden: null };
  const text = doc.toString();
  const marks: Range<Decoration>[] = [];
  const lines = filledLines(text);
  const pencilled = new Set(stillPencil(lines, ink.pencil));
  for (const l of lines) {
    const at = doc.line(l.line + 1);
    if (pencilled.has(l)) marks.push(Decoration.line({ class: 'pp-pencil' }).range(at.from));
    for (const m of l.raw.matchAll(/\bSpeaker\s+(\d+)\b/gi)) {
      const name = Object.entries(ink.names).find(([id]) => speakerNum(id) === Number(m[1]))?.[1];
      if (name) marks.push(Decoration.replace({ widget: new Name(name) }).range(at.from + m.index, at.from + m.index + m[0].length));
    }
    if (isQuestionLine(l.raw)) {
      const mark = at.from + l.raw.indexOf('?');
      marks.push(Decoration.line({ class: 'pp-ask' }).range(at.from), Decoration.mark({ class: 'pp-q' }).range(mark - 1, mark + 1));
      const tail = /\s[—–]\s+(?:asked by|for|answer:|owned by)\s/i.exec(l.raw);
      if (tail) marks.push(Decoration.mark({ class: 'pp-tail' }).range(at.from + tail.index, at.to));
    }
    const said = ink.moments.get(l.raw);
    if (said !== undefined) marks.push(Decoration.widget({ widget: new Moment(said, ink.play), side: 1 }).range(at.to));
  }
  const head = /^##[ \t]+transcript[ \t]*$/im.exec(text);
  let hidden: Drawn['hidden'] = null;
  if (head) {
    const next = /\n##[ \t]+\S/.exec(text.slice(head.index + 3));
    hidden = { from: head.index, to: next ? head.index + 3 + next.index : text.length };
    marks.push(Decoration.replace({ block: true }).range(hidden.from, hidden.to));
  }
  return { ink, marks: RangeSet.of(marks, true), hidden };
}

const setInk = StateEffect.define<Ink | null>();
const field = StateField.define<Drawn>({
  create: () => ({ ink: null, marks: Decoration.none, hidden: null }),
  update(was, tr) {
    const set = tr.effects.find((e) => e.is(setInk));
    const ink = set ? (set.value as Ink | null) : was.ink;
    return set || (ink && tr.docChanged) ? draw(tr.state.doc, ink) : was;
  },
  provide: (f) => EditorView.decorations.from(f, (d) => d.marks),
});

/** The caret never rests in the folded lines, and nothing typed or rubbed out beside them reaches in. */
const keepOut = EditorState.transactionFilter.of((tr) => {
  const h = tr.startState.field(field, false)?.hidden;
  if (!h || h.from === 0 || !(tr.selection || tr.docChanged)) return tr;
  const [from, to] = [tr.changes.mapPos(h.from, 1), tr.changes.mapPos(h.to, -1)];
  const { empty, head } = tr.newSelection.main;
  if (!empty || head < from || head > to) return tr;
  const past = tr.startState.selection.main.head < h.from && to < tr.newDoc.length;
  return [tr, { selection: EditorSelection.cursor(past ? to + 1 : from - 1), sequential: true }];
});
const guard = EditorState.changeFilter.of((tr) => {
  const h = tr.startState.field(field, false)?.hidden;
  if (!h || !(tr.isUserEvent('input') || tr.isUserEvent('delete'))) return true;
  const { from, to } = tr.startState.selection.main;
  return from < h.from && to >= h.to ? true : [h.from, h.to];
});

/** Draws the meeting's marks in the note's editor (null: none, as in an ordinary note). */
export function useInk(tabId: string, ink: Ink | null): void {
  const editors = useEditorsVersion();
  useEffect(() => {
    const view = editorFor(tabId)?.view();
    if (!view) return;
    const known = view.state.field(field, false);
    if (!known && !ink) return;
    view.dispatch({ effects: [...(known ? [] : [StateEffect.appendConfig.of([field, keepOut, guard])]), setInk.of(ink)] });
    const { empty, head } = view.state.selection.main;
    const h = view.state.field(field).hidden;
    if (h && empty && h.from > 0 && head >= h.from && head <= h.to) view.dispatch({ selection: { anchor: h.from - 1 } });
  }, [tabId, ink, editors]);
}

/** The same pencil while the note is only being read: a paragraph or an item is in pencil when every line of it is. */
export function useReadingInk(within: RefObject<HTMLElement | null>, text: string, pencil: string[] | null, on: boolean): void {
  useEffect(() => {
    const page = within.current?.closest('.d-scroll');
    if (!on || !page) return;
    const lines = filledLines(text);
    const pencilled = new Set(stillPencil(lines, pencil).map((l) => l.line));
    const mark = () => {
      const blocks = [...page.querySelectorAll<HTMLElement>('.reading-body > [data-line]:not(ul, ol), .reading-body > :is(ul, ol) > li[data-line]')];
      blocks.forEach((el, i) => {
        const [from, to] = [Number(el.dataset.line), Number(blocks[i + 1]?.dataset.line ?? Infinity)];
        const own = lines.filter((l) => l.line >= from && l.line < to);
        el.classList.toggle('pp-pencil', own.length > 0 && own.every((l) => pencilled.has(l.line)));
        el.classList.toggle('pp-ask', own.length > 0 && isQuestionLine(own[0].raw));
      });
    };
    mark();
    const watch = new MutationObserver(mark);
    watch.observe(page, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [within, text, pencil, on]);
}
