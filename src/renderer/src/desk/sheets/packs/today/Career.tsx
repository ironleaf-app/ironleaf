// Today's line for Career: an interview today or in the next days, or a next step that is due.

import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { useWork } from '../../../../state/workModules';
import { Btn } from '../../../kit/parts';
import { Line } from '../../today/Line';
import { openJob, stepDone, talkAt, type CareerView } from '../career/jobs';
import { dueIn } from '../ph';

export function CareerLine() {
  const canEdit = useApp((s) => s.canEdit);
  const interviewsOn = usePartOn('career', 'interviews');
  const stepsOn = usePartOn('career', 'followups');
  const { data: m } = useWork<CareerView>('career', 'model', [], interviewsOn || stepsOn);
  if (!m) return null;
  const i = interviewsOn && m.upcoming.find((x) => (x.days ?? 99) <= Math.max(1, m.remindDays));
  if (i) return <Line say={`Interview at ${i.company || i.applicationName}, ${talkAt(i, m.today)}`} more={i.where || (i.with && `With ${i.with}.`)} open={() => openJob(i.application)} />;
  const a = stepsOn && m.followUps.find((x) => (x.nextDays ?? 1) <= 0);
  return a ? <Line say={a.nextStep || `Follow up on ${a.name}`} more={a.nextStep && `${a.name}.`} late={a.nextDays! < 0 ? dueIn(a.nextDays!) : undefined} open={() => openJob(a.path)} acts={canEdit && <Btn kind="quiet" onClick={() => stepDone(a)}>Done</Btn>} /> : null;
}
