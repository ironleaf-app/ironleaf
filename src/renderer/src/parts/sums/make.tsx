// Making a number work: the slip that gives it a name, a least and a most, or a sum. For a number already there, for a new
// one put in at the caret, and for changing one that works.

import type { EditorView } from '@codemirror/view';
import { useEffect, useMemo, useState } from 'react';
import { Trouble } from '../../../../shared/expression';
import { readNumber, sayAnswer, dressOf } from '../../../../shared/number-look';
import { guessName, numberAt } from '../../../../shared/number-names';
import { cellPlace, cellWords, readGrid } from '../../../../shared/table-edit';
import { Book, isName, keyOf, newAnswer, readNote, readSheet, writeNote, type Mark, type Ref } from '../../../../shared/sums';
import type { NamedNumber } from '../../../../shared/sums-api';
import { Btn, Field, PickOne } from '../../desk/kit/parts';
import { deskOf } from '../../editor/tableDesk';
import { inWhole, wholeOf } from '../../editor/within';
import { resolveNote } from '../../lib/resolve';
import { showError, toast } from '../../state/store';
import { book, renote, reshape, sheetIn, viewHolding } from './book';
import { hands } from './hands';
import { numbersOn } from './paint';
import { closeSlip, openSlip } from './slip';

type Kind = 'number' | 'sum';
interface Of {
  path: string;
  text: string;
  /** The number in the note's words; the caret alone when there is none yet. */
  from: number;
  to: number;
  /** One that works already, being changed. */
  mark?: Mark;
  ref?: Ref;
}

/** What a sum would come to, put here. */
function tryIt(of: Of, sum: string): { text: string; write: string } | { wrong: string } {
  const read = readNote(`= ${sum}`);
  if (!read?.sum) return { wrong: '' };
  // Worked out as if it stood where it is going, so "sum above" finds its column.
  const put = `${of.text.slice(0, of.from)}0${writeNote({ sum: read.sum })}${of.text.slice(of.mark ? of.mark.end : of.to)}`;
  const sheet = readSheet(put, of.path);
  const i = sheet.marks.findIndex((m) => m.from === of.from);
  if (i < 0) return { wrong: 'A sum can’t stand here.' };
  const b = new Book(new Map([...book().sheets, [of.path, sheet]]), (t, from) => resolveNote(t, from));
  try {
    const a = b.amount({ path: of.path, i });
    return { text: sayAnswer(a, dressOf(a), true), write: newAnswer(a, read.sum) };
  } catch (e) {
    return { wrong: e instanceof Trouble ? e.message : 'This sum can’t be read.' };
  }
}

