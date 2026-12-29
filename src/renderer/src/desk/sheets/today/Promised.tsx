// What you said you would do: words given in your own letters and minutes, before anybody has to ask for them. Each says
// where it was said, and one press puts it on your list.

import { useState } from 'react';
import { dateOf, daysApart, dueDayWords, midDay, plainDay } from '../../../../../shared/hub';
import { owedLetter, type Letter as Words } from '../../../../../shared/letters';
import type { Promised as One } from '../../../../../shared/promised';
import * as A from '../../../state/actions';
import { openPersonByName } from '../../../state/openRef';
import { showError, toast, useApp } from '../../../state/store';
import type { MenuItem } from '../../../components/Menu';
import { Btn, Part, Row, Rows, Tick } from '../../kit/parts';
import { useReading } from '../../kit/reading';
import type { AheadView } from '../../work/ahead';
import { Letter } from '../../work/Letter';
import { addFor } from './add';

let last: One[] | null = null;
/** They are asked for once for however many pages show them, and again when the notes change. */
export function usePromises(): One[] | null {
  const revision = useApp((s) => s.revision);
  return useReading('promises', [revision], async () => (last = await window.nv.said.promises())) ?? last;
}
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** A day as it is written to somebody: "on Sunday" for the last six, "on Thu 3 Dec" before that. */
const on = (iso: string, today: string) => { const ago = daysApart(iso, today); return ago > 1 && ago < 7 ? `on ${NAMES[dateOf(iso).getDay()]}` : midDay(plainDay(iso, today)).replace(/^(?=\p{Lu})/u, 'on '); };
export const byWords = (p: One, today: string): { say: string; late: boolean } => {
  if (!p.by) return { say: `Said ${midDay(plainDay(p.day, today))}`, late: false };
  const late = daysApart(p.by, today);
  return late > 0 ? { say: late === 1 ? '1 day late' : `${late} days late`, late: true } : { say: `By ${midDay(dueDayWords(p.by, today))}`, late: false };
};

/** What can be done with one, wherever it stands. */
export function usePromiseActs(today: string, a: AheadView | null) {
  const canEdit = useApp((s) => s.canEdit);
  const [writing, setWriting] = useState<Words | null>(null);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const put = (p: One, words: string) => {
    setGone((g) => new Set(g).add(p.key));
    const back = () => (setGone((g) => new Set([...g].filter((k) => k !== p.key))), void window.nv.said.gone(p.key, true).catch(showError));
    void window.nv.said.gone(p.key).then(() => toast(words, { label: 'Undo', run: back }), (e) => (back(), showError(e)));
  };
  // On the list it is a task like any other, so it is no longer said here. One after another: they go on the same note.
  const list = async (...of: One[]) => {
    for (const p of of) if (await addFor(p.words, p.by && p.by > today ? p.by : today, today)) setGone((g) => new Set(g).add(p.key));
  };
  // The first day after today with an hour to spare in it.
  const will = a?.laid.days.slice(1).find((d) => d.min > 0)?.iso ?? null;
  const write = (p: One) => setWriting(owedLetter({ who: p.to!, words: p.words, said: on(p.day, today), by: p.by ? `by ${midDay(plainDay(p.by, today))}`.replace(/^by (today|yesterday)$/, '$1') : null, will: will && on(will, today) }));
  const menu = (p: One): MenuItem[] => [
    { label: 'Put it on my list', icon: 'task', disabled: !canEdit, run: () => void list(p) },
    { label: 'It is done', icon: 'check', run: () => put(p, 'Done, and off the list.') },
    ...(p.to ? [{ label: `Write to ${p.to}`, icon: 'send' as const, run: () => write(p) }, { label: `Everything about ${p.to}`, icon: 'person' as const, run: () => void openPersonByName(p.to!) }] : []),
    { separator: true },
    { label: 'Open where it was said', icon: 'forward', run: () => A.openAtLine(p.path, p.line) },
    { label: 'I didn’t promise this', icon: 'close', run: () => put(p, 'Put away. It won’t be said again.') },
  ];
  return { gone, put, list, menu, canEdit, slip: writing && <Letter key={writing.words} of={writing} onClose={() => setWriting(null)} /> };
}

const SHOWN = 4;
export function Promised({ of, today, a }: { of: readonly One[] | null; today: string; a: AheadView | null }) {
  const [all, setAll] = useState(false);
  const { gone, put, list, menu, canEdit, slip } = usePromiseActs(today, a);
  const left = (of ?? []).filter((p) => !gone.has(p.key));
  if (!left.length) return slip;
  const shown = left.slice(0, all ? undefined : SHOWN);
  return (
    <Part name="You said you would" count={left.length} acts={<Btn kind="quiet" disabled={!canEdit} title="The ones shown, each for its own day" onClick={() => void list(...shown)}>{shown.length === 1 ? 'Put it on my list' : 'Put them on my list'}</Btn>}>
      <Rows name="You said you would" className="t-said">
        {shown.map((p) => {
          const by = byWords(p, today);
          return (
            <Row
              key={p.key}
              name={p.words}
              tick={<Tick on={false} name={`Done: ${p.words}`} onChange={() => put(p, 'Done, and off the list.')} />}
              say={`“${p.said.replace(/^[“"]|[”"]$/g, '')}”`}
              facts={[...(p.to && !p.words.includes(p.to.split(' ')[0]) ? [<span key="to">To {p.to}</span>] : []), <span key="in">{p.title}{p.by ? `, ${midDay(plainDay(p.day, today))}` : ''}</span>]}
              aside={by.say}
              late={by.late}
              title="Open where it was said"
              onOpen={(e) => A.openAtLine(p.path, p.line, A.whereOf(e))}
              menu={() => menu(p)}
            />
          );
        })}
      </Rows>
      {left.length > SHOWN && !all && <Btn kind="quiet" onClick={() => setAll(true)}>All {left.length}</Btn>}
      {slip}
    </Part>
  );
}
