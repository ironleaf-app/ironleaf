// How every machine and service has been, day by day over four weeks, and each thing that was seen.

import { addToDay } from '../../../../../../shared/personal-records';
import { checkedWords } from '../../../../../../shared/pack-dates';
import { daysChecked } from '../../../../../../shared/pack-sums';
import type { HealthNote } from '../../../../../../shared/systems';
import { dueWords } from '../../../../../../shared/finance';
import { plural } from '../../../../../../shared/words';
import { useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { dayShort, Squares } from '../../../kit/figures';
import { Part } from '../../../kit/parts';
import type { Kind } from '../narrow';
import { Ledger, seen, State } from '../pw/parts';
import { call, openAt, type SystemsView } from './act';
import { machineSaid, serviceTone } from './tables';

const DAYS = 28;
export function Watched({ m }: { m: SystemsView }) {
  const of = [...m.machines.map((x) => ({ kind: 'machine' as const, x, said: machineSaid(m, x) })), ...m.services.map((x) => ({ kind: 'service' as const, x, said: { tone: serviceTone(x.status), words: x.status } }))]
    .filter((w) => w.x.health.length)
    .map((w) => ({ ...w, days: daysChecked(w.x.health, m.today, DAYS) }));
  if (!of.length) return null;
  const wrong = (w: (typeof of)[number]) => w.days.filter((d) => d.is === 'bad').length;
  return (
    <Part name="The last four weeks" count={of.length}>
      <Ledger
        name="The last four weeks"
        first="Watched"
        of={of}
        id={(w) => w.x.path}
        title={(w) => w.x.name}
        say={(w) => w.x.kind}
        near={(w) => w.x.path}
        open={(w) => openAt(w.kind, w.x.path)}
        cols={[
          { name: 'Each day', w: 'minmax(min(300px, 56%), max-content)', head: <span className="sy-days"><span>{dayShort(addToDay(m.today, { days: 1 - DAYS }))}</span><span>Today</span></span>, cell: (w) => <Squares row size={14} today={m.today} name={`${w.x.name}, the last four weeks`} of={w.days} /> },
          { name: 'How it is', from: 'm', w: 'minmax(110px, 1fr)', by: (w) => w.said.words, cell: (w) => <State tone={w.said.tone} words={w.said.words} /> },
          { name: 'Days down', n: true, from: 'l', under: (w) => wrong(w) > 0 && `${plural(wrong(w), 'day')} down`, by: wrong, cell: (w) => wrong(w) || '' },
          { name: 'Looked at', from: 'l', under: (w) => w.x.checked && `last seen ${seen(w.x.checked, m.today)}`, w: 'minmax(96px, max-content)', by: (w) => w.x.checked, cell: (w) => (w.x.checked ? checkedWords(w.x.checked, m.today) : '') },
        ]}
      />
    </Part>
  );
}

export const SEEN: readonly Kind<HealthNote>[] = [
  { id: 'bad', label: 'times down', one: 'time down', tone: 'late', is: (h) => /^down$/i.test(h.status) },
  { id: 'warn', label: 'times at risk', one: 'time at risk', tone: 'soon', is: (h) => daysChecked([h], h.date ?? '2000-01-01', 1)[0].is === 'warn' },
  { id: 'ok', label: 'times all was well', one: 'time all was well', is: (h) => /^up$/i.test(h.status) && daysChecked([h], h.date ?? '2000-01-01', 1)[0].is === 'yes' },
];
/** Every note a check or a person left, the newest first. */
export function SeenTable({ of, m }: { of: HealthNote[]; m: SystemsView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="What was seen"
      first="What was seen"
      of={of}
      cap={20}
      w="minmax(220px, 2.6fr)"
      id={(h) => `${h.record}${h.row}`}
      title={(h) => <span className="pw-said">{h.note || h.status}</span>}
      by={(h) => h.note}
      near={(h) => h.record}
      open={(h) => openAt(h.recordKind, h.record)}
      menu={(h) => [{ label: 'Take it out', icon: 'trash', danger: true, disabled: !canEdit, run: () => void workDid(call<string>('remove-health', h.record, h.row, h.date)) }]}
      cols={[
        { name: 'On', by: (h) => h.recordName, cell: (h) => h.recordName },
        { name: 'Then', from: 'm', w: 'minmax(90px, max-content)', by: (h) => h.status, cell: (h) => h.status && <State tone={serviceTone(h.status)} words={h.status} /> },
        { name: 'Day', w: 'minmax(92px, max-content)', by: (h) => h.date, cell: (h) => (h.date ? dueWords(h.date, m.today) : '') },
      ]}
    />
  );
}
