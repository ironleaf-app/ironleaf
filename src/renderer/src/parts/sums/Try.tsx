// Working numbers to play with, on three lines held in memory. The reading, the sums and the working backwards are the ones
// notes use, so what happens here is what happens there.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { readNumber, sayChange, sayNumber, stepFor, toStep } from '../../../../shared/number-look';
import { Book, numberEdits, readSheet, withEdits, type NumberText, type Ref } from '../../../../shared/sums';
import { Btn } from '../../desk/kit/parts';

const START = `A Saturday at the market: we sell 60<!-- jars --> jars at $9.50<!-- price --> each, after $85<!-- stall fee --> for the stall.
That leaves $485<!-- left = jars * price - stall fee --> in the tin.`;
const APART = 4;
const refTo = (i: number): Ref => ({ path: '', i });
interface Pull {
  i: number;
  value: number;
}

export function SumsTry() {
  const [text, setText] = useState(START);
  const [pull, setPull] = useState<Pull | null>(null);
  const [ask, setAsk] = useState<number | null>(null);
  /** The numbers the last change wrote, lit in the file's own words. */
  const [wrote, setWrote] = useState<ReadonlySet<number>>(new Set());
  const [file, setFile] = useState(false);
  const held = useRef<{ x: number; from: number } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const sheet = useMemo(() => readSheet(text), [text]);
  const book = useMemo(() => new Book(new Map([['', sheet]])), [sheet]);
  const ways = useMemo(() => {
    const answer = sheet.marks.findIndex((m) => m.sum !== undefined);
    book.suppose([]);
    return ask === null ? [] : book.roots(refTo(answer)).map((by) => ({ i: by.i, to: book.give(refTo(answer), ask, by) }));
  }, [ask, book, sheet]);
  book.suppose(pull ? [[refTo(pull.i), pull.value]] : []);
  const now = sheet.marks.map((m, i) => ({ m, ...book.answer(refTo(i)) }));

  const stop = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    held.current = null;
    setPull(null);
    setAsk(null);
  };
  const keep = (at: Pull, said?: string) => {
    book.suppose([[refTo(at.i), at.value]]);
    const to = new Map<number, NumberText>();
    sheet.marks.forEach((m, i) => {
      const next = i === at.i && said ? said : book.answer(refTo(i)).text;
      if (next !== m.written) to.set(i, { text: next });
    });
    stop();
    setWrote(new Set(to.keys()));
    setText(withEdits(text, numberEdits(text, sheet, to)));
  };
  const letGo = (at: Pull) => {
    held.current = null;
    if (sheet.marks[at.i].sum === undefined) keep(at);
    else setAsk(at.value);
  };
  const move = (i: number, from: number, steps: number, e: { shiftKey: boolean; ctrlKey: boolean }): Pull => {
    const m = sheet.marks[i];
    const step = stepFor(m.a.v, m.dress) * (e.shiftKey ? 0.1 : e.ctrlKey ? 10 : 1);
    const next = { i, value: Math.max(m.sum === undefined ? 0 : -Infinity, toStep(from + steps * step, step)) };
    setPull(next);
    return next;
  };

  const down = (i: number) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    stop();
    held.current = { x: e.clientX, from: sheet.marks[i].a.v };
  };
  const drag = (i: number) => (e: PointerEvent<HTMLElement>) => {
    const steps = held.current ? Math.trunc((e.clientX - held.current.x) / APART) : 0;
    if (held.current && (steps || pull)) move(i, held.current.from, steps, e);
  };
  const up = () => (pull && held.current ? letGo(pull) : (held.current = null));
  const key = (i: number) => (e: KeyboardEvent) => {
    if (e.key === 'Escape' && (pull || ask !== null)) {
      e.preventDefault();
      e.stopPropagation();
      return stop();
    }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const next = move(i, pull?.i === i ? pull.value : sheet.marks[i].a.v, e.key === 'ArrowUp' ? 1 : -1, e);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => letGo(next), 700);
  };

  const number = (i: number) => {
    const { m, value, text: said } = now[i];
    const by = pull && pull.i !== i ? readNumber(said)!.a.v - m.a.v : 0;
    return (
      <span
        key={i} className="x-sums-n" role="spinbutton" tabIndex={0} aria-label={m.name} aria-valuenow={value} aria-valuetext={said} data-kind={m.sum === undefined ? 'number' : 'answer'}
        data-chosen={pull?.i === i ? '' : undefined} data-by={by ? sayChange(0, by, m.dress) : undefined} data-at={by ? 'over' : undefined}
        onPointerDown={down(i)} onPointerMove={drag(i)} onPointerUp={up} onPointerCancel={stop} onKeyDown={key(i)}
      >{said}</span>
    );
  };
  /** The words with each number drawn by `draw`; `whole` keeps the notes the file has beside them. */
  const pieces = (draw: (i: number) => ReactNode, whole: boolean) => {
    const out: ReactNode[] = [];
    let at = 0;
    sheet.marks.forEach((m, i) => {
      out.push(text.slice(at, m.from), draw(i));
      at = whole ? m.to : m.end;
    });
    return [...out, text.slice(at)];
  };
  const answer = now.find((n) => n.m.sum !== undefined)!;

  return (
    <div className="x-sums-try">
      <div className="x-sums-try-words">{pieces(number, false)}</div>
      {ask === null ? (
        <p className="x-sums-try-hint">Pull a number sideways. Then pull on the answer.</p>
      ) : (
        <div className="x-sums-try-ways" role="group" aria-label="Work backwards">
          <span>Make it {sayNumber(ask, answer.m.dress)} by changing</span>
          {ways.map((w) => 'value' in w.to
            ? <Btn key={w.i} onClick={() => 'value' in w.to && keep({ i: w.i, value: w.to.value }, w.to.text)}>{`${sheet.marks[w.i].name} to ${w.to.text}`}</Btn>
            : null)}
          <Btn kind="quiet" onClick={stop}>Leave it</Btn>
        </div>
      )}
      <div className="x-sums-try-file">
        <Btn kind="quiet" aria-expanded={file} onClick={() => setFile(!file)}>{file ? 'Hide the file' : 'See it in the file'}</Btn>
        {text !== START && <Btn kind="quiet" onClick={() => (stop(), setWrote(new Set()), setText(START))}>Put it back</Btn>}
        {file && <code>{pieces((i) => <b key={i} data-new={wrote.has(i) ? '' : undefined}>{sheet.marks[i].written}</b>, true)}</code>}
      </div>
    </div>
  );
}