function Form({ of, kind: first, onDone }: { of: Of; kind: Kind; onDone(): void }) {
  const empty = of.from === of.to;
  const { mark } = of;
  const [kind, setKind] = useState<Kind>(first);
  const [number, setNumber] = useState('');
  const [name, setName] = useState(() => mark?.name ?? (first === 'number' && !empty ? guessName(of.text, of.from, of.to) : ''));
  const [least, setLeast] = useState(mark?.min?.toString() ?? '');
  const [most, setMost] = useState(mark?.max?.toString() ?? '');
  const [sum, setSum] = useState(mark?.sum ?? '');
  const [away, setAway] = useState<NamedNumber[]>([]);
  useEffect(() => void window.nv.sums.named().then((all) => setAway(all.filter((n) => n.path !== of.path))).catch(() => {}), [of.path]);
  const here = useMemo(() => readSheet(of.text, of.path).marks.filter((m) => m.name && m.from !== of.mark?.from), [of]);
  const taken = here.some((m) => keyOf(m.name!) === keyOf(name));
  const got = useMemo(() => (kind === 'sum' && sum.trim() ? tryIt(of, sum) : null), [of, kind, sum]);

  const range = least.trim() || most.trim() ? [least, most].map((s) => readNumber(s)?.a.v) : null;
  const wrong = name.trim() && !isName(name) ? 'A name starts with a letter, and has only letters, numbers, spaces and hyphens.'
    : taken ? `Another number here is called “${name.trim()}”.`
    : kind === 'number' && !name.trim() ? 'Give it a name, so that sums can use it.'
    : kind === 'number' && empty && !readNumber(number) ? 'Say what the number is.'
    : kind === 'number' && range && (range[0] === undefined || range[1] === undefined || range[0] >= range[1]) ? 'Give both a least and a most, the smaller first.'
    : kind === 'sum' && (!got || 'wrong' in got) ? (got as { wrong: string } | null)?.wrong || 'Say what it is worked out from.'
    : '';
  const [asked, setAsked] = useState(false);

  /** The last word being typed in the sum, for the names that finish it. */
  const last = /(?:\[\[)?[\p{L}][\p{L}\p{N} '’-]*$/u.exec(sum)?.[0] ?? '';
  const like = (s: string) => !last || keyOf(s).includes(keyOf(last.replace('[[', '')));
  const offers = [
    ...here.filter((m) => like(m.name!)).map((m) => ({ id: m.name!, say: m.name!, written: m.written, write: m.name! })),
    ...away.filter((n) => like(n.name) || like(n.title)).map((n) => ({ id: `${n.path}:${n.name}`, say: `${n.title} › ${n.name}`, written: n.written, write: `[[${n.title}]].${n.name}` })),
  ].slice(0, 7);
  const add = (write: string) => {
    const before = last ? sum.slice(0, sum.length - last.length) : sum;
    setSum(`${before}${before.trim() && !/[-+*/^(,<>=]\s*$/.test(before) ? ' + ' : ''}${write} `);
  };

  const keep = () => {
    if (wrong) return setAsked(true);
    const said = { ...(name.trim() ? { name: name.trim().replace(/\s+/g, ' ') } : {}), ...(kind === 'sum' ? { sum: sum.trim() } : range ? { min: range[0], max: range[1] } : {}) };
    onDone();
    if (of.ref) return void renote(of.ref, said).catch(showError);
    const answer = got && 'write' in got ? got.write.replace(/<!--.*?-->/, writeNote(said)) : '';
    const insert = kind === 'sum' ? (empty ? answer : answer.replace(/(-->).*$/, '$1')) : `${empty ? number.trim() : of.text.slice(of.from, of.to)}${writeNote(said)}`;
    void reshape(of.path, [{ from: of.from, to: of.to, insert }]).then((ok) => ok || toast('This note can’t be changed.'), showError);
    hands();
  };

  return (
    <form className="x-sums-form" onSubmit={(e) => (e.preventDefault(), keep())}>
      {!mark && <PickOne name="What kind of number" of={[{ id: 'number', label: 'A number I set' }, { id: 'sum', label: 'Worked out' }]} value={kind} onChange={setKind} />}
      {kind === 'number' && empty && <Field name="Number"><input className="d-box" data-first="" value={number} placeholder="$18,500" onChange={(e) => setNumber(e.target.value)} /></Field>}
      {kind === 'sum' && (
        <Field name="Worked out from">
          <input className="d-box" data-first="" value={sum} placeholder="van + fit-out" spellCheck={false} onChange={(e) => setSum(e.target.value)} />
        </Field>
      )}
      {kind === 'sum' && offers.length > 0 && (
        <ul className="x-sums-offers" aria-label="Numbers with a name">
          {offers.map((o) => <li key={o.id}><button type="button" onClick={() => add(o.write)}>{o.say}<small>{o.written}</small></button></li>)}
        </ul>
      )}
      {got && 'text' in got && <p className="x-sums-comes">Comes to <b>{got.text}</b></p>}
      <Field name={kind === 'sum' ? 'Name, if other sums will use it' : 'Name'}><input className="d-box" {...(!(kind === 'number' && empty) && kind !== 'sum' ? { 'data-first': '' } : {})} value={name} spellCheck={false} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} /></Field>
      {kind === 'number' && (
        <div className="x-sums-two">
          <Field name="Least, if there is one"><input className="d-box" value={least} inputMode="decimal" onChange={(e) => setLeast(e.target.value)} /></Field>
          <Field name="Most"><input className="d-box" value={most} inputMode="decimal" onChange={(e) => setMost(e.target.value)} /></Field>
        </div>
      )}
      {wrong && (asked || taken || (got && 'wrong' in got && got.wrong && !offers.length)) && <p className="x-sums-say" data-wrong="" role="alert">{wrong}</p>}
      <div className="x-sums-acts">
        <Btn kind="quiet" type="button" onClick={() => closeSlip(true)}>Cancel</Btn>
        <Btn kind="main" type="submit">{mark ? 'Change it' : 'Make it work'}</Btn>
      </div>
    </form>
  );
}

const open = (at: HTMLElement | DOMRect, of: Of, kind: Kind, after?: () => void) =>
  openSlip({ at, name: of.mark ? 'Change this number' : 'Make this number work', writes: true, keys: true, back: after }, <Form of={of} kind={kind} onDone={() => (closeSlip(), after?.())} />);

/** One that works already. */
export function openForm(at: HTMLElement, ref: Ref): void {
  const view = viewHolding(at);
  if (!view) return;
  const { doc } = wholeOf(view).state;
  const mark = sheetIn(doc).marks[ref.i];
  if (mark) open(at, { path: ref.path, text: doc.toString(), from: mark.from, to: mark.to, mark, ref }, mark.sum === undefined ? 'number' : 'sum');
}

/** The note a caret is in, and where: a table's cell has an editor of its own. */
function placeOf(view: EditorView, path: string): Of {
  const { main } = view.state.selection;
  const line = view.state.doc.lineAt(main.from);
  const num = main.to <= line.to ? numberAt(line.text, main.from - line.from, main.to - line.from) : null;
  const [from, to] = num ? [line.from + num.from, line.from + num.to] : [main.head, main.head];
  const td = view.dom.closest<HTMLElement>('[data-row][data-col]');
  const place = td && deskOf(td)?.place();
  const note = td && viewHolding(td);
  if (!td || !place || !note) return { path, text: wholeOf(view).state.doc.toString(), from: inWhole(view, from), to: inWhole(view, to) };
  const text = wholeOf(note).state.doc.toString();
  const source = note.state.sliceDoc(place.from, place.to);
  const [row, col] = [Number(td.dataset.row), Number(td.dataset.col)];
  const cell = cellPlace(source, row, col);
  const said = readGrid(source)?.rows[row]?.[col] ?? '';
  // A cell written with marks of its own doesn't line up letter for letter: its number is looked for instead.
  const shift = inWhole(note, place.from) + (cell?.from ?? 0);
  const same = cellWords(said) === said;
  const at = same ? from : Math.max(0, said.indexOf(view.state.sliceDoc(from, to)));
  return { path, text, from: shift + at, to: shift + at + (to - from) };
}

/** From the line, the word bar, the menu, a key or "/": the number at the caret, or a new one. */
export function makeWorking(view: EditorView, path: string, kind: Kind = 'number'): void {
  const of = placeOf(view, path);
  // On one that works already, it is that one's own slip.
  const i = readSheet(of.text, path).marks.findIndex((m) => m.from <= of.to && m.end >= of.from);
  if (i >= 0) {
    const el = numbersOn(viewHolding(view.dom)?.dom ?? view.dom).find(([, r]) => r.path === path && r.i === i)?.[0];
    if (el) return openForm(el, { path, i });
  }
  const { main } = view.state.selection;
  const c = view.coordsAtPos(main.head) ?? view.dom.getBoundingClientRect();
  open(new DOMRect(c.left, c.top, 0, c.bottom - c.top), of, kind, () => view.focus());
}
