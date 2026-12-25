// Every interview: how they went in numbers, the days they fell on along a line, and each with its facts in a row.

import type { Interview } from '../../../../../../shared/career';
import { useApp } from '../../../../state/store';
import { None, Part } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { type Kind, useNarrow } from '../narrow';
import { type CareerView, openJob, setTalk } from './jobs';
import { TalkTable } from './lists';

const been = (i: Interview) => i.days === null || i.days < 0;
const HOW: readonly Kind<Interview>[] = [
  { id: 'ahead', label: 'coming up', is: (i) => !been(i) && i.outcome !== 'Cancelled' },
  { id: 'unsaid', label: 'to say how they went', one: 'to say how it went', tone: 'soon', is: (i) => been(i) && ['', 'Booked'].includes(i.outcome) },
  { id: 'well', label: 'went well', is: (i) => i.outcome === 'Went well' },
  { id: 'done', label: 'done', is: (i) => i.outcome === 'Done' },
  { id: 'no', label: 'went no further', is: (i) => i.outcome === 'Not progressed' },
  { id: 'off', label: 'cancelled', is: (i) => i.outcome === 'Cancelled' },
];

export function Talks({ m }: { m: CareerView }) {
  const canEdit = useApp((s) => s.canEdit);
  const { numbers, of } = useNarrow(HOW, m.interviews, 'How the interviews went');
  if (!m.interviews.length) return <None title="No interviews yet">Add one on the application it is for: it comes to Today the day before.</None>;
  const days = of.filter((i) => i.date && i.outcome !== 'Cancelled').map((i) => ({ id: `${i.application}|${i.row}`, iso: i.date!, name: i.company || i.applicationName, is: been(i) ? ('done' as const) : ('next' as const), talk: i }));
  const at = (id: string) => days.find((d) => d.id === id)!.talk;
  const lists = [
    ['Coming up', of.filter((i) => !been(i)).sort((a, b) => a.date!.localeCompare(b.date!))],
    ['Past', of.filter(been).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))],
  ] as const;
  return (
    <>
      <div className="pk-top">{numbers}</div>
      <div>
        {days.length > 1 && <DayLine name="The days of the interviews" today={m.today} of={days} onOpen={(id) => openJob(at(id).application)} onMove={canEdit ? (id, to) => void setTalk(at(id), 'date')(to) : undefined} />}
        {lists.map(([name, talks]) => talks.length > 0 && <Part key={name} name={name} count={talks.length}><TalkTable name={name} m={m} of={talks} /></Part>)}
      </div>
    </>
  );
}
