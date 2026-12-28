// Today's line for goals: a milestone that is late or due, the week's look back, then habits still to tick.

import { moduleOn, partOn } from '../../../../../../shared/life-modules';
import { openModule, useModules } from '../../../../state/modules';
import { cap, Line } from '../../today/Line';
import { leftToday, openGoal, useGoals } from '../goals/useGoals';
import { whenSaid } from '../self/days';
import { listed } from '../self/words';

export function GoalsLine() {
  const sw = useModules();
  const on = moduleOn(sw, 'goals');
  const { data: m } = useGoals(on);
  if (!m || !on) return null;
  const due = m.milestonesDue.filter((x) => x.days !== null && x.days <= 0);
  const left = partOn(sw, 'goals', 'habits') ? leftToday(m).filter((h) => h.source === 'note').map((h) => h.name) : [];
  const says = [
    ...due.map((x) => ({ say: `${x.title} ${x.days! < 0 ? `was due ${whenSaid(x.due!)}` : 'is due today'}.`, open: () => openGoal(x.goal) })),
    ...(m.reviewDue && partOn(sw, 'goals', 'review') ? [{ say: 'Look back on your week.', open: () => openModule('goals', 'review') }] : []),
    ...(left.length ? [{ say: `${listed(left)} ${left.length === 1 ? 'is' : 'are'} left to tick.`, open: () => openModule('goals', 'habits') }] : []),
  ];
  if (!says.length) return null;
  return <Line say={cap(says[0].say)} more={says.slice(1, 3).map((x) => cap(x.say)).join(' ') || undefined} open={says[0].open} />;
}
