// Today's line for House: a job that is late or due this week, or a warranty about to end.

import { whenWords } from '../../../../../../shared/personal-records';
import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { useWork } from '../../../../state/workModules';
import { Btn } from '../../../kit/parts';
import { Line } from '../../today/Line';
import { doneToday, openAppliance, openJob, type HouseView } from '../house/house';
import { dueIn, listed } from '../ph';

export function HouseLine() {
  const canEdit = useApp((s) => s.canEdit);
  const jobsOn = usePartOn('house', 'maintenance');
  const warrantiesOn = usePartOn('house', 'warranties');
  const { data: m } = useWork<HouseView>('house', 'model', [], jobsOn || warrantiesOn);
  if (!m) return null;
  const [j, ...then] = jobsOn ? m.due.filter((x) => (x.days ?? 99) <= 7) : [];
  if (j)
    return (
      <Line
        say={j.name}
        more={then.length > 0 ? `Then ${listed(then.map((x) => x.name))}.` : `It comes round at home ${j.every.toLowerCase()}.`}
        late={j.days! < 0 ? dueIn(j.days!) : undefined}
        open={() => openJob(j.path)}
        acts={canEdit && <Btn kind="quiet" onClick={() => doneToday(j)}>Done</Btn>}
      />
    );
  const a = warrantiesOn && m.warranties.find((x) => (x.warrantyDays ?? -1) >= 0 && x.warrantyDays! <= 30);
  return a ? <Line say={`${a.name}: the warranty ends ${whenWords(a.warrantyDays!)}.`} more={a.supplier && `Bought from ${a.supplier}.`} open={() => openAppliance(a.path)} /> : null;
}
