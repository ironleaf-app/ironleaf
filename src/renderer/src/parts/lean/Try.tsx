// Leaning back, to try on a few lines of minutes: the same scale, thinking and folding as a note's page, on words held here.

import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { keepOf, leanOf, readingTime, wordsKept } from '../../../../shared/lean';
import { drawnHtml, findPieces } from './draw';
import { Fold } from './fold';
import { Scale } from './scale';

const MINUTES = `### Harbour Street, weekly check-in

The builder came at nine, mostly about the floor. **We agreed to keep the old boards and sand them, which saves $3,400.** He has a dog called Biscuit, who ate half a scone.

Power is the hold-up: the inspector can’t come until Wednesday 16 December. Dana has rung twice.

- [x] Pick the paint
- [ ] Send the tiles back
- [ ] Book the plasterer for the 17th

### Opening day

Sam likes February. Mia would rather wait for the school term. **We’ll open on Saturday 6 February.** The band is a maybe.`;

const NONE: ReadonlySet<number> = new Set();

export function LeanTry() {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const fold = useRef<Fold | null>(null);
  const [level, setLevel] = useState(0);
  const [opened, setOpened] = useState(NONE);
  const note = useMemo(() => leanOf(MINUTES), []);
  const keep = useMemo(() => keepOf(note, { level, opened }), [note, level, opened]);
  const all = useMemo(() => wordsKept(note, keepOf(note, { level: 0 })), [note]);

  useLayoutEffect(() => {
    body.current!.innerHTML = drawnHtml(note, { from: '', interactive: false });
    const made = new Fold(box.current!, body.current!, note, findPieces(body.current!, note), null);
    fold.current = made;
    return () => made.stop();
  }, [note]);
  useLayoutEffect(() => void fold.current?.show(keep, { opened }), [keep, opened]);

  const to = (next: number) => {
    setOpened(NONE);
    setLevel(next);
  };
  const press = (e: MouseEvent<HTMLElement>) => {
    const mark = (e.target as HTMLElement).closest<HTMLElement>('.x-lean-mark');
    e.preventDefault();
    if (!mark) return level ? to(0) : undefined;
    const next = new Set(opened);
    const from = Number(mark.dataset.from);
    const shut = next.has(from);
    for (let i = from; i < Number(mark.dataset.to); i++) if (shut) next.delete(i);
    else next.add(i);
    setOpened(next);
  };
  return (
    <div className="x-lean-try">
      <Scale level={level} onLevel={to} />
      <div ref={box} className="x-lean-try-page" role="group" aria-label="Some minutes, to lean back from" onClick={press}>
        <div ref={body} className="markdown x-lean-body" />
      </div>
      <p className="x-lean-time" role="status"><b>{readingTime(wordsKept(note, keep))}</b> of {readingTime(all)} to read</p>
    </div>
  );
}
