// The demonstration: three lines written on Thu 19 Nov, and the day you read them on. Slide it, and each word says which
// day it meant; the day goes by, and the line asks. All of it is worked out by what the notes themselves use.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { itHappened } from '../../../../shared/day-acts';
import { dateOfIso, daysFrom, plusDays, sayDay, saySpan } from '../../../../shared/day-count';
import { goneIn } from '../../../../shared/gone-by';
import { leaningWords, type NoteDays } from '../../../../shared/written-on';
import { Btn } from '../../desk/kit/parts';

const WRITTEN = '2026-11-19';
const LAST = 35;
const NOTE = 'The signwriter comes tomorrow.\nThe price holds until the end of the month.\nPriya sends the proofs in three weeks.';
const DAYS: NoteDays = { all: { from: WRITTEN, to: WRITTEN, how: 'daily' } };
const NOTHING_NEW = { path: 'Notes/Shop.md', title: 'Shop', props: {}, changed: WRITTEN, links: 0, days: DAYS };
/** How far it slides by itself, once, to show that it does. */
const SHOWN = 6;

export function DaysTry() {
  const [text, setText] = useState(NOTE);
  const [at, setAt] = useState(0);
  const touched = useRef(false);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setAt(SHOWN);
    let n = 0;
    const step = setInterval(() => {
      if (touched.current || ++n > SHOWN) return clearInterval(step);
      setAt(n);
    }, 260);
    return () => clearInterval(step);
  }, []);

  const day = plusDays(WRITTEN, at);
  const words = useMemo(() => leaningWords(text, DAYS, day), [text, day]);
  const gone = useMemo(() => goneIn({ ...NOTHING_NEW, text }, day), [text, day]);
  // The days the words point at, on the rail before anything is said.
  const aims = useMemo(() => leaningWords(NOTE, DAYS, plusDays(WRITTEN, 1)).map((w) => daysFrom(WRITTEN, w.means.to)), []);
  const slide = (to: number) => {
    touched.current = true;
    setAt(to);
    if (to < at) setText(NOTE);
  };

  return (
    <div className="x-days-try">
      <p className="x-days-try-when">Written {sayDay(WRITTEN, WRITTEN)}</p>
      <ol>
        {text.split('\n').map((line, i) => {
          const w = words.find((x) => x.line === i);
          const g = gone.find((x) => x.line === i);
          return (
            <li key={i} data-gone={g ? '' : undefined}>
              <span className="x-days-try-line">
                {w ? <>{line.slice(0, w.day)}<span className="x-days-try-word">{line.slice(w.day, w.to)}<small>{w.means.about ? 'about ' : ''}{saySpan(w.means, day)}</small></span>{line.slice(w.to)}</> : line}
              </span>
              <span className="x-days-try-ask" inert={!g}>
                <i>Still true?</i>
                <Btn onClick={() => g && setText(itHappened(text, g, day) ?? text)}>{g?.kind === 'until' ? 'It’s over' : 'It happened'}</Btn>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="x-days-try-rail" style={{ '--at': at / LAST } as CSSProperties}>
        <output>Read on {sayDay(day, WRITTEN)}</output>
        <input type="range" min={0} max={LAST} value={at} aria-label="The day you read it" aria-valuetext={sayDay(day, WRITTEN)} onChange={(e) => slide(Number(e.target.value))} />
        <div aria-hidden="true">
          {Array.from({ length: LAST + 1 }, (_, n) => {
            const d = dateOfIso(plusDays(WRITTEN, n));
            const week = d.getDay() === 1;
            return <span key={n} data-week={week || undefined} data-aim={aims.includes(n) ? (n < at ? 'gone' : 'ahead') : undefined} style={{ '--n': n / LAST } as CSSProperties}>{week && <small>{d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</small>}</span>;
          })}
        </div>
      </div>
    </div>
  );
}
