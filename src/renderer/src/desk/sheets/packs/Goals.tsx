// Goals and habits: what each goal still needs, this week's ticks, and a look back on the week. Plain notes in the
// vault's Goals and Habits folder.

import { partOn } from '../../../../../shared/life-modules';
import type { SheetProps } from '../../sheet';
import { partOfTab, useModules } from '../../../state/modules';
import { PackSheet } from '../../kit/pack';
import { None, Wait } from '../../kit/parts';
import { GoalPage } from './goals/Goal';
import { GoalsHome } from './goals/Home';
import { HabitsPage, ReviewPage } from './goals/Keep';
import { useGoals } from './goals/useGoals';

export function GoalsPack({ tab }: SheetProps) {
  const { data: m, error } = useGoals();
  const sw = useModules();
  // Parts from before this page answer to the names they had.
  const part = (partOfTab(tab) ?? 'overview').replace(/^classic:?/, '');
  if (!m) return <PackSheet tab={tab} parts={[]}>{error ? <None title="Goals can’t be read">{error}</None> : <Wait name="Reading your goals" />}</PackSheet>;
  if (part.startsWith('goal:')) return <GoalPage key={part} tab={tab} m={m} path={decodeURIComponent(part.slice(5))} />;
  if (part === 'habits' && partOn(sw, 'goals', part)) return <HabitsPage tab={tab} m={m} />;
  if (part === 'review' && partOn(sw, 'goals', part)) return <ReviewPage tab={tab} m={m} />;
  return <GoalsHome tab={tab} m={m} />;
}
