// Who is keeping you waiting, on Today: a face, how many things, how late the oldest is, and a nudge to draft.

import { useMemo } from 'react';
import { addDays, dueDayWords } from '../../../../../shared/hub';
import type { TodayData } from '../../../../../shared/today';
import { chaseWords, groupWaiting } from '../../../components/plan/plan';
import * as A from '../../../state/actions';
import { draftInChat } from '../../../state/chat';
import { openPersonByName } from '../../../state/openRef';
import { Who } from '../../kit/figures';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import { many } from './say';

export type Waits = ReturnType<typeof groupWaiting>[number];

/** "Sam Okafor, waiting on [[Tom Bradley]]" is Sam's, and what holds it up goes with the words. */
export function useWaits(data: TodayData | null): Waits[] {
  return useMemo(() => groupWaiting((data?.waiting ?? []).map((w) => {
    const plain = w.who.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1');
    const [who, ...rest] = plain.split(/,\s*(?=waiting on )/i);
    return { ...w, who, what: rest.length ? `${w.what}, ${rest.join(', ').replace(/^W/, 'w')}` : w.what };
  })), [data]);
}

const dayOf = (offset: number, today: string) => dueDayWords(addDays(today, offset), today);
const lateBy = (offset: number | null) => (offset !== null && offset < 0 ? `${-offset} ${offset === -1 ? 'day' : 'days'} late` : '');
const nudge = (g: Waits) => <Btn kind="quiet" onClick={() => draftInChat(chaseWords(g))}>Draft a nudge</Btn>;

export function Waiting({ of, today }: { of: readonly Waits[]; today: string }) {
  if (!of.length) return null;
  return (
    <Part name="Waiting on others" count={of.length > 4 ? `${of.length} people` : undefined}>
      <Rows name="Waiting on others" className="t-waits">
        {of.slice(0, 5).map((g) => (
          <Row
            key={g.who}
            lead={<Who name={g.who} />}
            name={g.who}
            say={`${g.items[0].what}${g.items.length > 1 ? `, and ${many(g.items.length - 1)} more` : ''}`}
            aside={lateBy(g.oldest) || (g.oldest !== null ? `Due ${dayOf(g.oldest, today).replace(/^To/, 'to')}` : undefined)}
            late={!!lateBy(g.oldest)}
            onOpen={(e) => A.openPath(g.items[0].project, { where: A.whereOf(e) })}
            menu={() => [
              { label: 'Draft a nudge', icon: 'chat', run: () => draftInChat(chaseWords(g)) },
              { label: `Everything about ${g.who}`, icon: 'person', run: () => void openPersonByName(g.who) },
            ]}
          />
        ))}
      </Rows>
    </Part>
  );
}

/** All of it, person by person, each thing on its own line. */
export function AllWaiting({ of, today }: { of: readonly Waits[]; today: string }) {
  const due = (offset: number | null) => (offset === null ? '' : offset < 0 ? lateBy(offset) : dayOf(offset, today));
  return (
    <>
      {of.map((g) => (
        <Part key={g.who} name={<span className="t-person"><Who name={g.who} />{g.who}</span>} count={g.items.length} acts={nudge(g)}>
          <Rows name={`Waiting on ${g.who}`}>
            {g.items.map((x) => <Row key={x.id} name={x.what} facts={<span>{x.projectName}</span>} aside={due(x.offset) || undefined} late={!!lateBy(x.offset)} onOpen={(e) => A.openProjectAt(x.project, `next:${x.index}`, A.whereOf(e))} />)}
          </Rows>
        </Part>
      ))}
    </>
  );
}
