// About to be away, with what falls in it still to settle; or just back, with the weeks laid out again.

import { daysApart, midDay, plainDay } from '../../../../../shared/hub';
import { today } from '../../../parts/days/known';
import * as A from '../../../state/actions';
import { useSaid } from '../../work/ahead';
import { Line } from './Line';
import { some } from './say';

export function DaysAway() {
  const { away = [] } = useSaid();
  const now = today();
  const next = away.filter((a) => a.from > now && daysApart(now, a.from) <= 7).sort((a, b) => a.from.localeCompare(b.from))[0];
  const was = away.filter((a) => a.to < now && daysApart(a.to, now) <= 3).sort((a, b) => b.to.localeCompare(a.to))[0];
  return (
    <>
      {next && <Line say={`You are away from ${midDay(plainDay(next.from, now))}.`} more={`${next.what ? `${next.what}. ` : ''}See what falls in it, and write the note for the others.`} open={() => A.openSingle('away', 'current')} />}
      {was && <Line say={`You are back, after ${some(daysApart(was.from, was.to) + 1, 'day')} away.`} more="The weeks ahead are laid out again from today." open={() => A.openSingle('ahead', 'current')} />}
    </>
  );
}
