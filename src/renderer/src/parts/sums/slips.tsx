// What can be asked of a working number, each on its slip: what it stands on, which number gives way to a wanted answer,
// and the box it is typed in.

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { readSum, Trouble, work } from '../../../../shared/expression';
import { readNumber, sayNumber } from '../../../../shared/number-look';
import { readNote, sameRef, type Mark, type Ref } from '../../../../shared/sums';
import { Btn } from '../../desk/kit/parts';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { book, onNumbers, renote, titleOf, tried, tryOut, withSetting, write, type Setting } from './book';
import { bind, writesAt } from './paint';
import { closeSlip, openSlip } from './slip';

export { closeSlip, slipOver } from './slip';

const useNumbers = () => {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onNumbers(again), []);
};
/** A working number on a slip: the same thing as on the page, pulled the same way. */
function Num({ of }: { of: Ref }) {
  const el = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (el.current) bind(el.current, of);
  }, [of.path, of.i]); // eslint-disable-line react-hooks/exhaustive-deps -- the same number, however it was handed over
  return <span ref={el} className="x-sums-n">{book().mark(of)?.written}</span>;
}
const nameOf = (m: Mark): string => m.name ?? (m.sum === undefined ? 'A number' : 'An answer');
/** Where a number is: nothing for one in the same note but its line. */
const whereOf = (r: Ref, from: string): string => `${r.path === from ? 'Line' : `${titleOf(r.path)}, line`} ${(book().mark(r)?.line ?? 0) + 1}`;

function Line({ of, from, onOpen }: { of: Ref; from: string; onOpen(r: Ref): void }) {
  const b = book();
  const m = b.mark(of)!;
  const deeper = b.under(of).length > 0;
  return (
    <li>
      <span className="x-sums-line-name">
        {deeper ? <button type="button" className="d-link" onClick={() => onOpen(of)}>{nameOf(m)}</button> : nameOf(m)}
        <button type="button" className="x-sums-where" title="Go to this line" onClick={() => (closeSlip(), A.openAtLine(of.path, m.line))}>{whereOf(of, from)}</button>
      </span>
      <Num of={of} />
    </li>
  );
}

function Ladder({ at, writes }: { at: Ref; writes: boolean }) {
  useNumbers();
  const [trail, setTrail] = useState([at]);
  const of = trail.at(-1)!;
  const b = book();
  const m = b.mark(of);
  if (!m) return <p className="x-sums-say">That number has gone.</p>;
  const a = b.answer(of);
  const under = b.under(of);
  const users = b.users(of);
  const plain = (m.above ?? []).filter((x) => !('mark' in x)).length;
  const old = !a.trouble && !tried().length && m.sum !== undefined && a.text !== m.written;
  const open = (r: Ref) => setTrail(trail.some((t) => sameRef(t, r)) ? trail.slice(0, trail.findIndex((t) => sameRef(t, r)) + 1) : [...trail, r]);
  return (
    <>
      <header>
        {trail.length > 1 && <button type="button" className="d-link" onClick={() => setTrail(trail.slice(0, -1))}>Back</button>}
        <b>{nameOf(m)}</b>
        <Num of={of} />
        {m.sum !== undefined && <code>= {m.sum}</code>}
      </header>
      {a.trouble && <p className="x-sums-say" data-wrong="">{a.trouble} The last answer is left as it was.</p>}
      {old && (
        <p className="x-sums-say">
          The note says {m.written}. Worked out now, it is {a.text}.
          {writes && <Btn kind="quiet" onClick={() => (closeSlip(true), void bringUp(of))}>Bring it up to date</Btn>}
        </p>
      )}
      {under.length > 0 && (
        <section>
          <h6>Stands on</h6>
          <ul>{under.map((r) => <Line key={`${r.path}:${r.i}`} of={r} from={at.path} onOpen={open} />)}</ul>
        </section>
      )}
      {plain > 0 && <p className="x-sums-say">{under.length ? 'And' : 'Stands on'} {plain} {plain === 1 ? 'amount' : 'amounts'} above it in the table.</p>}
      {users.length > 0 && (
        <section>
          <h6>Used by</h6>
          <ul>{users.map((r) => <Line key={`${r.path}:${r.i}`} of={r} from={at.path} onOpen={open} />)}</ul>
        </section>
      )}
      {!under.length && !plain && !users.length && !a.trouble && <p className="x-sums-say">{m.sum === undefined ? 'No sum uses it yet.' : 'It stands on no other number.'}</p>}
      {m.sum !== undefined && under.length > 0 && (
        <footer>{writes ? 'Pull any of them. Pull the answer to work backwards.' : 'Pull any of them to see what happens. Nothing is written.'}</footer>
      )}
    </>
  );
}
/** An answer whose numbers were changed somewhere else, and all that stands on it. */
const bringUp = (of: Ref) => {
  const a = book().answer(of);
  return write([{ ref: of, value: a.value, text: a.text }], of.path);
};

