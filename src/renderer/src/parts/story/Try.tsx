// Rewind and a line's story on six made-up lines, for the page that shows what is new. Nothing here is a note.

import { useMemo, useState } from 'react';
import { addDays, dateOf, isoOf } from '../../../../shared/hub';
import { storySaid } from '../../../../shared/line-said';
import { linesOf, storiesOf, type Copy } from '../../../../shared/line-story';
import { endOf, wordsAdded } from '../../../../shared/rewind';
import { plural } from '../../../../shared/words';
import { Scale, type ScaleDay } from './Scale';

/** How many days before today, when, who, and what it said. */
const MADE_UP: readonly [number, number, 'you' | 'assistant', readonly string[]][] = [
  [8, 9, 'you', ['Night market stall', 'Rent is $120 a night', 'Two kinds of dumpling: pork, and leek']],
  [7, 16, 'you', ['Night market stall', 'Rent is $120 a night', 'Two kinds of dumpling: pork, and leek', 'Borrow the big steamer from Aroha']],
  [5, 11, 'assistant', ['Night market stall', 'Rent is $120 a night', 'Three kinds of dumpling: pork, leek, and prawn', 'Borrow the big steamer from Aroha']],
  [3, 14, 'you', ['Night market stall', 'Rent is $145 a night, power included', 'Three kinds of dumpling: pork, leek, and prawn', 'Borrow the big steamer from Aroha', 'Paper bowls, 300 to start']],
  [1, 18, 'you', ['Night market stall, every second Friday', 'Rent is $145 a night, power included', 'Three kinds of dumpling: pork, leek, and prawn', 'Borrow the big steamer from Aroha', 'Paper bowls, 300 to start']],
  [0, 0, 'you', ['Night market stall, every second Friday', 'Rent is $145 a night, power included', 'Three kinds of dumpling: pork, leek, and prawn', 'Borrow the big steamer from Aroha', 'Paper bowls, 450 to start', 'Open at 5, sold out by 8 last time']],
];

function copiesTo(today: string): Copy[] {
  return MADE_UP.map(([ago, hour, by, lines]) => ({ at: dateOf(addDays(today, -ago)).setHours(hour, 5), by, text: lines.join('\n'), begins: ago === 8 }));
}

export function StoryTry() {
  const [today] = useState(() => isoOf(new Date()));
  const [iso, setIso] = useState(today);
  const [line, setLine] = useState(1);
  const copies = useMemo(() => copiesTo(today), [today]);
  const days = useMemo(() => new Map(copies.map((c, i): [string, ScaleDay] => {
    const n = wordsAdded(copies[i - 1]?.text ?? '', c.text);
    return [isoOf(new Date(c.at)), { n, says: `${plural(n, 'word')} written` }];
  })), [copies]);
  const then = useMemo(() => {
    const upTo = copies.filter((c) => c.at <= endOf(iso));
    return { lines: linesOf(upTo.at(-1)!.text), of: storiesOf(upTo).of };
  }, [copies, iso]);
  const now = linesOf(copies.at(-1)!.text);
  const at = Math.min(line, then.lines.length - 1);
  const story = then.of[at];
  return (
    <div className="x-story-try">
      <div className="x-story-try-page">
        <ol>
          {now.map((_, i) => (
            <li key={i}>
              {i < then.lines.length && (
                <button type="button" aria-pressed={i === at} data-other={then.lines[i] !== now[i] || undefined} onClick={() => setLine(i)}>
                  <span key={then.lines[i]}>{then.lines[i]}</span>
                </button>
              )}
            </li>
          ))}
        </ol>
        <div className="x-story-try-said" aria-live="polite">
          <b>{then.lines[at]}</b>
          {story && storySaid(story, then.lines[at], { now: Date.now() }).map((s) => <p key={s}>{s}</p>)}
        </div>
      </div>
      <Scale from={addDays(today, -8)} today={today} days={days} value={iso} onChange={setIso} name="Go back through nine days" />
    </div>
  );
}
