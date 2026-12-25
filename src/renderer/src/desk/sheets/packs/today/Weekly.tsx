// Today's line for the weekly update.

import { openModule, useModuleOn } from '../../../../state/modules';
import { plural } from '../../../../../../shared/words';
import { useWork } from '../../../../state/workModules';
import { Line } from '../../today/Line';

export function WeeklyLine() {
  const on = useModuleOn('weekly');
  const { data } = useWork<{ due: { state: string; overdue?: boolean; dueToday?: boolean }; current: { sections: { progress: string; status: string }[] } | null }>('weekly', 'model', [], on);
  if (!on || !data || data.due.state === 'sent' || (!data.due.overdue && !data.due.dueToday)) return null;
  const u = data.current;
  return <Line say={data.due.overdue ? 'Your weekly update is late.' : 'Your weekly update is due today.'} more={u ? `${u.sections.filter((s) => s.progress.length || s.status.trim()).length} of ${plural(u.sections.length, 'part')} written.` : 'Not started.'} open={() => openModule('weekly')} />;
}
