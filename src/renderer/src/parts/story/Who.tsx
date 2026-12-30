// Who wrote what: one true sentence over the page, and a band down its left with a mark for each line. Pressing a mark
// tells that line's story.

import { useEffect, useMemo } from 'react';
import { countHands, countSaid, handOf, handsOf, handSaid, onDay, type Hand } from '../../../../shared/line-said';
import { detailsOf, originOf, originSaid, pastedBy } from '../../../../shared/line-source';
import { linesOf } from '../../../../shared/line-story';
import { Tool } from '../../desk/kit/parts';
import { displayName } from '../../state/actions';
import { editorFor, useEditorsVersion } from '../../state/layout';
import type { NotePlace } from '../types';
import { dress, mark, type Mark } from './band';
import { bandRoom } from './editor';
import { openLine, show } from './state';
import { useTold, type Told } from './told';

const DAY = 86_400_000;
const NAMES: Record<Hand, string> = { you: 'You', ai: 'An AI', pasted: 'Pasted in', other: 'From somewhere else', unknown: 'Not known' };

function marksOf(told: Told, now: number): { marks: (Mark | null)[]; said: string; hands: Hand[] } {
  const origin = originOf(detailsOf(told.text));
  // Nothing to mark: a line for each that says it isn't known says nothing.
  if (told.oldest === null) return { marks: [], said: origin ? `This came ${originSaid(origin)}. No copies of it have been kept yet, so what has been added since isn’t known.` : 'No copies of this note have been kept yet, so who wrote what isn’t known.', hands: [] };
  const stories = { oldest: told.oldest, copies: told.copies, last: { at: now }, lines: linesOf(told.text), of: told.of, gone: new Map() };
  const hands = handsOf(stories, pastedBy(told.pasted), origin);
  return {
    marks: hands.map((h) => {
      if (!h) return null;
      const old = now - h.last;
      const also = h.changed && handOf(h.changed);
      return { hand: h.hand, ...(also && also !== h.hand && { also }), age: old < 7 * DAY ? 1 : old < 30 * DAY ? 2 : 3, says: handSaid(h, now, displayName) };
    }),
    said: countSaid(countHands(stories, hands), onDay(told.oldest, now)),
    hands: (Object.keys(NAMES) as Hand[]).filter((h) => hands.some((x) => x?.hand === h)),
  };
}

/** The band stands beside lines one under another, which a free page hasn't got. */
export default function Who(at: NotePlace) {
  return at.free ? null : <Band {...at} />;
}

function Band(at: NotePlace) {
  const told = useTold(at, () => show(at.path, false));
  const editors = useEditorsVersion();
  const shown = useMemo(() => told && marksOf(told, Date.now()), [told]);
  const writing = at.mode !== 'reading';

  useEffect(() => {
    const view = writing ? editorFor(at.tabId)?.view() : null;
    if (!view || !shown || !told || view.state.doc.lines !== told.of.length) return;
    mark(view, shown.marks);
    const press = (e: MouseEvent) => {
      const line = (e.target as HTMLElement).closest<HTMLElement>('.x-story-mark')?.dataset.line;
      if (line === undefined) return;
      e.preventDefault();
      openLine(at.tabId, Number(line));
    };
    view.scrollDOM.addEventListener('click', press);
    return () => view.scrollDOM.removeEventListener('click', press);
  }, [shown, told, editors, writing, at.tabId]);
  useEffect(
    () => () => {
      const view = editorFor(at.tabId)?.view();
      view?.dispatch({ effects: bandRoom.reconfigure([]) });
    },
    [at.tabId, writing],
  );

  useEffect(() => {
    const words = !writing && shown ? at.within.current?.querySelector<HTMLElement>('.reading-body') : null;
    if (!words?.parentElement) return;
    const box = document.createElement('div');
    box.className = 'x-story-band';
    words.parentElement.append(box);
    const lay = () => {
      const top = box.getBoundingClientRect().top;
      box.replaceChildren(
        ...[...words.querySelectorAll<HTMLElement>(':is(p, li, h1, h2, h3, h4, h5, h6, tr, .code-block)[data-line]')].flatMap((el) => {
          const r = el.getBoundingClientRect();
          if (!r.height || el.closest('.nv-embed')) return [];
          // A list's own words, not the lists inside it; and each line of a paragraph for itself.
          const foot = el.matches('li') ? el.querySelector(':scope > :is(ul, ol)')?.getBoundingClientRect().top : undefined;
          const ends = [...[...el.querySelectorAll(':scope > br')].map((br) => br.getBoundingClientRect().bottom), foot ?? r.bottom];
          return ends.flatMap((end, i) => {
            const line = Number(el.dataset.line) + i;
            const own = shown!.marks[line];
            const from = i ? ends[i - 1] : r.top;
            if (!own || end - from < 4) return [];
            const m = document.createElement('button');
            dress(m, own, line);
            m.setAttribute('aria-label', own.says);
            m.tabIndex = -1;
            m.style.cssText = `top:${from - top}px;height:${end - from}px`;
            m.onclick = () => openLine(at.tabId, line);
            return [m];
          });
        }),
      );
    };
    const watch = new ResizeObserver(lay);
    watch.observe(words);
    return () => {
      watch.disconnect();
      box.remove();
    };
  }, [shown, writing, at.text, at.tabId, at.within]);

  return (
    <div className="x-story-who" role="status">
      <p>{shown?.said ?? 'Reading the copies of this note'}</p>
      {shown && shown.hands.length > 0 && (
        <span className="x-story-key">
          {shown.hands.map((h) => <span key={h}><i className="x-story-mark" data-hand={h} data-age="1" />{NAMES[h]}</span>)}
          <span>Paler is older</span>
        </span>
      )}
      <Tool icon="close" name="Hide who wrote what" size={14} onClick={() => show(at.path, false)} />
    </div>
  );
}
