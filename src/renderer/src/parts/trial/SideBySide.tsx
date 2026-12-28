// Several tries of one project against each other: what each would do, a line each, the real plan first. Press one to
// see it on the plan.

import { useMemo } from 'react';
import { effects, type Job } from '../../../../shared/trial-effects';
import { findings, tryName, type Finding } from '../../../../shared/trial-say';
import { fit, pencilled, type Trial, type TrialPlan } from '../../../../shared/trial';
import type { MenuItem } from '../../components/Menu';
import { Cell, Ledger, Row, type Col } from '../../desk/kit/parts';
import { Figure } from './Does';

const COLS: Col[] = [
  { id: 'name', label: 'Try', w: 'minmax(0, 1fr)' },
  { id: 'finish', label: 'Finish', w: '142px' },
  { id: 'money', label: 'Money left', w: '132px' },
  { id: 'full', label: 'Days too full', w: '104px', from: 'm' },
  { id: 'late', label: 'Late tasks', w: '92px', from: 'm' },
  { id: 'missed', label: 'Dates missed', w: '104px', from: 'l' },
];

export function SideBySide({ ink, tries, elsewhere, at, onPick, menu }: { ink: TrialPlan; tries: readonly Trial[]; elsewhere: readonly Job[]; at: string | null; onPick(id: string | null): void; menu(t: Trial): MenuItem[] }) {
  const cols = ink.money ? COLS : COLS.filter((c) => c.id !== 'money');
  const line = (key: string, name: string, of: readonly Finding[], pick: string | null, items?: () => MenuItem[]) => (
    <Row
      key={key}
      name={name}
      on={at === pick}
      onOpen={() => onPick(pick)}
      menu={items}
      cells={cols.slice(1).map((c) => {
        const f = of.find((x) => x.id === c.id);
        return <Cell key={c.id} from={c.from}><span className="x-trial-cell" data-tone={f?.tone}><Figure f={{ now: f?.now ?? '0' }} />{f?.was !== undefined && <small>{f.tone === 'worse' ? 'worse' : 'better'}</small>}</span></Cell>;
      })}
    />
  );
  // Worked out again only when a try is changed, not on every day a bar is dragged over.
  const does = useMemo(() => {
    const of = (pencil: TrialPlan) => findings(effects(ink, pencil, elsewhere), pencil);
    return { real: of(ink), tries: tries.map((t) => of(pencilled(ink, fit(ink, t.changes).changes))) };
  }, [ink, tries, elsewhere]);
  return (
    <div className="x-trial-tries">
      <Ledger name="The tries side by side" cols={cols} short>
        {line('ink', 'As it stands', does.real, null)}
        {tries.map((t, i) => line(t.id, tryName(t), does.tries[i], t.id, () => menu(t)))}
      </Ledger>
    </div>
  );
}
