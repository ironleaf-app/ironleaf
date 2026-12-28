// Today's line for publications: an edition that didn't all go out, one whose day has passed, or the next one when it is
// due within two days.

import { isoOf } from '../../../../../../shared/finance';
import { daysFrom } from '../../../../../../shared/personal-records';
import { lastScheduledDay } from '../../../../../../shared/publications';
import { openModule } from '../../../../state/modules';
import { Line } from '../../today/Line';
import { dueIn, shortDay } from '../ph';
import { isLate, openEdition, todayIso, usePub } from '../publications/pub';

export function PublicationsLine() {
  const { state } = usePub();
  const cur = state?.current;
  if (!state?.on || !cur) return null;
  const today = todayIso();
  const name = cur.pub.masthead;
  const real = cur.editions.filter((e) => !e.preview);
  const failed = real.find((e) => e.delivered);
  if (failed && /not (sent|printed)/i.test(failed.delivered)) return <Line say={`${name}, ${failed.label}, didn’t all go out.`} more={failed.delivered} late={shortDay(failed.date, today)} open={() => openEdition(failed.path)} />;
  // A day the schedule names that has passed with nothing to send. A publication with no editions yet is new, not late.
  const owed = lastScheduledDay(cur.pub.schedule ?? null, new Date());
  if (owed && real.length && owed < today && !real.some((e) => e.date === owed)) return <Line say={`${name} was due ${shortDay(owed, today)} and isn’t started.`} late={dueIn(daysFrom(today, owed))} open={() => openModule('publications')} />;
  const late = real.find((e) => isLate(e, today) && daysFrom(e.date!, today) <= 31);
  if (late) return <Line say={`${name}, ${late.label}, hasn’t gone out.`} more={late.pdf ? 'The PDF is built.' : 'The PDF isn’t built yet.'} late={dueIn(daysFrom(today, late.date!))} open={() => openEdition(late.path)} />;
  const next = cur.next;
  if (!next || daysFrom(today, isoOf(new Date(next.at))) > 2) return null;
  const e = next.edition;
  if (e?.pdf && state.deliveryOn && cur.pub.delivery.print) return null;
  return <Line say={`${name} comes out ${next.words}.`} more={!e ? 'It isn’t started.' : e.pdf ? 'The PDF is built and ready to send.' : 'The PDF isn’t built yet.'} open={() => (e ? openEdition(e.path) : openModule('publications'))} />;
}