export function openLadder(at: HTMLElement, of: Ref): void {
  const writes = writesAt(at);
  openSlip({ at, name: 'What it stands on', writes }, <Ladder at={of} writes={writes} />);
}

// ── Working backwards ──

function MakeIt({ of, first, writes, before }: { of: Ref; first: number; writes: boolean; before: readonly Setting[] }) {
  const m = book().mark(of)!;
  const [text, setText] = useState(() => sayNumber(first, m.dress));
  const want = readNumber(text) ?? readNumber(`${m.dress.money}${text}${m.dress.tail}`);
  const [ways, setWays] = useState<{ ref: Ref; to: ReturnType<ReturnType<typeof book>['give']> }[]>([]);
  const goal = want?.a.v;
  useEffect(() => {
    if (goal === undefined) return setWays([]);
    // Worked out from what the note says, not from what is being tried.
    tryOut([]);
    const b = book();
    setWays(b.roots(of).map((ref) => ({ ref, to: b.give(of, goal, ref) })));
    tryOut([{ ref: of, value: goal }]);
  }, [goal]); // eslint-disable-line react-hooks/exhaustive-deps -- the number is the same one while the slip is open
  const taken = useRef(false);
  useEffect(() => () => {
    if (!taken.current) tryOut(before);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- put back once, when it closes
  const show = (w: (typeof ways)[number] | null) => {
    if (taken.current || goal === undefined) return;
    tryOut(w && 'value' in w.to ? [{ ref: w.ref, value: w.to.value }] : [{ ref: of, value: goal }]);
  };
  const take = (w: (typeof ways)[number]) => {
    if (!('value' in w.to)) return;
    taken.current = true;
    closeSlip(true);
    const set = { ref: w.ref, value: w.to.value, text: w.to.text };
    if (writes) void write([set], of.path);
    else tryOut([...before.filter((s) => !sameRef(s.ref, w.ref)), set]);
  };
  return (
    <>
      <header>
        <label>Make {m.name ? `${m.name} ` : 'it '}<input className="d-box" data-first="" value={text} size={Math.max(6, text.length)} aria-label="What it should come to" onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} /></label>
        <span>by changing…</span>
      </header>
      {!want && <p className="x-sums-say" data-wrong="">That isn’t a number.</p>}
      {want && !ways.length && <p className="x-sums-say">It stands on no number that can give way.</p>}
      <ul onMouseLeave={() => show(null)}>
        {ways.map((w) => {
          const by = book().mark(w.ref);
          if (!by) return null;
          const can = 'value' in w.to;
          return (
            <li key={`${w.ref.path}:${w.ref.i}`}>
              <button type="button" className="x-sums-way" aria-disabled={!can} onMouseEnter={() => show(w)} onFocus={() => show(w)} onClick={() => take(w)}>
                <span className="x-sums-line-name">{nameOf(by)}<small>{can ? whereOf(w.ref, of.path) : (w.to as { no: string }).no}</small></span>
                {can && <span className="x-sums-turn"><s>{by.written}</s> {(w.to as { text: string }).text}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
/** `before`: what was being tried when the pull began, put back if none of the ways is taken. */
export function openMakeIt(at: HTMLElement, of: Ref, want: number, before = tried()): void {
  const writes = writesAt(at);
  // On a slip already (the ladder's own answer pulled): this one takes its place, at the number on the page.
  const from = at.closest('.x-sums-slip') ? at.getBoundingClientRect() : at;
  openSlip({ at: from, name: 'Work backwards', writes, keys: true }, <MakeIt of={of} first={want} writes={writes} before={before} />);
}

// ── Typed ──

function TypeBox({ at, of, start, writes }: { at: HTMLElement; of: Ref; start?: string; writes: boolean }) {
  const m = book().mark(of)!;
  const shown = at.textContent ?? m.written;
  const [text, setText] = useState(start ?? shown);
  const [wrong, setWrong] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const el = input.current!;
    const css = getComputedStyle(at);
    const { fontFamily, fontSize, fontWeight, fontStyle, lineHeight, letterSpacing } = css; // `font` itself is empty with figures all of one width
    Object.assign(el.style, { fontFamily, fontSize, fontWeight, fontStyle, lineHeight, letterSpacing, minWidth: `calc(${at.getBoundingClientRect().width}px + 2 * var(--s-1))` });
    if (start === undefined) el.select();
  }, [at, start]);
  const done = (): void => {
    const said = text.trim();
    if (!said || said === shown) return closeSlip(true);
    try {
      if (said.startsWith('=')) {
        const read = readNote(said);
        if (!writes || !read?.sum) throw new Trouble('A sum can’t be put here.');
        readSum(read.sum);
        closeSlip(true);
        return void renote(of, { name: m.name, sum: read.sum });
      }
      const set = typed(said, m);
      if (m.sum === undefined && ((m.min !== undefined && set.value < m.min) || (m.max !== undefined && set.value > m.max))) throw new Trouble(`It goes from ${sayNumber(m.min!, m.dress)} to ${sayNumber(m.max!, m.dress)}.`);
      closeSlip(true);
      if (m.sum !== undefined) openMakeIt(at, of, set.value);
      else if (writes) void write([{ ref: of, ...set }], of.path);
      else tryOut(withSetting({ ref: of, ...set }));
    } catch (e) {
      setWrong(e instanceof Trouble ? e.message : 'That isn’t a number.');
    }
  };
  return (
    <>
      <input ref={input} className="x-sums-type" data-first="" value={text} aria-label={m.name ?? 'Number'} aria-invalid={!!wrong} spellCheck={false} onChange={(e) => (setText(e.target.value), setWrong(''))} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.preventDefault(), done())} onBlur={() => !wrong && input.current?.isConnected && done()} />
      {wrong && <p className="x-sums-say" data-wrong="" role="alert">{wrong}</p>}
    </>
  );
}
/** What was typed, as this number is written: "20000" over $18,500 is $20,000, and "18500 + 4200" is worked out. */
export function typed(said: string, m: Mark): { value: number; text?: string } {
  const n = readNumber(said);
  if (n && (n.a.money || n.dress.tail || (!m.dress.money && !m.dress.tail))) return { value: n.a.v, text: said };
  const bare = n && readNumber(`${m.dress.money}${said.replace(/^-/, '')}${m.dress.tail}`);
  if (n && bare) {
    const value = said.startsWith('-') ? -bare.a.v : bare.a.v;
    return { value, text: sayNumber(value, m.dress, n.dress.places, n.dress.places) };
  }
  const a = work(readSum(said), {
    name: (name) => {
      throw new Trouble(`Start it with = to use “${name}”.`);
    },
  });
  return { value: a.v };
}
export function openType(at: HTMLElement, of: Ref, start?: string): void {
  openSlip({ at, name: 'Type the number', writes: writesAt(at), keys: true, over: true }, <TypeBox at={at} of={of} start={start} writes={writesAt(at)} />);
}

// ── The menu ──

export function numberMenu(at: HTMLElement, of: Ref): MenuItem[] {
  const m = book().mark(of)!;
  const writes = writesAt(at);
  const isSum = m.sum !== undefined;
  const form = () => void import('./make').then((f) => f.openForm(at, of));
  return [
    { heading: m.name ? `${m.name}${isSum ? ` = ${m.sum}` : ''}` : isSum ? `= ${m.sum}` : 'A working number' },
    { label: isSum ? 'Make it come to…' : 'Type a new number', icon: 'pencil', hotkey: 'Enter', run: () => (isSum ? openMakeIt(at, of, book().answer(of).value) : openType(at, of)) },
    { label: isSum ? 'What it stands on' : 'What uses it', icon: 'sum', hotkey: 'Space', run: () => openLadder(at, of) },
    ...(writes
      ? [
          { separator: true } as const,
          { label: isSum ? 'Change its name or sum' : 'Change its name, least and most', icon: 'edit' as const, run: form },
          { label: 'Make it an ordinary number', icon: 'close' as const, run: () => void renote(of, null) },
        ]
      : []),
    { separator: true },
    { label: 'Copy the number', icon: 'copy', run: () => void navigator.clipboard.writeText(m.written) },
  ];
}
