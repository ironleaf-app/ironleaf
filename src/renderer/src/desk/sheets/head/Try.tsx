// What's new: a few lines from a made-up head, each saying where it would go as it is typed. The page itself sorts them.

import { useMemo, useState } from 'react';
import { soonDay } from '../../../../../shared/ahead';
import { sortHead, whereOf, whereWords, type HeadContext, type HeadHomes } from '../../../../../shared/head';
import { clockOf } from '../../kit/figures';
import { KINDS } from './kinds';

const LINES = ['Ring the plumber before Friday', 'Milk, eggs and paint rollers', 'Ask Priya which blue she meant', 'What if we moved the counter'];
/** A Monday. */
const NOW = new Date(2027, 1, 1, 9, 0);
const TODAY = '2027-02-01';
const KNOWN: HeadContext = {
  today: NOW,
  projects: [{ path: 'Projects/Front room.md', name: 'Paint the front room', people: [], tags: [], modified: 0 }],
  people: [{ name: 'Priya Shah', path: 'People/Priya Shah.md', names: ['Priya'] }],
  resolve: () => null,
};
const HOMES: HeadHomes = { day: 'Inbox.md', dayIs: 'inbox', ideas: 'Ideas.md', questions: 'Questions.md', shopping: 'Shopping.md' };

export function HeadTry() {
  const [lines, setLines] = useState(LINES);
  const { items } = useMemo(() => sortHead(lines.join('\n'), KNOWN), [lines]);
  return (
    <ol className="hd-lines hd-try">
      {lines.map((text, at) => {
        const i = items.find((x) => x.line === at);
        const when = i && [i.due && soonDay(i.due, TODAY), i.time && clockOf(Number(i.time.slice(0, 2)) * 60 + Number(i.time.slice(3)))].filter(Boolean).join(', ');
        return (
          <li key={at}>
            <textarea rows={1} value={text} aria-label={`Line ${at + 1}`} placeholder="Anything on your mind" spellCheck={false} onChange={(e) => setLines(lines.map((l, n) => (n === at ? e.target.value.replace(/\n/g, ' ') : l)))} />
            <div className="hd-goes">
              {i && <><span data-kind={i.kind} data-sure={i.sure || undefined}>{KINDS.find((k) => k.id === i.kind)!.one}{!i.sure && '?'}</span><span>{whereWords(whereOf(i, HOMES))}</span>{when && <span data-day>{when}</span>}</>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
