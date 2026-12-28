// Today's line for a machine or a service that is down, a warning from a check, a runbook that has come round, or a
// password left in a note.

import { alertsOf } from '../../../../../../shared/systems';
import { joinNames } from '../../../../../../shared/words';
import { openModule, useModuleOn, usePartOn } from '../../../../state/modules';
import { useWork } from '../../../../state/workModules';
import { Line } from '../../today/Line';
import { openAt, type SystemsView } from '../systems/act';

export function SystemsLine() {
  const on = useModuleOn('systems');
  const [monitoring, runbooks] = [usePartOn('systems', 'monitoring'), usePartOn('systems', 'runbooks')];
  const { data: m } = useWork<SystemsView>('systems', 'model', [], on && (monitoring || runbooks));
  if (!on || !m) return null;
  const alerts = monitoring ? alertsOf(m).filter((a) => !a.key.startsWith('down:')) : [];
  const updates = alerts.filter((a) => a.key.startsWith('updates:'));
  const isDown = (t: { status: string }) => /^down$/i.test(t.status);
  const down = monitoring ? m.trouble.filter((t) => isDown(t) || /^degraded$/i.test(t.status)).toSorted((x, y) => Number(isDown(y)) - Number(isDown(x))) : [];
  const due = runbooks ? m.runbooksDue.filter((r) => r.days !== null && r.days <= 0) : [];
  const items: { say: string; late?: boolean; open(): void }[] = [
    ...down.map((t) => ({ say: `${t.name} is ${t.status.toLowerCase()}.`, late: isDown(t), open: () => openAt(t.kind, t.path) })),
    ...m.plain.map((p) => ({ say: `A password is written in ${p.name}.`, open: () => openAt(m.machines.some((x) => x.path === p.path) ? 'machine' : 'service', p.path) })),
    ...alerts.filter((a) => !updates.includes(a)).map((a) => ({ say: `${a.title}.`, open: () => openAt(a.kind, a.path) })),
    ...(updates.length ? [{ say: `Security updates have waited over a week on ${joinNames(updates.map((a) => a.name))}.`, open: () => openModule('systems') }] : []),
    ...due.map((r) => ({ say: `It is time to run ${r.name}.`, open: () => openAt('run', r.path) })),
  ];
  if (!items.length) return null;
  return <Line say={items[0].say} more={items.length > 1 ? items.slice(1, 4).map((x) => x.say).join(' ') : undefined} late={items[0].late ? 'Down' : undefined} open={items.length > 1 ? () => openModule('systems') : items[0].open} />;
}
